import type { LanguageClientOptions, ServerOptions} from 'vscode-languageclient/node.js';
import * as vscode from 'vscode';
import * as path from 'node:path';
import { LanguageClient, TransportKind } from 'vscode-languageclient/node.js';
import { exec } from 'child_process';
import { ScriptBuilder } from '../script-builder.js';
import * as fs from 'fs';
import { ReadRun } from '../visualisation/read-run.js';
import { Run } from '../model/run.js';
import { Dashboard } from '../visualisation/dashboard.js';
import AdmZip from 'adm-zip';
import { decodeJarUri, extensionToLanguageId } from '../language/EvoalWorkspaceManager.js';

let client: LanguageClient;

// This function is called when the extension is activated.
export function activate(context: vscode.ExtensionContext): void {
    activateOtherExtension(context);
    registerJarContentProvider(context);
    client = startLanguageClient(context);
}

// This function is called when the extension is deactivated.
export function deactivate(): Thenable<void> | undefined {
    if (client) {
        return client.stop();
    }
    return undefined;
}

function startLanguageClient(context: vscode.ExtensionContext): LanguageClient {
    const serverModule = context.asAbsolutePath(path.join('out', 'language', 'main.cjs'));

    const debugOptions = {
        execArgv: [
            '--nolazy',
            `--inspect${process.env.DEBUG_BREAK ? '-brk' : ''}=${process.env.DEBUG_SOCKET || '6009'}`
        ]
    };

    const serverOptions: ServerOptions = {
        run:   { module: serverModule, transport: TransportKind.ipc },
        debug: { module: serverModule, transport: TransportKind.ipc, options: debugOptions }
    };

    const clientOptions: LanguageClientOptions = {
        documentSelector: [
            { scheme: 'file', language: 'evoal-base-language' },
            { scheme: 'file', language: 'evoal-definition-language' },
            { scheme: 'file', language: 'evoal-data-description-language' },
            { scheme: 'file', language: 'evoal-optimisation-language' },
            { scheme: 'file', language: 'evoal-generator-language' },
            { scheme: 'file', language: 'evoal-machine-learning-language' },
            { scheme: 'file', language: 'evoal-instance-language' },
            // JAR-Dateien ebenfalls beim LSP registrieren
            { scheme: 'evoal-jar', language: 'evoal-definition-language' },
            { scheme: 'evoal-jar', language: 'evoal-data-description-language' },
            { scheme: 'evoal-jar', language: 'evoal-optimisation-language' },
            { scheme: 'evoal-jar', language: 'evoal-generator-language' },
            { scheme: 'evoal-jar', language: 'evoal-machine-learning-language' },
            { scheme: 'evoal-jar', language: 'evoal-instance-language' },
        ],
        // Send the current evoal configuration to the server on startup.
        // The server also listens for didChangeConfiguration, so runtime
        // changes are propagated automatically via the mechanism below.
        //synchronize: {
        //    configurationSection: 'evoal'
        //}
    };

    const client = new LanguageClient(
        'evoal-language',
        'evoal-language',
        serverOptions,
        clientOptions
    );

    client.start()
        .then(() => pushConfigurationToServer())
        .catch(err => console.error('[EvoAl] Failed to start language client:', err));

    // Re-push whenever the user changes an evoal.* setting.
    context.subscriptions.push(
        vscode.workspace.onDidChangeConfiguration(event => {
            if (
                event.affectsConfiguration('evoal.home') ||
                event.affectsConfiguration('evoal.search-path')
            ) {
                pushConfigurationToServer();
            }
        })
    );

    return client;
}

/**
 * Reads the current evoal configuration from VSCode settings and sends a
 * `workspace/didChangeConfiguration` notification to the language server.
 *
 * The LSP spec defines this notification as the standard way for clients to
 * inform the server about setting changes.  The server's
 * `onDidChangeConfiguration` handler (registered in EvoalWorkspaceManager)
 * receives the payload and triggers a workspace reload.
 */
function pushConfigurationToServer(): void {
    if (!client) {
        return;
    }

    const config = vscode.workspace.getConfiguration('evoal');
    const settings = {
        settings: {
            evoal: {
                home: config.get<string>('home', ''),
                'search-path': config.get<string[]>('search-path', []),
            }
        }
    };

    console.log("Sending configuration to evoal-language-server: evoal.home=" + settings.settings.evoal.home + ", search-path=" + settings.settings.evoal['search-path']);

    client
        .sendNotification('workspace/didChangeConfiguration', settings)
        .catch(err => console.error('[EvoAl] Failed to send configuration change to server:', err));
}

export function activateOtherExtension(context: vscode.ExtensionContext) {
    console.log('[EvoAl] Congratulations, your extension "evoal" is now active!');

    const scriptBuilder: ScriptBuilder = new ScriptBuilder(context);
    const outputChannel: vscode.OutputChannel = vscode.window.createOutputChannel("EvoAL Output");

    const run: vscode.Disposable = vscode.commands.registerCommand('evoal.runAlg', async (uri?: vscode.Uri) => {
        scriptBuilder.showEvoAlHomeError();
        const filePath: string = (uri?.fsPath || vscode.window.activeTextEditor?.document.fileName) ?? '';
        const extension: string = filePath.split('.').pop() ?? '';
        console.log("extension IN RUN SCRIPT: ", extension);
        const script: string = scriptBuilder.buildRunScript(filePath);
        if (!script) {
            return;
        }
        const env: any = scriptBuilder.getEnv();

        exec(script, {env}, (error, stdout, stderr) => {
            if (error) {
                outputChannel.appendLine(`Output:\n${stderr}`);
                return;
            }
            outputChannel.appendLine(`Output:\n${stdout}`);
        });

        const readRun: ReadRun = new ReadRun();
        let r: Run = await readRun.readRun(extension);
        Dashboard.createOrShow(context.extensionUri, r);
    });

    const runEvaluation: vscode.Disposable = vscode.commands.registerCommand('evoal.runEval', (uri?: vscode.Uri) => {
        scriptBuilder.showEvoAlHomeError();
        const filePath: string | undefined = uri?.fsPath || vscode.window.activeTextEditor?.document.fileName;
        const script: string = scriptBuilder.buildEvalScript(filePath);
        if (!script) {
            return;
        }
        const env: any = scriptBuilder.getEnv();
        exec(script, {env}, (error, stdout, stderr) => {
            if (error) {
                outputChannel.appendLine(`Output:\n${stderr}`);
                return;
            }
            outputChannel.appendLine(`Output:\n${stdout}`);
        });
    });

    const runWithSurrogate: vscode.Disposable = vscode.commands.registerCommand('evoal.runWithSurrogate', (uri?: vscode.Uri) => {
        scriptBuilder.showEvoAlHomeError();
        const filePath: string | undefined = uri?.fsPath || vscode.window.activeTextEditor?.document.fileName;
        if (!context.workspaceState.get('surrogateFolder')) {
            setSurrogateFolder(context, uri)
                .catch(err => console.log("[Evoal] Failed to set surrogate folder.", err));
        }
        const script: string = scriptBuilder.buildSurrogateScript(filePath);
        if (!script) {
            return;
        }
        const env: any = scriptBuilder.getEnv();
        exec(script, {env}, (error, stdout, stderr) => {
            if (error) {
                outputChannel.appendLine(`Output:\n${stderr}`);
                return;
            }
            outputChannel.appendLine(`Output:\n${stdout}`);
        });
    });

    let setSurrogateFolderCommand = vscode.commands.registerCommand('evoal.setSurrogateFolder', (resource?: vscode.Uri) => {
        setSurrogateFolder(context, resource)
                .catch(err => console.log("[Evoal] Failed to set surrogate folder.", err));
    });

    const runStatusBarItem: vscode.StatusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    runStatusBarItem.text = '$(play) Run';
    context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(() => { updateRunStatusBarItem(runStatusBarItem); }));
    updateRunStatusBarItem(runStatusBarItem);

    context.subscriptions.push(run);
    context.subscriptions.push(runEvaluation);
    context.subscriptions.push(runWithSurrogate);
    context.subscriptions.push(setSurrogateFolderCommand);

    vscode.workspace.onDidChangeConfiguration((event) => {
        if (
            event.affectsConfiguration('evoal.home') ||
            event.affectsConfiguration('evoal.logging') ||
            event.affectsConfiguration('evoal.debug') ||
            event.affectsConfiguration('evoal.evaluations') ||
            event.affectsConfiguration('evoal.search-path')
        ) {
            scriptBuilder.loadConfiguration();
        }
    });

    if (vscode.window.registerWebviewPanelSerializer) {
        vscode.window.registerWebviewPanelSerializer(Dashboard.viewType, {
            async deserializeWebviewPanel(webviewPanel: vscode.WebviewPanel, state: unknown) {
                console.log(`Got state: ${state}`);
                webviewPanel.webview.options = Dashboard.getWebviewOptions(context.extensionUri);
                Dashboard.revive(webviewPanel, context.extensionUri);
            }
        });
    }
}

function updateRunStatusBarItem(runStatusBarItem: vscode.StatusBarItem): void {
    const editor: vscode.TextEditor | undefined = vscode.window.activeTextEditor;
    if (editor) {
        const fileName: string = editor.document.fileName;
        if (fileName.endsWith('.ol') || fileName.endsWith('.mll') || fileName.endsWith('.generator')) {
            runStatusBarItem.command = 'evoal.runAlg';
            runStatusBarItem.tooltip = 'Run';
            runStatusBarItem.show();
        } else {
            runStatusBarItem.command = '';
            runStatusBarItem.hide();
        }
    } else {
        runStatusBarItem.hide();
    }
}

async function setSurrogateFolder(context: vscode.ExtensionContext, resource?: vscode.Uri) {
    const folderUri = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true });

    if (folderUri && folderUri.length > 0) {
        const folderPath = folderUri[0].fsPath;

        const mllFiles  = findFilesWithExtension(folderPath, '.mll');
        const psonFiles = findFilesWithExtension(folderPath, '.pson');
        const dataFiles = findFilesWithExtension(folderPath, '');

        const selectedMllFile = await selectFileFromList(mllFiles, '.mll');
        if (selectedMllFile) {
            await context.workspaceState.update('mllFile', selectedMllFile);
            vscode.window.showInformationMessage(`Associated .mll file: ${selectedMllFile}`);
        } else {
            return;
        }

        const selectedPsonFile = await selectFileFromList(psonFiles, '.pson');
        if (selectedPsonFile) {
            await context.workspaceState.update('psonFile', selectedPsonFile);
            vscode.window.showInformationMessage(`Associated .pson file: ${selectedPsonFile}`);
        } else {
            return;
        }

        const selectedDataFile = await selectFileFromList(dataFiles, '');
        if (selectedDataFile) {
            await context.workspaceState.update('dataFile', selectedDataFile);
            vscode.window.showInformationMessage(`Associated data file: ${selectedDataFile}`);
        } else {
            return;
        }

        await context.workspaceState.update('surrogateFolder', folderPath);
        vscode.window.showInformationMessage(`Folder associated: ${folderPath}`);
    }
}

function findFilesWithExtension(folderPath: string, extension: string): string[] {
    try {
        return fs.readdirSync(folderPath)
            .filter(file => file.endsWith(extension))
            .map(file => path.join(folderPath, file));
    } catch (error) {
        vscode.window.showErrorMessage(`Error reading folder: ${error}`);
        return [];
    }
}

async function selectFileFromList(files: string[], extension: string): Promise<string | undefined> {
    if (files.length === 1) {
        return files[0];
    } else if (files.length > 1) {
        return vscode.window.showQuickPick(files, {
            placeHolder: `Select a ${extension} file`,
        });
    }
    vscode.window.showWarningMessage(`No ${extension} files found in the selected folder.`);
    return undefined;
}

export function registerJarContentProvider(
    context: vscode.ExtensionContext
): void {
    const provider = new JarTextDocumentContentProvider();
    context.subscriptions.push(
        vscode.workspace.registerTextDocumentContentProvider(
            'evoal-jar',
            provider
        )
    );

    context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(async doc => {
        if (doc.uri.scheme !== 'evoal-jar') return;

        // Sprache explizit setzen damit Syntaxhighlighting und LSP greifen
        const ext    = doc.uri.path.split('.').pop() ?? '';
        const langId = extensionToLanguageId(ext);
        if (!langId) return;

        // Dokument beim Language Client anmelden
        // Der Client sendet dann textDocument/didOpen an den Server
        await vscode.languages.setTextDocumentLanguage(doc, langId);
    })
);
}

class JarTextDocumentContentProvider
    implements vscode.TextDocumentContentProvider
{
    async provideTextDocumentContent(uri: vscode.Uri): Promise<string> {
        const decoded = decodeJarUri(`${uri.scheme}:${uri.path}`);

        if (!decoded) {
            return '// ERROR: could not decode JAR URI';
        }

        try {
            const zip   = new AdmZip(decoded.jarPath);
            const entry = zip.getEntry(decoded.entryPath);

            if (!entry) {
                return `// ERROR: entry not found: ${decoded.entryPath}`;
            }

            return zip.readAsText(entry);
        } catch (e) {
            return `// ERROR: ${e}`;
        }
    }
}