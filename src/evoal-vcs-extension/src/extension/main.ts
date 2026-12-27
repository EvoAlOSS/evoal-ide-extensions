import { basename, join } from 'node:path';

import { URI } from 'langium';
import * as vscode from 'vscode';
import {
    LanguageClient,
    State,
    TransportKind,
    type LanguageClientOptions,
    type ServerOptions
} from 'vscode-languageclient/node';

import { EvoalFileSystemProvider, SETTINGS, searchPathSettingsOf } from '@evoal/language-node';

import { dataFilesIn } from '../data-files.js';
import { installationProblemOf } from '../installation.js';
import { startRun } from '../run-process.js';
import { runs, ScriptBuilder, wrongFileMessageOf, type RunCommandId } from '../script-builder.js';

/** The languages of EvoAl, which the language server handles. */
const LANGUAGES: readonly string[] = [
    'evoal-definition-language',
    'evoal-data-description-language',
    'evoal-optimisation-language',
    'evoal-generator-language',
    'evoal-machine-learning-language'
];

/** The scheme of the URI of a file in a jar, as the language server sends it. */
const JAR_SCHEME = 'evoal-jar';

/** The name of the log channel of the language client. */
const LANGUAGE_CHANNEL = 'evoal-language';

/** The key of the data file of "Set Surrogate Folder" in the state of the workspace. */
const DATA_FILE_KEY = 'dataFile';

let client: LanguageClient | undefined;

/** Ends when the language client has started or failed to start, also for each change of the workspace folders. */
let clientStarted: Promise<void> = Promise.resolve();

/**
 * Starts the extension. VS Code calls it when a file of EvoAl's languages opens, when a command of
 *   the extension runs, and when a tab of a file in a jar is restored (`onFileSystem:evoal-jar`).
 */
export function activate(context: vscode.ExtensionContext): void {
    // first, since a restored tab of a file in a jar needs it at once
    registerJarContentProvider(context);
    startLanguageClient(context);
    registerCommands(context);
}

/**
 * Stops the language server. VS Code calls it when the extension stops.
 */
export async function deactivate(): Promise<void> {
    await clientStarted;
    await stopLanguageClient();
}

/**
 * Shows the files in jars, which the language server names, e.g. as the target of a definition.
 */
function registerJarContentProvider(context: vscode.ExtensionContext): void {
    const files = new EvoalFileSystemProvider();
    const contentOf = (uri: vscode.Uri): Promise<string> => {
        const text = uri.toString();
        const jarFile = URI.parse(text);

        return files.readFile(jarFile);
    };
    const provider: vscode.TextDocumentContentProvider = { provideTextDocumentContent: contentOf };
    const registration = vscode.workspace.registerTextDocumentContentProvider(JAR_SCHEME, provider);
    context.subscriptions.push(registration);
}

/**
 * Starts the language server. It asks the client for the settings of the search path itself, also
 *   when they change, but it does not notice a new or removed workspace folder, so it is started
 *   again then. A failed start goes into the log channel of the client and into a message.
 */
function startLanguageClient(context: vscode.ExtensionContext): void {
    const serverPath = join('out', 'language', 'main.cjs');
    const serverModule = context.asAbsolutePath(serverPath);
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

    const outputChannel = vscode.window.createOutputChannel(LANGUAGE_CHANNEL, { log: true });
    const documentSelector = ['file', JAR_SCHEME].flatMap(scheme => LANGUAGES.map(language => ({ scheme, language })));
    const clientOptions: LanguageClientOptions = { documentSelector, outputChannel };

    // always a new client, since one whose start failed cannot start again
    const restart = async (): Promise<void> => {
        await stopLanguageClient();
        client = new LanguageClient(LANGUAGE_CHANNEL, LANGUAGE_CHANNEL, serverOptions, clientOptions);
        await client.start();
    };
    const reportFailure = (error: unknown): void => {
        outputChannel.error('The language client did not start.', error);
        void vscode.window.showErrorMessage(
            `The EvoAl editor did not start, so it checks no files. The output channel ${LANGUAGE_CHANNEL} says why.`);
    };
    clientStarted = restart().catch(reportFailure);

    const folderChanges = vscode.workspace.onDidChangeWorkspaceFolders(() => {
        clientStarted = clientStarted.then(restart).catch(reportFailure);
    });
    context.subscriptions.push(outputChannel, folderChanges);
}

/**
 * Stops the language server, if it runs, and its client for good. It never fails.
 */
async function stopLanguageClient(): Promise<void> {
    // a client starts a crashed server again, and it cannot be stopped before it has started
    while(client?.state === State.Starting) {
        await client.start().catch(() => undefined);
    }

    // it fails if the server does not run, but the client does not start it again then either
    await client?.dispose().catch(() => undefined);
}

/**
 * Registers the commands, their output channel and the item "Run" in the status bar.
 */
function registerCommands(context: vscode.ExtensionContext): void {
    const output = vscode.window.createOutputChannel('EvoAl Output');
    const run = vscode.commands.registerCommand(
        'evoal.runAlg', (uri?: vscode.Uri) => runFile(context, output, 'evoal.runAlg', uri));
    const runEvaluations = vscode.commands.registerCommand(
        'evoal.runEval', (uri?: vscode.Uri) => runFile(context, output, 'evoal.runEval', uri));
    const chooseDataFile = vscode.commands.registerCommand(
        'evoal.setSurrogateFolder', () => setSurrogateFolder(context));

    const runItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    runItem.text = '$(play) Run';
    runItem.tooltip = 'Run';
    runItem.command = 'evoal.runAlg';
    const editorChanges = vscode.window.onDidChangeActiveTextEditor(editor => updateRunItem(runItem, editor));
    updateRunItem(runItem, vscode.window.activeTextEditor);

    context.subscriptions.push(output, run, runEvaluations, chooseDataFile, runItem, editorChanges);
}

/**
 * Shows the item "Run" for a file on the disk that "Run" runs, as the command palette does.
 */
function updateRunItem(runItem: vscode.StatusBarItem, editor: vscode.TextEditor | undefined): void {
    const document = editor?.document;
    const isRunnable = document?.uri.scheme === 'file' && runs('evoal.runAlg', document.uri.fsPath);
    if(isRunnable) {
        runItem.show();
    } else {
        runItem.hide();
    }
}

/**
 * Saves the changed EvoAl files, runs a file with the settings that it has now, and shows the output
 *   in the output channel. Every problem that keeps the run from starting is a message.
 *
 * @param uri The file of the context menu, without it the file of the active editor.
 */
async function runFile(context: vscode.ExtensionContext,
                       output: vscode.OutputChannel,
                       command: RunCommandId,
                       uri: vscode.Uri | undefined): Promise<void> {
    const file = uri ?? vscode.window.activeTextEditor?.document.uri;
    if(file?.scheme !== 'file') {
        const message = wrongFileMessageOf(command, undefined);
        void vscode.window.showErrorMessage(message);
        return;
    }

    // the settings as the language server reads them
    const config = vscode.workspace.getConfiguration(undefined, file);
    const problems: string[] = [];
    const values = SETTINGS.map(setting => config.get(setting));
    const searchPath = searchPathSettingsOf(values, problem => problems.push(problem));
    if(searchPath.home === undefined) {
        const message = problems[0] ?? 'evoal.home is not set. Set it to the folder of the EvoAl installation.';
        void vscode.window.showErrorMessage(message);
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
        dataFile: context.workspaceState.get<string>(DATA_FILE_KEY)
    });
    const runCommand = builder.build(command, file.fsPath);
    if(runCommand === undefined) {
        const fileName = basename(file.fsPath);
        const message = wrongFileMessageOf(command, fileName);
        void vscode.window.showErrorMessage(message);
        return;
    }

    const installationProblem = installationProblemOf(searchPath.home);
    if(installationProblem !== undefined) {
        void vscode.window.showErrorMessage(installationProblem);
        return;
    }

    const unsaved = await saveChangedFiles();
    if(unsaved.length > 0) {
        const files = unsaved.join(', ');
        const message = `The run did not start, because these files could not be saved: ${files}.`
                        + ' Save them in the editor, then run again.';
        void vscode.window.showErrorMessage(message);
        return;
    }

    output.show(true);
    await startRun(runCommand, text => output.append(text));
}

/**
 * Saves the changed files of EvoAl's languages, since a run reads its file and the imported ones from
 *   the disk.
 *
 * @returns The paths of the files that could not be saved.
 */
async function saveChangedFiles(): Promise<readonly string[]> {
    const unsaved: string[] = [];
    for(const document of vscode.workspace.textDocuments) {
        const isChangedEvoalFile = document.isDirty
                                   && document.uri.scheme === 'file'
                                   && LANGUAGES.includes(document.languageId);
        if(isChangedEvoalFile && !await document.save()) {
            unsaved.push(document.uri.fsPath);
        }
    }

    return unsaved;
}

/**
 * Asks for a folder and for the file with the training data in it, which "Run" and "Run Evaluations"
 *   of an `.ol` file pass to EvoAl. A folder with one data file needs no choice.
 */
async function setSurrogateFolder(context: vscode.ExtensionContext): Promise<void> {
    try {
        const folders = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true });
        const folder = folders?.[0];
        if(folder === undefined) {
            return;
        }

        const files = dataFilesIn(folder.fsPath);
        const dataFile = await chooseDataFile(folder.fsPath, files);
        if(dataFile === undefined) {
            return;
        }

        await context.workspaceState.update(DATA_FILE_KEY, dataFile);
        const message = `Run and Run Evaluations of .ol files use the training data ${dataFile}.`;
        void vscode.window.showInformationMessage(message);
    } catch(error) {
        const reason = error instanceof Error ? error.message : String(error);
        void vscode.window.showErrorMessage(`The data file was not set: ${reason}. Choose another folder.`);
    }
}

/**
 * @param files The data files of the folder.
 * @returns The only data file, the one that the user chose, or `undefined` if there is none or the
 *   user chose none.
 */
async function chooseDataFile(folder: string, files: readonly string[]): Promise<string | undefined> {
    if(files.length === 0) {
        void vscode.window.showWarningMessage(`The folder ${folder} has no data file. Choose another folder.`);
        return undefined;
    }
    if(files.length === 1) {
        return files[0];
    }

    return vscode.window.showQuickPick(files, { placeHolder: 'Choose the file with the training data' });
}
