/**
 * The feature module `views`: the webview panels that show the progress, the populations and the memory
 *   model of a run from its memory model folder, the command "Open Run", the opening of the panel of a run
 *   that a task starts, and the restoring of the panels after a reload. It needs no EvoAl Languages.
 */
import * as vscode from 'vscode';

import { RunPanels } from './run-panels.js';
import type { RunWatch, WatchedRun } from './run-watch.js';
import { OPEN_RUN, PANELS_STATE, VIEW_TYPE } from './view-ids.js';
import { WorkspaceFolderAccess } from './workspace-folder-access.js';

/**
 * What the views offer the other feature modules.
 */
export interface RunViews {
    /**
     * Watches the memory model of a run of an `.ol` file that a task starts once the promise ended.
     */
    watchRun(run: WatchedRun): Promise<RunWatch>;
}

/**
 * Registers the command, the serializer of the panels and, in the tests of the extension, the command that
 *   gives the state of the panels. At the end of the extension the panels stop reading but stay open, so
 *   that VS Code restores them after a reload.
 *
 * @returns What the views offer the runs.
 */
export function register(context: vscode.ExtensionContext): RunViews {
    const panels = new RunPanels(context.extensionUri, new WorkspaceFolderAccess());
    context.subscriptions.push(
        panels,
        vscode.commands.registerCommand(OPEN_RUN, (folder?: vscode.Uri) => panels.openRun(folder)),
        vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, panels)
    );
    if(context.extensionMode === vscode.ExtensionMode.Test) {
        context.subscriptions.push(vscode.commands.registerCommand(PANELS_STATE, () => panels.snapshots()));
    }

    return { watchRun: run => panels.watchRun(run) };
}
