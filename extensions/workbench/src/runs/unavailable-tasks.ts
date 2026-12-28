import * as vscode from 'vscode';

import { TASK_SOURCE, TASK_TYPE } from './task-type.js';

/** The exit code of a task that cannot run. */
const NOT_RUN = 1;

/**
 * The tasks of the type `evoal` while the Workbench cannot run, e.g. beside an EvoAl Languages whose API
 *   does not fit: it offers none, and a task of `tasks.json` ends at once with the reason and what to update,
 *   instead of the message of VS Code that no extension provides its type.
 */
export class UnavailableTaskProvider implements vscode.TaskProvider {
    /**
     * @param problem Why the Workbench cannot run, with what to update.
     */
    constructor(private readonly problem: string) {
    }

    provideTasks(): vscode.Task[] {
        return [];
    }

    resolveTask(task: vscode.Task): vscode.Task | undefined {
        if(task.definition.type !== TASK_TYPE) {
            return undefined;
        }

        const scope = typeof task.scope === 'object' ? task.scope : vscode.TaskScope.Workspace;
        const execution = new vscode.CustomExecution(() => Promise.resolve(new ProblemTerminal(this.problem)));

        return new vscode.Task(task.definition, scope, task.name, TASK_SOURCE, execution);
    }
}

/**
 * A terminal that shows a problem, also as a message, and ends its task.
 */
class ProblemTerminal implements vscode.Pseudoterminal {
    private readonly writes = new vscode.EventEmitter<string>();
    private readonly closes = new vscode.EventEmitter<number>();

    readonly onDidWrite = this.writes.event;
    readonly onDidClose = this.closes.event;

    constructor(private readonly problem: string) {
    }

    open(): void {
        this.writes.fire(`${this.problem}\r\n`);
        void vscode.window.showErrorMessage(this.problem);
        this.closes.fire(NOT_RUN);
        this.writes.dispose();
        this.closes.dispose();
    }

    close(): void {
        // the task has ended when it opened
    }
}
