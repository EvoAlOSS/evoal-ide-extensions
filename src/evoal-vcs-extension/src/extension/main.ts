import { EvoalFileSystemProvider, SETTINGS, searchPathSettingsOf } from '@evoal/language-node';
import { URI } from 'langium';
import * as vscode from 'vscode';
import * as path from 'node:path';
import { LanguageClient, State, TransportKind, type LanguageClientOptions, type ServerOptions } from 'vscode-languageclient/node';
import { startRun } from '../run-process.js';
import { ScriptBuilder, type RunCommand } from '../script-builder.js';
import * as fs from 'fs';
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

function activateOtherExtension(context: vscode.ExtensionContext): void {
    const outputChannel: vscode.OutputChannel = vscode.window.createOutputChannel('EvoAl Output');

    const run: vscode.Disposable = vscode.commands.registerCommand('evoal.runAlg', (uri?: vscode.Uri) =>
        runFile(context, outputChannel, uri, (builder, filePath) => builder.buildRunScript(filePath)));

    const runEvaluation: vscode.Disposable = vscode.commands.registerCommand('evoal.runEval', (uri?: vscode.Uri) =>
        runFile(context, outputChannel, uri, (builder, filePath) => builder.buildEvalScript(filePath)));

    const runWithSurrogate: vscode.Disposable = vscode.commands.registerCommand('evoal.runWithSurrogate', async (uri?: vscode.Uri) => {
        if (!context.workspaceState.get('surrogateFolder')) {
            await setSurrogateFolder(context);
        }
        if (context.workspaceState.get('surrogateFolder')) {
            await runFile(context, outputChannel, uri, (builder, filePath) => builder.buildSurrogateScript(filePath));
        }
    });

    const setSurrogateFolderCommand = vscode.commands.registerCommand('evoal.setSurrogateFolder', () => {
        setSurrogateFolder(context)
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

/**
 * Saves the changed EvoAl files, runs a file with the settings that it has now, and shows the output
 *   in the output channel.
 *
 * @param uri The file of the context menu, without it the file of the active editor.
 * @param build Builds the call of EvoAl, or `undefined` if EvoAl cannot run the file.
 */
async function runFile(context: vscode.ExtensionContext,
                       outputChannel: vscode.OutputChannel,
                       uri: vscode.Uri | undefined,
                       build: (builder: ScriptBuilder, filePath: string) => RunCommand | undefined): Promise<void> {
    const file = uri ?? vscode.window.activeTextEditor?.document.uri;
    if (file?.scheme !== 'file') {
        vscode.window.showErrorMessage('No file selected to run.');
        return;
    }

    // the settings as the language server reads them
    const config = vscode.workspace.getConfiguration(undefined, file);
    const problems: string[] = [];
    const searchPath = searchPathSettingsOf(SETTINGS.map(setting => config.get(setting)), problem => problems.push(problem));
    if (searchPath.home === undefined) {
        vscode.window.showErrorMessage(problems[0] ?? 'Path to EvoAl Home is not set. Please configure the EvoAl Home path in your settings.');
        return;
    }

    const workspaceFolders = (vscode.workspace.workspaceFolders ?? []).filter(folder => folder.uri.scheme === 'file')
                                                                      .map(folder => folder.uri.fsPath);
    const builder = new ScriptBuilder(context.extensionPath, {
        home: searchPath.home,
        searchPath,
        workspaceFolders,
        logging: config.get<string>('evoal.logging'),
        debug: config.get<boolean>('evoal.debug'),
        evaluations: config.get<number>('evoal.evaluations')
    }, {
        dataFile: context.workspaceState.get<string>('dataFile'),
        mllFile: context.workspaceState.get<string>('mllFile'),
        psonFile: context.workspaceState.get<string>('psonFile')
    });
    const command = build(builder, file.fsPath);
    if (command === undefined) {
        vscode.window.showErrorMessage(`EvoAl cannot run files of type '${path.extname(file.fsPath)}'.`);
        return;
    }

    const unsaved = await saveChangedFiles();
    if (unsaved.length > 0) {
        vscode.window.showErrorMessage(`The run did not start, because these files could not be saved: ${unsaved.join(', ')}`);
        return;
    }

    outputChannel.show(true);
    await startRun(command, text => outputChannel.append(text));
}

/**
 * Saves the changed files of EvoAl's languages, since a run reads its file and the imported ones from
 *   the disk.
 *
 * @returns The paths of the files that could not be saved.
 */
async function saveChangedFiles(): Promise<string[]> {
    const unsaved: string[] = [];
    for (const document of vscode.workspace.textDocuments) {
        if (document.isDirty && document.uri.scheme === 'file' && LANGUAGES.includes(document.languageId) && !await document.save()) {
            unsaved.push(document.uri.fsPath);
        }
    }

    return unsaved;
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

async function setSurrogateFolder(context: vscode.ExtensionContext) {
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
