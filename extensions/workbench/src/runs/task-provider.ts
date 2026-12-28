import * as vscode from 'vscode';

import {
    runDefinitionOf,
    runs,
    settingsOfTask,
    taskFileOf,
    taskNameOf,
    type RunCommandId,
    type RunDefinition
} from './run-commands.js';
import type { RunServices } from './run-plan.js';
import { RunTerminal } from './run-terminal.js';
import { TASK_SOURCE, TASK_TYPE } from './task-type.js';

/**
 * @param definition The task, as `tasks.json` holds it or as a command builds it.
 * @param scope The workspace folder of the task, or the workspace.
 * @param name The name of the task.
 * @param services What the run needs from VS Code and EvoAl Languages.
 * @param settings The settings from which a command took properties of the task, by property, for the
 *   messages.
 * @returns The task, which runs in a terminal of its own.
 */
export function evoalTaskOf(definition: RunDefinition | vscode.TaskDefinition,
                            scope: vscode.WorkspaceFolder | vscode.TaskScope.Workspace,
                            name: string,
                            services: RunServices,
                            settings: ReadonlyMap<string, string> = new Map()): vscode.Task {
    const workspaceFolder = typeof scope === 'object' ? scope.uri.fsPath : undefined;
    // VS Code gives the definition with its variables resolved, e.g. ${workspaceFolder}
    const execution = new vscode.CustomExecution(resolved => Promise.resolve(
        new RunTerminal(resolved, workspaceFolder, services, settings)));

    return new vscode.Task(definition, scope, name, TASK_SOURCE, execution);
}

/**
 * Offers "Run" and, for `.ol` files, "Run Evaluations" for the file of the active editor, if a workspace
 *   folder contains it, and gives a task of `tasks.json` its execution. An offered task carries only the
 *   file relative to its workspace folder, the output and the number of runs, so that "Configure Task"
 *   copies nothing into `tasks.json` that ties it to one machine.
 */
export class EvoalTaskProvider implements vscode.TaskProvider {
    constructor(private readonly services: RunServices) {
    }

    provideTasks(): vscode.Task[] {
        const document = vscode.window.activeTextEditor?.document;
        if(document?.uri.scheme !== 'file') {
            return [];
        }

        const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
        if(workspaceFolder === undefined) {
            return [];
        }

        const file = document.uri.fsPath;
        const taskFile = taskFileOf(workspaceFolder.uri.fsPath, file);
        const config = vscode.workspace.getConfiguration(undefined, document.uri);
        const evaluations = config.get<number>('evoal.evaluations');
        const commands: RunCommandId[] = ['evoal.runAlg', 'evoal.runEval'];

        return commands.filter(command => runs(command, file)).map(command => {
            const definition = runDefinitionOf(command, taskFile, evaluations);
            const name = taskNameOf(command, file);
            const settings = settingsOfTask(command);
            return evoalTaskOf(definition, workspaceFolder, name, this.services, settings);
        });
    }

    resolveTask(task: vscode.Task): vscode.Task | undefined {
        if(task.definition.type !== TASK_TYPE) {
            return undefined;
        }

        const scope = typeof task.scope === 'object' ? task.scope : vscode.TaskScope.Workspace;
        // the same definition, as VS Code expects of a resolved task
        return evoalTaskOf(task.definition, scope, task.name, this.services);
    }
}
