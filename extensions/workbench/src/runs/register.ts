/**
 * The feature module `runs`: the task type `evoal` and the commands "Run" and "Run Evaluations", which
 *   start a task for the file of the editor.
 */
import { mkdir } from 'node:fs/promises';
import { basename } from 'node:path';

import * as vscode from 'vscode';

import { LANGUAGE_IDS } from '@evoal/languages-api';

import type { Services } from '../services.js';
import { freePort } from './free-port.js';
import {
    outsideWorkspaceMessageOf,
    runDefinitionOf,
    runs,
    settingsOfTask,
    taskFileOf,
    taskNameOf,
    wrongFileMessageOf,
    type RunCommandId
} from './run-commands.js';
import type { RunServices } from './run-plan.js';
import { EvoalTaskProvider, evoalTaskOf } from './task-provider.js';
import { TASK_TYPE } from './task-type.js';

/**
 * Registers the task type and the commands.
 */
export function register(context: vscode.ExtensionContext, services: Services): void {
    const runServices = runServicesOf(services);
    const provider = vscode.tasks.registerTaskProvider(TASK_TYPE, new EvoalTaskProvider(runServices));
    const run = vscode.commands.registerCommand(
        'evoal.runAlg', (uri?: vscode.Uri) => runFile(runServices, 'evoal.runAlg', uri));
    const runEvaluations = vscode.commands.registerCommand(
        'evoal.runEval', (uri?: vscode.Uri) => runFile(runServices, 'evoal.runEval', uri));

    context.subscriptions.push(provider, run, runEvaluations);
}

/**
 * @returns What a run needs, from EvoAl Languages and VS Code.
 */
function runServicesOf(services: Services): RunServices {
    const { languages, views } = services;
    return {
        runSettingsOf: file => {
            const uri = vscode.Uri.file(file);
            return languages.runSettingsOf(uri);
        },
        launcherOf: installation => languages.launcherOf(installation),
        runLaunchOf: (installation, request) => languages.runLaunchOf(installation, request),
        saveChangedFiles,
        createFolder: async path => {
            await mkdir(path, { recursive: true });
        },
        freePort,
        watchRun: run => views.watchRun(run)
    };
}

/**
 * Starts the task of the command for a file, with the settings of the Workbench that the file has now. A
 *   file that no workspace folder contains is refused, since a task belongs to a workspace folder.
 *
 * @param uri The file of the run button, without it the file of the active editor.
 */
async function runFile(services: RunServices, command: RunCommandId, uri: vscode.Uri | undefined): Promise<void> {
    const file = uri ?? vscode.window.activeTextEditor?.document.uri;
    if(file?.scheme !== 'file') {
        const message = wrongFileMessageOf(command, undefined);
        void vscode.window.showErrorMessage(message);
        return;
    }

    const fileName = basename(file.fsPath);
    if(!runs(command, file.fsPath)) {
        const message = wrongFileMessageOf(command, fileName);
        void vscode.window.showErrorMessage(message);
        return;
    }

    const workspaceFolder = vscode.workspace.getWorkspaceFolder(file);
    if(workspaceFolder === undefined) {
        const message = outsideWorkspaceMessageOf(command, fileName);
        void vscode.window.showErrorMessage(message);
        return;
    }

    const config = vscode.workspace.getConfiguration(undefined, file);
    const commandSettings = {
        logging: config.get<string>('evoal.logging'),
        debug: config.get<boolean>('evoal.debug')
    };
    const evaluations = config.get<number>('evoal.evaluations');
    const taskFile = taskFileOf(workspaceFolder.uri.fsPath, file.fsPath);
    const definition = runDefinitionOf(command, taskFile, evaluations, commandSettings);
    const settings = settingsOfTask(command, commandSettings);
    const name = taskNameOf(command, file.fsPath);
    const task = evoalTaskOf(definition, workspaceFolder, name, services, settings);
    await vscode.tasks.executeTask(task);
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
