import * as vscode from 'vscode';

import { EXTENSION_IDS, LANGUAGES_API_VERSION } from '@evoal/languages-api';

import { languagesApiOf } from '../languages-api.js';
import { missingCommandsOf } from '../runs/commands.js';
import { register as registerRuns } from '../runs/register.js';
import { TASK_TYPE } from '../runs/task-type.js';
import { UnavailableTaskProvider } from '../runs/unavailable-tasks.js';
import { register as registerViews } from '../views/register.js';

/**
 * Starts the extension. VS Code calls it when a file that the Workbench runs opens, when one of its
 *   commands runs and when it restores a panel of a run. It registers the views of the runs first, which
 *   need no EvoAl Languages, then gets the API of EvoAl Languages, which it depends on, and registers the
 *   runs. If the API does not fit, it says why, and the commands and the tasks of the runs repeat it, the
 *   commands unless an older EvoAl Languages still has them.
 */
export async function activate(context: vscode.ExtensionContext): Promise<void> {
    const views = registerViews(context);
    const languages = vscode.extensions.getExtension(EXTENSION_IDS.languages);
    const versions = {
        languages: versionOf(languages),
        workbench: versionOf(context.extension) ?? 'unknown'
    };
    const value: unknown = await languages?.activate();
    const api = languagesApiOf(value, LANGUAGES_API_VERSION, versions);
    if('problem' in api) {
        void vscode.window.showErrorMessage(api.problem);
        const tasks = vscode.tasks.registerTaskProvider(TASK_TYPE, new UnavailableTaskProvider(api.problem));
        context.subscriptions.push(tasks);
        await registerUnavailableCommands(context, api.problem);
        return;
    }

    registerRuns(context, { languages: api, views });
}

/**
 * Registers the commands that no other extension has with a handler that shows the problem, so that they
 *   do not fail with "command not found".
 */
async function registerUnavailableCommands(context: vscode.ExtensionContext, problem: string): Promise<void> {
    const showProblem = (): void => {
        void vscode.window.showErrorMessage(problem);
    };
    const registered = await vscode.commands.getCommands(true);
    const missing = missingCommandsOf(registered);
    const registrations = missing.map(command => vscode.commands.registerCommand(command, showProblem));
    context.subscriptions.push(...registrations);
}

/**
 * @returns The version of the extension in its `package.json`, or `undefined` if it is not installed.
 */
function versionOf(extension: vscode.Extension<unknown> | undefined): string | undefined {
    const manifest: unknown = extension?.packageJSON;
    const hasVersion = typeof manifest === 'object' && manifest !== null && 'version' in manifest;

    return hasVersion && typeof manifest.version === 'string' ? manifest.version : undefined;
}
