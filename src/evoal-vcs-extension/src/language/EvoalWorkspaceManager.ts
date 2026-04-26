import {
    DefaultWorkspaceManager,
    FileSystemNode,
    LangiumDocument,
    LangiumDocumentFactory,
    stream,
    Stream,
    TextDocument,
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

/**
 * Encodes a JAR path + internal entry as a URI:
 *   evoal-jar://<jarPath>!/<entryPath>
 *
 * The exclamation mark mirrors the convention used by Java/ZIP tools.
 */
const JAR_SCHEME = 'evoal-jar';

export function encodeJarUri(jarAbsPath: string, entryPath: string): string {
    console.log("[encodeJarUri] encoding ", entryPath, " in ", jarAbsPath);
    /*
    const encodedJar   = encodeURIComponent(jarAbsPath);
    const encodedEntry = encodeURIComponent(entryPath);
    // '!' is NOT encoded by encodeURIComponent — safe separator
    
    console.log("[encodeJarUri]   --> ",  `${JAR_SCHEME}:/${encodedJar}!${encodedEntry}`);

    return `${JAR_SCHEME}:/${encodedJar}!${encodedEntry}`;
    */

    console.log("[encodeJarUri]   --> ",  `${JAR_SCHEME}:${jarAbsPath}!${entryPath}`);

    return `${JAR_SCHEME}:${jarAbsPath}!${entryPath}`;
} 

export function decodeJarUri(raw: string): { jarPath: string; entryPath: string } | undefined {
    console.log("[decodeJarUri] Decoding URI ", raw);

    const prefix = `${JAR_SCHEME}:`;
    if (!raw.startsWith(prefix)) {
        console.log("[decodeJarUri]   URI does not start with correct scheme");
        return undefined;
    }

    const rest = raw.slice(prefix.length); // "<encodedJar>!<encodedEntry>"
    const sep  = rest.indexOf('!');
    if (sep === -1) {
        console.log("[decodeJarUri]   Did not find ! in URI");
        return undefined;
    }

    console.log("[decodeJarUri]   ", decodeURIComponent(rest.slice(0, sep)), decodeURIComponent(rest.slice(sep + 1)));

    return {
        jarPath:   decodeURIComponent(rest.slice(0, sep)),
        entryPath: decodeURIComponent(rest.slice(sep + 1)),
    };
}

/**
 * Converts a JAR URI string to a Langium URI object.
 * Only called when Langium actually needs a URI object.
 * Uses URI.parse() on a string we know is valid.
 */
export function jarUriToLangiumUri(jarUri: string): URI {
    // At this point the string is already well-formed:
    // evoal-jar:/<encodedJar>!<encodedEntry>
    // URI.parse() accepts this because:
    // - no authority component
    // - path starts with single '/' followed by '%2F' (not '//') 
    return URI.parse(jarUri);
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
        await this.initLock.runExclusive(async () => {
            console.info("[EvoalWorkspaceManager]     Applying configuration: evoal.home=" + config.home + ", evoal.search-path=" + config.searchPath);
            
            this.config = config;
            this.jarContentCache.clear();
            
            // Build the index once here
            await this.rebuildFileIndex();
            
            // reloadWorkspace uses the already-built fileIndex directly
            // — it must NOT call rebuildFileIndex again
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
        console.info("[EvoalWorkspaceManager] Rebuilding file index -- ", this.fileIndex.size);

        // 2. Search-path directories
        for (const dir of this.config.searchPath) {
            await this.indexDirectory(dir, 'SEARCH_PATH', `search-path:${dir}`);
        }
        console.info("[EvoalWorkspaceManager] Rebuilding file index -- ", this.fileIndex.size);

        // 3. Workspace folders are handled by the base class; we only need to
        //    record their entries here for duplicate detection.
        for (const folder of this.folders ?? []) {
            const folderPath = URI.parse(folder.uri).fsPath;
            await this.indexDirectory(folderPath, 'WORKSPACE', 'workspace');
        }
        console.info("[EvoalWorkspaceManager] Rebuilding file index -- ", this.fileIndex.size);

        console.log('[EvoalWorkspaceManager] jarContentCache keys:');
for (const key of this.jarContentCache.keys()) {
    console.log('  ', key);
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
        console.log("[EvoalWorkspaceManager]   indexing directory ", dir)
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
                if (e.endsWith('.jar')) {
                    console.log
                    results.push(path.join(modulesDir, e));
                }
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
        console.info("[EvoalWorkspaceManager]   indexing ", jarPath);

        const knownExtensions = new Set(Object.values(LANGUAGE_TO_EXTENSION));
        try {
            const zip = new AdmZip(jarPath);
            for (const entry of zip.getEntries()) {
                if (entry.isDirectory) continue;

                const entryName = entry.entryName;
                const ext = entryName.split('.').pop() ?? '';
                if (!knownExtensions.has(ext)) continue;

                const jarContent = zip.readAsText(entry);

                // Keep the evoal-jar:// URI in the index for origin tracking,
                // but also compute the synthetic file:// URI that Langium will use.
                /*
                const jarUri = encodeJarUri(jarPath, entryName);
                const syntheticUri = `file:///evoal-jar-virtual/${entryName}`;

                console.log("[EvoalWorkspaceManager]     registering file from jar: ", jarUri, syntheticUri)

                // Cache under both URIs so lookups work either way
                this.jarContentCache.set(jarUri, jarContent);
                this.jarContentCache.set(syntheticUri, jarContent);

                console.log("[EvoalWorkspaceManager]       adding to index: ", entryName, jarUri, jarPath)
                this.addToIndex(entryName, {
                    uri:     jarUri,        // stored for bookkeeping / diagnostics
                    tier:    'JAR',
                    origin:  `jar:${jarPath}`,
                    content: jarContent,
                });
                */
               const jarUri = encodeJarUri(jarPath, entryName); // raw string, no URI.from()
                this.addToIndex(entryName, {
                    uri:     jarUri,
                    tier:    'JAR',
                    origin:  `jar:${jarPath}`,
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
        this.fileIndex.set(relativePath, existing);

        console.log("[EvoAlWorkspaceManager] Added file '" + relativePath + "' to index " + existing.length);
    }

    // ------------------------------------------------------------------
    // Langium workspace loading
    // ------------------------------------------------------------------

    private isReloading = false;
    /**
     * Called by Langium when the workspace is (re-)initialised.
     * We add virtual documents for all files found in the index that are
     * not already covered by a workspace folder (i.e. search-path and JAR files).
     */
    protected override async loadAdditionalDocuments(
        folders: WorkspaceFolder[],
        collector: (document: LangiumDocument) => void,
    ): Promise<void> {
        console.log("[EvoalWorkspaceManager] Loading additional documents");

        if (this.isReloading) {
            console.info("[EvoalWorkspaceManager] loadAdditionalDocuments skipped during reload");
            return;
        }

        await this.rebuildFileIndex();
        await this.emitDuplicateDiagnostics();

        console.log("[EvoalWorkspaceManager]   there are ", this.fileIndex.size, " entries in the index");
        for (const [, files] of this.fileIndex) {
            console.log("[EvoalWorkspaceManager]   indexed file is mapped to ", files.length);

            const chosen = this.choosePriorityFile(files);
            if(chosen)
            console.log("[EvoalWorkspaceManager]   ", chosen?.uri, " from ", chosen?.tier);

            if (!chosen || chosen.tier === 'WORKSPACE') {
                continue;
            }

            console.log("[EvoalWorkspaceManager]   ", chosen.uri);

            if (chosen.tier === 'JAR') {
                const doc = this.createJarDocument(chosen);
                if (doc) collector(doc);
            } else {
                const doc = await this.langiumDocuments.getOrCreateDocument(
                    URI.parse(chosen.uri)
                );
                collector(doc);
            }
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
        this.isReloading = true;

        try {
            const workspaceUris = new Set((this.folders ?? []).map(f => f.uri));

            // Step 1: collect previously loaded non-workspace docs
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
            console.info("[EvoalWorkspaceManager] Reloading workspace after config change -- Non-Workspace Docs ", previousNonWorkspaceDocs.length);

            // Step 2: build new document sets — separate JAR from SEARCH_PATH
            const newJarDocs: LangiumDocument[] = [];
            const newSearchPathDocs: LangiumDocument[] = [];

            for (const [, files] of this.fileIndex) {
                const chosen = this.choosePriorityFile(files);
                if (!chosen || chosen.tier === 'WORKSPACE') continue;

                try {
                    const doc = await this.loadNonWorkspaceDocument(chosen);
                    if (!doc) continue;

                    if (chosen.tier === 'JAR') {
                        newJarDocs.push(doc);
                    } else {
                        newSearchPathDocs.push(doc);
                    }
                } catch (e) {
                    console.warn(`[EvoalWorkspaceManager] Failed to load: ${chosen.uri}`, e);
                }
            }
            console.info("[EvoalWorkspaceManager] Reloading workspace after config change -- New JAR Docs ", newJarDocs.length);
            console.info("[EvoalWorkspaceManager] Reloading workspace after config change -- new SP Docs ", newSearchPathDocs.length);

            // Step 3: register all new documents
            const allNewDocs = [...newJarDocs, ...newSearchPathDocs];
            for (const doc of allNewDocs) {
                if (!this.langiumDocuments.hasDocument(doc.uri)) {
                    this.langiumDocuments.addDocument(doc);
                }
            }
            console.info("[EvoalWorkspaceManager] Reloading workspace after config change -- All new documents ", allNewDocs.length);

            // Step 4: remove documents that are no longer present
            const allNewUris = allNewDocs.map(d => d.uri);
            const removedUris = previousNonWorkspaceDocs.filter(
                uri => !allNewUris.some(n => n.toString() === uri.toString())
            );
            if (removedUris.length > 0) {
                await this.documentBuilder.update([], removedUris);
            }
            console.info("[EvoalWorkspaceManager] Reloading workspace after config change -- All new URIs ", allNewUris.length);

            // Step 5: build JAR documents directly — bypasses file re-read
            // DocumentBuilder.build() uses the already-parsed content in the document
            // object and does not call documentFactory.update()
            if (newJarDocs.length > 0) {
                await this.documentBuilder.build(newJarDocs, {});
            }

            // Step 6: build search-path documents via update() — these are real files
            // so re-reading from disk is correct
            if (newSearchPathDocs.length > 0) {
                await this.documentBuilder.update(
                    newSearchPathDocs.map(d => d.uri),
                    []
                );
            }

            // Step 7: re-validate workspace documents that may depend on new symbols
            const workspaceDocs = this.langiumDocuments.all
                .filter(doc => [...workspaceUris].some(wUri => doc.uri.toString().startsWith(wUri)))
                .toArray();
            if (workspaceDocs.length > 0) {
                await this.documentBuilder.update(
                    workspaceDocs.map(d => d.uri),
                    []
                );
            }
        } finally {
            this.isReloading = false;
        }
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
/*
    private async loadNonWorkspaceDocument(
        file: ResolvedFile
    ): Promise<LangiumDocument | undefined> {
        console.log("[EvoalWorkspaceManager] Loading non-workspace document: ", file.uri, " from ", file.tier)

        if (file.tier === 'JAR') {
            if (!file.content) {
                console.log("[EvoalWorkspaceManager]   document has content")
                return undefined;
            }

            // Decode the JAR URI to get the internal entry path,
            // e.g. "com/example/foo.dl"
            const decoded = decodeJarUri(file.uri);
            if (!decoded) {
                console.log("[EvoalWorkspaceManager]   decoded URI ", decoded)
                return undefined;
            }

            // Build a synthetic file:// URI that has the correct extension.
            // The path is fake but must be syntactically valid and unique.
            // We use a dedicated virtual root so it never collides with real files.
            const syntheticPath = `/evoal-jar-virtual/${decoded.entryPath}`;
            const syntheticUri = URI.parse(`file://${syntheticPath}`);

            // Store the mapping so getJarContent() and Ctrl+Click can still
            // find the original content by synthetic URI.
            this.jarContentCache.set(syntheticUri.toString(), file.content);
            console.log("[EvoalWorkspaceManager]   creating document from : ", syntheticUri);

            // fromString with a file:// URI → service registry finds the
            // language by extension → document is correctly parsed and indexed.
            const result = this.documentFactory.fromString(file.content, syntheticUri);
            console.log("[EvoalWorkspaceManager]     -> ", result);

            return result;
        }

        // SEARCH_PATH: real file on disk
        return this.langiumDocuments.getOrCreateDocument(URI.parse(file.uri));
    }
*/
    private async loadNonWorkspaceDocument(
     file: ResolvedFile
    ): Promise<LangiumDocument | undefined> {
        console.log("[EvoalWorkspaceManager] Loading non-workspace document:", file.uri, "from", file.tier);

        if (file.tier === 'JAR') {
            return this.createJarDocument(file);
        }

        // SEARCH_PATH: real file on disk
        return this.langiumDocuments.getOrCreateDocument(URI.parse(file.uri));
    }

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
                console.log("[EvoalWorkspaceManager]   loading ", uri.scheme + "://" + uri.path);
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

    /*
    private createJarDocument(file: ResolvedFile): LangiumDocument | undefined {
        if (!file.content) return undefined;

        const decoded = decodeJarUri(file.uri);
        if (!decoded) return undefined;

        const syntheticUri = URI.parse(`file:///evoal-jar-virtual/${decoded.entryPath}`);
        this.jarContentCache.set(syntheticUri.toString(), file.content);

        // fromString creates the document with content already set.
        // We must never pass this URI to documentBuilder.update() afterwards.
        return this.documentFactory.fromString(file.content, syntheticUri);
    }
        */
    private createJarDocument(file: ResolvedFile): LangiumDocument | undefined {
        if (!file.content) return undefined;

        const decoded = decodeJarUri(file.uri);
        if (!decoded) {
            console.warn('[createJarDocument] failed to decode:', file.uri);
            return undefined;
        }

        const ext    = decoded.entryPath.split('.').pop() ?? '';
        const langId = this.extensionToLanguageId(ext);
        if (!langId) return undefined;

        // Convert to Langium URI only here — string is already valid
        const uri = jarUriToLangiumUri(file.uri);

        this.jarContentCache.set(file.uri, file.content);

        const textDoc = TextDocument.create(
            file.uri,
            langId,
            0,
            file.content
        );
        return this.documentFactory.fromTextDocument(textDoc, uri);
    }
}
