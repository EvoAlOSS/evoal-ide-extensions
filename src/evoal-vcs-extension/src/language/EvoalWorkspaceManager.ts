import {
    DefaultWorkspaceManager,
    FileSystemNode,
    LangiumDocument,
    LangiumDocumentFactory,
    stream,
    Stream,
    URI,
    UriUtils,
    WorkspaceFolder,
} from 'langium';
import path from 'path';
import * as fs from 'fs/promises';
import { Connection, InitializeParams } from 'vscode-languageserver';
import { EvoalSharedServices } from './evoal-dsls-module.js';
import AdmZip from 'adm-zip';
import { Mutex } from 'async-mutex';


// --------------------------------------------------------------------------
// Types
// --------------------------------------------------------------------------

/**
 * Configuration received from the VSCode extension via
 * workspace/didChangeConfiguration notifications.
 */
export interface EvoalConfiguration {
    home: string;
    searchPath: string[];
}

/**
 * The origin tier of a resolved file – used to enforce the precedence rules.
 *
 * Priority (highest → lowest):
 *   WORKSPACE  > SEARCH_PATH > JAR
 *
 * Same-tier duplicates → error diagnostic.
 * Higher-tier file shadows lower-tier file → warning diagnostic.
 */
type FileTier = 'WORKSPACE' | 'SEARCH_PATH' | 'JAR';

export interface ResolvedFile {
    /** Virtual URI used inside Langium (file:// for real files, evoal-jar:// for JAR entries). */
    uri: string;
    tier: FileTier;
    /** Human-readable origin label for diagnostics ("workspace", "search-path:<dir>", "jar:<path>"). */
    origin: string;
    /** Raw text content – populated lazily for JAR entries. */
    content?: string;
}

// --------------------------------------------------------------------------
// Language-id → file-extension mapping
// --------------------------------------------------------------------------

/**
 * Maps the language string used in `import "<language>" from …` to the
 * corresponding file extension (without leading dot).
 */
export const LANGUAGE_TO_EXTENSION: Record<string, string> = {
    definitions: 'dl',
    data:        'ddl',
    surrogate:   'mll',
    optimisation: 'ol',
    generator:   'generator',
    instance:    'instance',
};

/** Returns the file extension for a given import-language string, or undefined. */
export function extensionForLanguage(language: string): string | undefined {
    return LANGUAGE_TO_EXTENSION[language];
}

/**
 * Converts a qualified name (e.g. `a.b.c.MyModule`) and a language tag
 * (e.g. `"definitions"`) into a relative file path (`a/b/c/MyModule.dl`).
 */
export function qualifiedNameToRelativePath(qualifiedName: string, language: string): string | undefined {
    const ext = extensionForLanguage(language);
    if (!ext) return undefined;
    return qualifiedName.split('.').join(path.sep) + '.' + ext;
}

// --------------------------------------------------------------------------
// JAR virtual URI scheme
// --------------------------------------------------------------------------

/** URI scheme used for files that live inside a JAR archive. */
const JAR_SCHEME = 'evoal-jar';

/**
 * Encodes a JAR path + internal entry as a URI:
 *   evoal-jar://<jarPath>!<entryPath>
 *
 * The exclamation mark mirrors the convention used by Java/ZIP tools.
 */
export function encodeJarUri(jarAbsPath: string, entryPath: string): string {
    // Encode the jar path as the "host" portion, entry as "path"
    const encoded = encodeURIComponent(jarAbsPath);
    return `${JAR_SCHEME}://${encoded}!${entryPath}`;
}

export function decodeJarUri(uri: string): { jarPath: string; entryPath: string } | undefined {
    if (!uri.startsWith(`${JAR_SCHEME}://`)) return undefined;
    const rest = uri.slice(`${JAR_SCHEME}://`.length);
    const sep = rest.indexOf('!');
    if (sep === -1) return undefined;
    return {
        jarPath:   decodeURIComponent(rest.slice(0, sep)),
        entryPath: rest.slice(sep + 1),
    };
}

// --------------------------------------------------------------------------
// EvoalWorkspaceManager
// --------------------------------------------------------------------------

export class EvoalWorkspaceManager extends DefaultWorkspaceManager {

    /** Live configuration, updated via didChangeConfiguration. */
    private config: EvoalConfiguration| undefined = undefined;

    /**
     * Index: relative file path → list of all locations where that file was found.
     * Populated during workspace initialisation and after config changes.
     * Used both for duplicate detection and for serving file content.
     */
    private fileIndex: Map<string, ResolvedFile[]> = new Map();

    /**
     * Cache for JAR entry content (jarUri → text).
     * Avoids re-reading the same ZIP entry multiple times.
     */
    private jarContentCache: Map<string, string> = new Map();

    /**
     * Connction for interacting with the LSP client.
     */
    private connection: Connection | undefined;

    /**
     * Allow only one init-cycle at a time to avoid concurrency problems.
     */
    private readonly initLock : Mutex;

    /**
     * We have to load coduments.
     */
    private readonly documentFactory: LangiumDocumentFactory;

    constructor(services: EvoalSharedServices) {
        super(services);

        this.connection = (services as any).lsp?.Connection;
        this.documentFactory = services.workspace.LangiumDocumentFactory;
        this.initLock = new Mutex();
    }

    // ------------------------------------------------------------------
    // Configuration management
    // ------------------------------------------------------------------

    /**
     * Called from main.ts after the connection is set up.
     * Registers the `workspace/didChangeConfiguration` handler so that the
     * server is notified whenever the user changes `evoal.home` or
     * `evoal.search-path` in VSCode settings.
     */
    override initialize(params: InitializeParams) {
        console.info("[EvoalWorkspaceManager] Initializing WorkspaceManager")
        super.initialize(params)

        this.registerConfigurationHandler();
    }

    private registerConfigurationHandler(): void {
        console.info("[EvoalWorkspaceManager]   Registering for configuration updates.");

        // Ask the client to send us notifications when evoal.* settings change.
        this.connection
            ?.onDidChangeConfiguration(async (params) => {
                console.info("[EvoalWorkspaceManager] Received configuration change. Checking configuration structure.");
                // skip incomplete settings
                if(!('settings' in params)) {
                    return;
                }

                const intermediate = (params.settings as any);

                if(!('evoal' in intermediate)) {
                    return;
                }

                const settings : EvoalConfiguration = {
                    home        : intermediate.evoal.home ?? '',
                    searchPath  : intermediate.evoal['search-path'] ?? []
                };
                
                console.info("[EvoalWorkspaceManager]   Settings will be set to: evoal.home=" + settings.home + ", evoal.search-path=" + settings.searchPath);

                await this.applyConfiguration(settings);
            });
    }

    
    /**
     * Updates the stored configuration and triggers a full re-index so that
     * newly visible files become available immediately.
     */
    async applyConfiguration(config: EvoalConfiguration): Promise<void> {
        await this.initLock.runExclusive( async () => {
            console.info("[EvoalWorkspaceManager]     Applying configuration: evoal.home=" + config.home + ", evoal.search-path=" + config.searchPath);

            // copy configuration
            this.config = config;

            // clear cache
            this.jarContentCache.clear();

            // rebuild the file index
            await this.rebuildFileIndex();

            // Force Langium to re-validate all open documents so that stale
            // import errors are cleared / new ones appear.
            await this.reloadWorkspace();
        });
    }

    // ------------------------------------------------------------------
    // File index
    // ------------------------------------------------------------------

    /**
     * Scans the workspace folders, search-path directories, and JAR archives
     * inside evoal.home to build a complete map of all importable files.
     *
     * The index is keyed by the *relative* path that an import statement
     * would resolve to (e.g. `com/example/foo.dl`).
     */
    private async rebuildFileIndex(): Promise<void> {
        console.info("[EvoalWorkspaceManager] Rebuilding file index (scanning all locations for new files)");
        this.fileIndex.clear();

        if(this.config === undefined) {
            return;
        }

        // 1. JAR archives (lowest priority)
        await this.indexJarFiles();

        // 2. Search-path directories
        for (const dir of this.config.searchPath) {
            await this.indexDirectory(dir, 'SEARCH_PATH', `search-path:${dir}`);
        }

        // 3. Workspace folders are handled by the base class; we only need to
        //    record their entries here for duplicate detection.
        for (const folder of this.folders ?? []) {
            const folderPath = URI.parse(folder.uri).fsPath;
            await this.indexDirectory(folderPath, 'WORKSPACE', 'workspace');
        }
    }

    /**
     * Walks a file-system directory and adds every file whose extension
     * matches one of the known DSL extensions to the index.
     */
    private async indexDirectory(
        dir:    string,
        tier:   FileTier,
        origin: string,
    ): Promise<void> {
        console.log("[EvoalWorkspaceManager] Indexing directory ", dir)
        const knownExtensions = new Set(Object.values(LANGUAGE_TO_EXTENSION));
        try {
            await this.walkDir(dir, dir, tier, origin, knownExtensions);
        } catch {
            // Directory may not exist – silently ignore.
        }
    }

    private async walkDir(
        root:            string,
        current:         string,
        tier:            FileTier,
        origin:          string,
        knownExtensions: Set<string>,
    ): Promise<void> {
        const entries = await fs.readdir(current, { withFileTypes: true });
        for (const entry of entries) {
            const full = path.join(current, entry.name);
            if (entry.isDirectory()) {
                await this.walkDir(root, full, tier, origin, knownExtensions);
            } else if (entry.isFile()) {
                const ext = entry.name.split('.').pop() ?? '';
                if (knownExtensions.has(ext)) {
                    const rel = path.relative(root, full).split(path.sep).join('/');
                    this.addToIndex(rel, {
                        uri:    URI.file(full).toString(),
                        tier,
                        origin,
                    });
                }
            }
        }
    }

    /**
     * Reads all `.jar` files from `<evoal.home>/modules/` and
     * `<evoal.home>/plugins/* /` and indexes every DSL file they contain.
     */
    private async indexJarFiles(): Promise<void> {
        if(this.config === undefined) {
            return;
        }

        if (!this.config.home) {
            console.warn("No evoal.home set. Skipping JAR files.")
            return;
        }

        const jarPaths = await this.collectJarPaths(this.config.home);
        for (const jarPath of jarPaths) {
            await this.indexJar(jarPath);
        }
    }

    /**
     * Collects all jar files from EvoAl home.
     * 
     * @param home EvoAl release to use
     * @returns List of all JAR files found.
     */
    private async collectJarPaths(home: string): Promise<string[]> {
        const results: string[] = [];
        const modulesDir = path.join(home, 'modules');
        const pluginsDir = path.join(home, 'plugins');

        // <home>/modules/*.jar
        try {
            const entries = await fs.readdir(modulesDir);
            for (const e of entries) {
                if (e.endsWith('.jar')) results.push(path.join(modulesDir, e));
            }
        } catch { /* ignore */ }

        // <home>/plugins/*/*.jar
        try {
            const pluginDirs = await fs.readdir(pluginsDir, { withFileTypes: true });
            for (const pd of pluginDirs) {
                if (!pd.isDirectory()) continue;
                const subDir = path.join(pluginsDir, pd.name);
                const subEntries = await fs.readdir(subDir);
                for (const e of subEntries) {
                    if (e.endsWith('.jar')) results.push(path.join(subDir, e));
                }
            }
        } catch { /* ignore */ }

        return results;
    }

    /**
     * Reads a single JAR (ZIP) file and adds all DSL entries to the index.
     */
    private async indexJar(jarPath: string): Promise<void> {
        const knownExtensions = new Set(Object.values(LANGUAGE_TO_EXTENSION));
        try {
            // Dynamic import so that the rest of the file compiles even if
            // adm-zip is not yet installed.
            const zip = new AdmZip(jarPath);

            for (const entry of zip.getEntries()) {
                if (entry.isDirectory) {
                    continue;
                }

                const entryName = entry.entryName; // e.g. "com/example/foo.dl"
                const ext = entryName.split('.').pop() ?? '';
                if (!knownExtensions.has(ext)) {
                    continue;
                }

                const jarUri = encodeJarUri(jarPath, entryName);

//                console.info("Adding '" + jarUri + "' to index");

                const jarContent = zip.readAsText(entry);
                this.addToIndex(entryName, {
                    uri:    jarUri,
                    tier:   'JAR',
                    origin: `jar:${jarPath}`,
                    // Cache content eagerly for JAR entries (they are already in memory)
                    content: jarContent,
                });
                this.jarContentCache.set(jarUri, jarContent);
            }
        } catch (e) {
            console.warn(`EvoalWorkspaceManager: could not read JAR ${jarPath}: ${e}`);
        }
    }

    private addToIndex(relativePath: string, file: ResolvedFile): void {
        const existing = this.fileIndex.get(relativePath) ?? [];
        existing.push(file);

        console.log("[EvoAlWorkspaceManager] Adding file '" + relativePath + "' to index " + existing.map(e => e.uri).join(", "));
        this.fileIndex.set(relativePath, existing);
    }

    // ------------------------------------------------------------------
    // Langium workspace loading
    // ------------------------------------------------------------------

    /**
     * Called by Langium when the workspace is (re-)initialised.
     * We add virtual documents for all files found in the index that are
     * not already covered by a workspace folder (i.e. search-path and JAR files).
     */
    protected override async loadAdditionalDocuments(
        folders: WorkspaceFolder[],
        collector: (document: LangiumDocument) => void,
    ): Promise<void> {
        console.log("[EvoalWorkspaceManager] Loading additional documents ... ");
        folders.forEach(folder => console.log("[EvoalWorkspaceManager]   ", folder.name))
//        this.folders = folders;  // use a proper typed field

        await this.rebuildFileIndex();
        await this.emitDuplicateDiagnostics();

        for (const [, files] of this.fileIndex) {
            const chosen = this.choosePriorityFile(files);
            if (!chosen || chosen.tier === 'WORKSPACE') continue;

            const doc = await this.loadNonWorkspaceDocument(chosen);
            if (doc) collector(doc);
        }
    }

    // ------------------------------------------------------------------
    // Duplicate detection & diagnostics
    // ------------------------------------------------------------------

    /**
     * Emits LSP diagnostics for duplicate files.
     *
     * Rules:
     * - Two files at the **same tier** → error on both.
     * - A lower-tier file is **shadowed** by a higher-tier file → warning on
     *   the lower-tier file (only when the file is actually imported, see
     *   EvoalScopeProvider for the import-time check).
     *
     * Note: We only emit "shadowed" warnings eagerly here for the index
     * itself.  Per-import diagnostics are handled in EvoalScopeProvider.
     */
    private async emitDuplicateDiagnostics(): Promise<void> {
        if (!this.connection) return;

        for (const [, files] of this.fileIndex) {
            if (files.length < 2) continue;

            // Group by tier
            const byTier = new Map<FileTier, ResolvedFile[]>();
            for (const f of files) {
                const list = byTier.get(f.tier) ?? [];
                list.push(f);
                byTier.set(f.tier, list);
            }

            // Same-tier duplicates → error (deferred to import time)
            // We store the information so EvoalScopeProvider can access it.
            for (const [, tierFiles] of byTier) {
                if (tierFiles.length > 1) {
                    // Record for later – actual diagnostic emitted at import time
                    (tierFiles as any)._hasDuplicates = true;
                }
            }
        }
    }

    /**
     * Returns duplicate/shadow information for a given relative path.
     * Called by EvoalScopeProvider when an import is resolved.
     */
    getDuplicateInfo(relativePath: string): {
        sameTierDuplicates: ResolvedFile[][];
        shadowedFiles: ResolvedFile[];
        chosenFile: ResolvedFile | undefined;
    } {
        const files = this.fileIndex.get(relativePath) ?? [];
        const byTier = new Map<FileTier, ResolvedFile[]>();
        for (const f of files) {
            const list = byTier.get(f.tier) ?? [];
            list.push(f);
            byTier.set(f.tier, list);
        }

        const sameTierDuplicates: ResolvedFile[][] = [];
        for (const [, tierFiles] of byTier) {
            if (tierFiles.length > 1) sameTierDuplicates.push(tierFiles);
        }

        const chosen = this.choosePriorityFile(files);
        const shadowedFiles = chosen
            ? files.filter(f => f !== chosen && f.tier !== chosen.tier)
            : [];

        return { sameTierDuplicates, shadowedFiles, chosenFile: chosen };
    }

    // ------------------------------------------------------------------
    // Import resolution (public API for EvoalScopeProvider)
    // ------------------------------------------------------------------

    /**
     * Resolves an import statement to the highest-priority file URI,
     * or undefined if no file was found.
     *
     * @param language  The language string from the import (e.g. "definitions")
     * @param qualifiedName  The qualified name (e.g. "com.example.MyModule")
     */
    resolveImport(language: string, qualifiedName: string): ResolvedFile | undefined {
        console.info("[EvoalWorkspaceManager] Resolving module " + qualifiedName + " of language " + language)

        const rel = qualifiedNameToRelativePath(qualifiedName, language);
        if (!rel) {
            return undefined;
        }

        const files = this.fileIndex.get(rel) ?? [];
        return this.choosePriorityFile(files);
    }

    /**
     * Returns ALL importable qualified names for a given language string.
     * Used by the completion provider to suggest import targets.
     */
    getAllImportableNames(language: string): string[] {
        console.log("[EvoalWorkspaceManager] getAllImportableNames(" + language + ")")
        const extension = extensionForLanguage(language);
        if (!extension) {
            return [];
        }
        const suffix = '.' + extension;
        const results: string[] = [];

        for (const rel of this.fileIndex.keys()) {
            if (rel.endsWith(suffix)) {
                const withoutExt = rel.slice(0, -suffix.length);
                const qn = withoutExt.split('/').join('.');
                results.push(qn);
            }
        }

        return results;
    }

    /**
     * Returns the text content for a JAR-backed URI.
     * Used by the virtual file-system provider so that Ctrl+Click works.
     */
    getJarContent(uri: string): string | undefined {
        return this.jarContentCache.get(uri);
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    /**
     * Given a list of candidates, returns the one with the highest priority
     * (WORKSPACE > SEARCH_PATH > JAR).  Ties within the same tier are
     * reported as duplicates; here we just return the first one.
     */
    private choosePriorityFile(files: ResolvedFile[]): ResolvedFile | undefined {
        const order: FileTier[] = ['WORKSPACE', 'SEARCH_PATH', 'JAR'];
        for (const tier of order) {
            const match = files.find(f => f.tier === tier);
            if (match) return match;
        }
        return undefined;
    }

    private async reloadWorkspace(): Promise<void> {
        console.info("[EvoalWorkspaceManager] Reloading workspace after config change");
        
        // Step 1: Collect URIs of all non-workspace documents currently loaded
        const workspaceUris = new Set(
            (this.folders ?? []).map(f => f.uri)
        );
        const previousNonWorkspaceDocs: URI[] = [];
        for (const doc of this.langiumDocuments.all) {
            const docUri = doc.uri.toString();
            const isWorkspaceFile = [...workspaceUris].some(
                wUri => docUri.startsWith(wUri)
            );
            if (!isWorkspaceFile) {
                previousNonWorkspaceDocs.push(doc.uri);
            }
        }

        // Step 2: Build the new set of documents from the updated fileIndex
        const newDocs: LangiumDocument[] = [];
        for (const [, files] of this.fileIndex) {
            const chosen = this.choosePriorityFile(files);
            if (!chosen || chosen.tier === 'WORKSPACE') continue;

            try {
                const doc = await this.loadNonWorkspaceDocument(chosen);
                if (doc) newDocs.push(doc);
            } catch (e) {
                console.warn(`[EvoalWorkspaceManager] Failed to load document: ${chosen.uri}`, e);
            }
        }

        // Step 3: Register new documents in LangiumDocuments
        for (const doc of newDocs) {
            if (!this.langiumDocuments.hasDocument(doc.uri)) {
                this.langiumDocuments.addDocument(doc);
            }
        }

        // Step 4: Tell the document builder:
        //   - which URIs are new or changed (triggers full build pipeline)
        //   - which URIs were removed (clears them from the index)
        const newUris = newDocs.map(d => d.uri);
        const removedUris = previousNonWorkspaceDocs.filter(
            uri => !newUris.some(n => n.toString() === uri.toString())
        );

        await this.documentBuilder.update(newUris, removedUris);
    }

    /*
    private async removeNonWorkspaceDocuments(): Promise<void> {
        const workspaceUris = new Set(
            (this.folders ?? []).map(f => f.uri)
        );

        const toRemove: URI[] = [];
        for (const doc of this.langiumDocuments.all) {
            const docUri = doc.uri.toString();
            const isWorkspaceFile = [...workspaceUris].some(
                wUri => docUri.startsWith(wUri)
            );
            if (!isWorkspaceFile) {
                toRemove.push(doc.uri);
            }
        }

        // Invalidate them from the document builder index
        if (toRemove.length > 0) {
            await this.documentBuilder.update([], toRemove);
        }
    }
        */

    private async loadNonWorkspaceDocument(
        file: ResolvedFile
    ): Promise<LangiumDocument | undefined> {
        const uri = URI.parse(file.uri);

        if (file.tier === 'JAR') {
            if (!file.content) return undefined;
            // fromString creates a fully formed LangiumDocument from in-memory text
            // without touching the filesystem
            return this.documentFactory.fromString(file.content, uri);
        }

        // SEARCH_PATH: real file on disk
        // getOrCreateDocument just creates/retrieves the document object —
        // it does NOT build it yet; that happens in documentBuilder.update()
        return this.langiumDocuments.getOrCreateDocument(uri);
    }

    /*
    private extensionToLanguageId(ext: string): string | undefined {
        const map: Record<string, string> = {
            'dl':        'evoal-definition-language',
            'ddl':       'evoal-data-description-language',
            'ol':        'evoal-optimisation-language',
            'generator': 'evoal-generator-language',
            'mll':       'evoal-machine-learning-language',
            'instance':  'evoal-instance-language',
        };
        return map[ext];
    }
        */

    /**
     * Determine whether the given folder entry shall be included while indexing the workspace.
     */
    override shouldIncludeEntry(entry: FileSystemNode): boolean {
        const name = UriUtils.basename(entry.uri);
        console.log("[EvoalWorkspaceManager] shouldIncludeEntry ", name);
        if (name.startsWith('.')) {
            return false;
        }
        if (entry.isDirectory) {
            return name !== 'node_modules' && name !== 'out';
        } else if (entry.isFile) {
            return this.serviceRegistry.hasServices(entry.uri);
        }
        return false;
    }


    override async loadWorkspaceDocuments(uris: Stream<URI>, collector: (document: LangiumDocument) => void): Promise<void> {
        console.log("[EvoalWorkspaceManager] LoadingWorkspaceDocuments ...");
        await Promise.all(uris
            .map(async uri => {
                console.log("[EvoalWorkspaceManager]   loading ", uri);
                const document = await this.langiumDocuments.getOrCreateDocument(uri);
                collector(document);
            }));
    }

        /**
     * Performs the uninterruptable startup sequence of the workspace manager.
     * This methods loads all documents in the workspace and other documents and returns them.
     */
    override async performStartup(folders: WorkspaceFolder[]): Promise<LangiumDocument[]> {
        console.log("[WorkspaceManager] Performing startup ...");
        folders.forEach(folder => console.log("[WorkspaceManager]   folder is ", folder.name)
)
        const documents: LangiumDocument[] = [];
        const collector = (document: LangiumDocument) => {
            documents.push(document);
            if (!this.langiumDocuments.hasDocument(document.uri)) {
                this.langiumDocuments.addDocument(document);
            }
        };
        // Even though we don't await the initialization of the workspace manager,
        // we can still assume that all library documents and file documents are loaded by the time we start building documents.
        // The mutex prevents anything from performing a workspace build until we check the cancellation token
        await this.loadAdditionalDocuments(folders, collector);
        const uris: URI[] = [];
        await Promise.all(
            folders.map(wf => this.getRootFolder(wf))
                .map(async entry => this.traverseFolder(entry, uris))
        );
        const uniqueUris = stream(uris)
            // Ensure that we only create one document per URI/file
            .distinct(uri => uri.toString())
            // Also ensure that the documents don't already exist
            .filter(uri => !this.langiumDocuments.hasDocument(uri));
        await this.loadWorkspaceDocuments(uniqueUris, collector);
        this._ready.resolve();
        return documents;
    }
}
