import { EvoalFileSystemProvider } from '@evoal/language-node';
import { URI } from 'langium';
import * as vscode from 'vscode';
import * as path from 'node:path';
import { LanguageClient, State, TransportKind, type LanguageClientOptions, type ServerOptions } from 'vscode-languageclient/node';
import { exec } from 'child_process';
import { ScriptBuilder } from '../script-builder.js';
import * as fs from 'fs';
import { ReadRun } from '../visualisation/read-run.js';
import { Run } from '../model/run.js';
import { Dashboard } from '../visualisation/dashboard.js';

/** The languages of EvoAl, which the language server handles. */
const LANGUAGES = [
    'evoal-definition-language',
    'evoal-data-description-language',
    'evoal-optimisation-language',
    'evoal-generator-language',
    'evoal-machine-learning-language'
];

/** The scheme of the URI of a file in a jar, as the language server sends it. */
const JAR_SCHEME = 'evoal-jar';

let client: LanguageClient | undefined;

/** Ends when the language client has started or failed to start, also for each change of the workspace folders. */
let clientStarted: Promise<void> = Promise.resolve();

// This function is called when the extension is activated.
export function activate(context: vscode.ExtensionContext): void {
    activateOtherExtension(context);
    registerJarContentProvider(context);
    startLanguageClient(context);
}

// This function is called when the extension is deactivated.
export async function deactivate(): Promise<void> {
    await clientStarted;
    await stopLanguageClient();
}

/**
 * Starts the language server. It asks the client for the settings of the search path itself, also
 *   when they change, but it does not notice a new or removed workspace folder, so it is started
 *   again then.
 */
function startLanguageClient(context: vscode.ExtensionContext): void {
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

    const outputChannel = vscode.window.createOutputChannel('evoal-language', { log: true });
    const clientOptions: LanguageClientOptions = {
        documentSelector: ['file', JAR_SCHEME].flatMap(scheme => LANGUAGES.map(language => ({ scheme, language }))),
        outputChannel
    };

    // always a new client, since one whose start failed cannot start again
    const restart = async () => {
        await stopLanguageClient();
        client = new LanguageClient('evoal-language', 'evoal-language', serverOptions, clientOptions);
        await client.start();
    };
    const reportFailure = (error: unknown) => console.error('[EvoAl] Failed to start the language client:', error);
    clientStarted = restart().catch(reportFailure);
    context.subscriptions.push(outputChannel, vscode.workspace.onDidChangeWorkspaceFolders(() => {
        clientStarted = clientStarted.then(restart).catch(reportFailure);
    }));
}

/**
 * Stops the language server, if it runs, and its client for good. It never fails.
 */
async function stopLanguageClient(): Promise<void> {
    // a client starts a crashed server again, and it cannot be stopped before it has started
    while (client?.state === State.Starting) {
        await client.start().catch(() => undefined);
    }

    // it fails if the server does not run, but the client does not start it again then either
    await client?.dispose().catch(() => undefined);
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

/**
 * Shows the files in jars, which the language server names, e.g. as the target of a definition.
 */
function registerJarContentProvider(context: vscode.ExtensionContext): void {
    const files = new EvoalFileSystemProvider();
    const provider: vscode.TextDocumentContentProvider = {
        provideTextDocumentContent: uri => files.readFile(URI.parse(uri.toString()))
    };
    context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(JAR_SCHEME, provider));
}
