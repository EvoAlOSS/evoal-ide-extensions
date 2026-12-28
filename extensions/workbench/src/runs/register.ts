/**
 * The feature module `runs`: the commands that run EvoAl and choose the data file of a surrogate, their
 *   output channel and the item "Run" in the status bar.
 */
import { basename } from 'node:path';

import * as vscode from 'vscode';

import { LANGUAGE_IDS } from '@evoal/languages-api';

import { installationKindProblemOf } from '../languages-api.js';
import type { Services } from '../services.js';
import { dataFilesIn } from './data-files.js';
import { startRun } from './run-process.js';
import { runRequestOf, runs, ScriptBuilder, wrongFileMessageOf, type RunCommandId } from './script-builder.js';

/** The key of the data file of "Set Surrogate Folder" in the state of the workspace. */
const DATA_FILE_KEY = 'dataFile';

/**
 * Registers the commands, their output channel and the item "Run" in the status bar.
 */
export function register(context: vscode.ExtensionContext, services: Services): void {
    const output = vscode.window.createOutputChannel('EvoAl Output');
    const run = vscode.commands.registerCommand(
        'evoal.runAlg', (uri?: vscode.Uri) => runFile(context, services, output, 'evoal.runAlg', uri));
    const runEvaluations = vscode.commands.registerCommand(
        'evoal.runEval', (uri?: vscode.Uri) => runFile(context, services, output, 'evoal.runEval', uri));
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
                       services: Services,
                       output: vscode.OutputChannel,
                       command: RunCommandId,
                       uri: vscode.Uri | undefined): Promise<void> {
    const file = uri ?? vscode.window.activeTextEditor?.document.uri;
    if(file?.scheme !== 'file') {
        const message = wrongFileMessageOf(command, undefined);
        void vscode.window.showErrorMessage(message);
        return;
    }

    // the installation, the search path and the start folder as the editor resolves them
    const runSettings = services.languages.runSettingsOf(file);
    if('problem' in runSettings) {
        void vscode.window.showErrorMessage(runSettings.problem);
        return;
    }

    const config = vscode.workspace.getConfiguration(undefined, file);
    const builder = new ScriptBuilder(context.extensionPath, {
        ...runSettings,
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

    const kindProblem = installationKindProblemOf(runSettings.installation);
    if(kindProblem !== undefined) {
        void vscode.window.showErrorMessage(kindProblem);
        return;
    }

    // the installation checks itself and says how it starts the run, e.g. in a container
    const request = runRequestOf(runCommand);
    const launch = await services.languages.runLaunchOf(runSettings.installation, request);
    if('problem' in launch) {
        void vscode.window.showErrorMessage(launch.problem);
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
    await startRun(launch, runCommand, text => output.append(text));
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
                                   && LANGUAGE_IDS.includes(document.languageId);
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
