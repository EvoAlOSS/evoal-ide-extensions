import * as vscode from 'vscode';

import { EXECUTION_INFORMATION, FOLDER_NAME } from '@evoal/models/memory-model';
import {
    childOf,
    type RunFolderAccess,
    type RunProcess,
    runFoldersOf,
    RunViewHost,
    type RunViewSnapshot
} from '@evoal/run-views';

import { asksForRuns, type RunChoice, runChoicesOf } from './run-choice.js';
import {
    isNewRun,
    memoryModelFolderOf,
    type RunOutcome,
    type RunWatch,
    RunWatchState,
    type ViewStep,
    type WatchedRun
} from './run-watch.js';
import { VIEW_TYPE } from './view-ids.js';
import { restoredFolderOf, webviewHtmlOf } from './webview-html.js';
import { absentIfNotFound, isAtOrBelow } from './workspace-folder-access.js';

/** The folder of the webview bundle in the extension. */
const WEBVIEW_FOLDER = ['out', 'webview'];

/** The script of the webview. */
const WEBVIEW_SCRIPT = 'main.js';

/**
 * How a panel opens.
 */
interface PanelOptions {
    /** The run to show, relative to the folder of the panel. */
    readonly run?: string;
    /** The process of the run, if a task started it. */
    readonly process?: RunProcess;
    /** Opens a new panel beside the editor without taking the focus, as for a run that starts. */
    readonly beside?: boolean;
}

/** When the description of each run of a folder was changed, by the URI of the file as text. */
type DescriptionTimes = ReadonlyMap<string, number>;

/**
 * The webview panels of the runs, one per folder: a run folder, or the `memory-model/` folder of an
 *   evaluation setup. Also restores them after a reload of the window. A folder is the URI of the folder as
 *   text in the form of `vscode.Uri.toString`, so that each folder has one panel however its names are
 *   encoded.
 */
export class RunPanels implements vscode.WebviewPanelSerializer, vscode.Disposable {
    private readonly panels = new Map<string, RunPanel>();
    private readonly watches = new Set<vscode.Disposable>();

    constructor(private readonly extensionUri: vscode.Uri, private readonly access: RunFolderAccess) {
    }

    /**
     * Opens the runs at or below a folder, from the explorer or, without a folder, after asking for one. If
     *   the folder holds more than one panel of runs, it asks which ones to open.
     */
    async openRun(folder: vscode.Uri | undefined): Promise<void> {
        const chosen = folder ?? await askForFolder();
        if(chosen === undefined) {
            return;
        }

        const runs = await runFoldersOf(this.access, chosen.toString());
        if(runs.length === 0) {
            void vscode.window.showInformationMessage(`${displayed(chosen.toString())} holds no run of EvoAl. A`
                + " run writes its memory model if its OL file lists 'memory-model' {} in the document list of the"
                + ' problem or the algorithm.');
            return;
        }

        const choices = runChoicesOf(chosen.toString(), runs);
        const opened = asksForRuns(choices) ? await askForRuns(choices) : choices;
        for(const choice of opened) {
            // a single repetition is shown in the panel of its evaluation
            this.open(keyOf(choice.folder), choice.run === undefined ? {} : { run: choice.run });
        }
    }

    /**
     * Watches the memory model of a run that a task starts after the returned promise ends. It notes the
     *   descriptions of the runs that are there now, so that it sees which description is new, opens the
     *   panel when the run writes a new description, if `evoal.views.openOnRun` is on, and gives the panel
     *   the end of the process.
     */
    async watchRun(run: WatchedRun): Promise<RunWatch> {
        const folderUri = vscode.Uri.file(memoryModelFolderOf(run));
        const folder = folderUri.toString();
        let before: DescriptionTimes;
        try {
            before = await this.descriptionTimesOf(folder);
        } catch(error) {
            this.warn(folder, error);
            // without the old runs, a run of the task cannot be told apart, so it gets no panel and no hint
            return { ended: () => Promise.resolve(true) };
        }

        const state = new RunWatchState();
        const show = (step: ViewStep | undefined): void => {
            if(step !== undefined) {
                this.show(folder, step, run);
            }
        };
        // the pattern holds no name, since a name may hold characters of a glob pattern
        const pattern = new vscode.RelativePattern(vscode.Uri.file(run.output), `**/${EXECUTION_INFORMATION}`);
        const watcher = vscode.workspace.createFileSystemWatcher(pattern);
        const onDescription = (file: vscode.Uri): void => {
            if(state.appeared || !isAtOrBelow(file, folderUri)) {
                return;
            }

            this.modifiedOf(file).then(modified => {
                if(isNewRun(before.get(file.toString()), modified)) {
                    show(state.newRunSeen());
                }
            }, (error: unknown) => this.warn(folder, error));
        };
        const watch = vscode.Disposable.from(watcher, watcher.onDidCreate(onDescription),
                                             watcher.onDidChange(onDescription));
        this.watches.add(watch);

        return {
            ended: async (outcome: RunOutcome): Promise<boolean> => {
                watch.dispose();
                this.watches.delete(watch);
                state.taskEnded(outcome);
                show(state.lastLook(!state.appeared && await this.hasNewRun(folder, before)));
                return state.appeared;
            }
        };
    }

    deserializeWebviewPanel(panel: vscode.WebviewPanel, state: unknown): Promise<void> {
        const restored = restoredFolderOf(state);
        const folder = restored === undefined ? undefined : keyOf(restored);
        if(folder === undefined || this.panels.has(folder)) {
            panel.dispose();
        } else {
            this.attach(panel, folder, {});
        }

        return Promise.resolve();
    }

    /**
     * @returns The state of each panel, for the tests of the extension.
     */
    snapshots(): RunViewSnapshot[] {
        return [...this.panels.values()].map(panel => panel.host.snapshot());
    }

    /**
     * Ends the reading and the watching. The panels stay, so that VS Code restores them after a reload.
     */
    dispose(): void {
        for(const watch of this.watches) {
            watch.dispose();
        }

        this.watches.clear();
        for(const panel of this.panels.values()) {
            panel.release();
        }

        this.panels.clear();
    }

    /**
     * Shows a change of the view of a run that a task started.
     */
    private show(folder: string, step: ViewStep, run: WatchedRun): void {
        const existing = this.panels.get(folder);
        if(existing !== undefined) {
            existing.host.setProcess(step.process);
        } else if(step.opens && vscode.workspace.getConfiguration('evoal', vscode.Uri.file(run.file))
                                               .get<boolean>('views.openOnRun', true)) {
            this.open(folder, { process: step.process, beside: true });
        }
    }

    /**
     * Shows the panel of a folder, or opens one.
     */
    private open(folder: string, options: PanelOptions): void {
        const existing = this.panels.get(folder);
        if(existing !== undefined) {
            existing.panel.reveal(undefined, options.beside === true);
            if(options.run !== undefined) {
                existing.host.show(options.run);
            }

            return;
        }

        const column = options.beside === true ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active;
        const panel = vscode.window.createWebviewPanel(VIEW_TYPE, titleOf(folder),
                                                       { viewColumn: column, preserveFocus: options.beside === true },
                                                       this.webviewOptions());
        this.attach(panel, folder, options);
    }

    private attach(panel: vscode.WebviewPanel, folder: string, options: PanelOptions): void {
        panel.title = titleOf(folder);
        panel.webview.options = this.webviewOptions();
        const script = panel.webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, ...WEBVIEW_FOLDER,
                                                                      WEBVIEW_SCRIPT));
        panel.webview.html = webviewHtmlOf(titleOf(folder), script.toString(), panel.webview.cspSource, nonce());
        const host = new RunViewHost(this.access, folder, message => void panel.webview.postMessage(message), {
            title: displayed(folder),
            ...(options.run === undefined ? {} : { run: options.run }),
            ...(options.process === undefined ? {} : { process: options.process })
        });
        const received = panel.webview.onDidReceiveMessage(message => host.receive(message));
        const runPanel = new RunPanel(panel, host, received, () => this.panels.delete(folder));
        this.panels.set(folder, runPanel);
    }

    private webviewOptions(): vscode.WebviewOptions & vscode.WebviewPanelOptions {
        return {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, ...WEBVIEW_FOLDER)]
        };
    }

    /**
     * @returns When the description of each run at or below the folder was changed.
     */
    private async descriptionTimesOf(folder: string): Promise<DescriptionTimes> {
        const times = new Map<string, number>();
        for(const run of await runFoldersOf(this.access, folder)) {
            const file = vscode.Uri.parse(childOf(run, EXECUTION_INFORMATION));
            const modified = await this.modifiedOf(file);
            if(modified !== undefined) {
                times.set(file.toString(), modified);
            }
        }

        return times;
    }

    /**
     * @returns When the file was changed, or `undefined` if it does not exist.
     */
    private async modifiedOf(file: vscode.Uri): Promise<number | undefined> {
        const stat = await absentIfNotFound(vscode.workspace.fs.stat(file));

        return stat?.mtime;
    }

    /**
     * @returns Whether a run at or below the folder has a description that is new or changed since the task
     *   started, which the watcher may have missed.
     */
    private async hasNewRun(folder: string, before: DescriptionTimes): Promise<boolean> {
        try {
            const now = await this.descriptionTimesOf(folder);
            return [...now].some(([file, modified]) => isNewRun(before.get(file), modified));
        } catch(error) {
            this.warn(folder, error);
            return false;
        }
    }

    /**
     * Says that the memory model of a run cannot be watched.
     */
    private warn(folder: string, error: unknown): void {
        const reason = error instanceof Error ? error.message : String(error);
        void vscode.window.showWarningMessage(`EvoAl Workbench cannot watch the memory model in ${displayed(folder)}:`
                                              + ` ${reason}`);
    }
}

/**
 * A webview panel of a run with the host of its view.
 */
class RunPanel {
    private readonly disposed: vscode.Disposable;

    /**
     * @param onDispose Called once when the user or VS Code closes the panel.
     */
    constructor(readonly panel: vscode.WebviewPanel,
                readonly host: RunViewHost,
                private readonly received: vscode.Disposable,
                onDispose: () => void) {
        this.disposed = panel.onDidDispose(() => {
            this.release();
            onDispose();
        });
    }

    /**
     * Ends the reading of the view and the events of the panel, but leaves the panel open.
     */
    release(): void {
        this.disposed.dispose();
        this.received.dispose();
        this.host.dispose();
    }
}

/**
 * @returns A folder that the user chooses, starting in the first workspace folder.
 */
async function askForFolder(): Promise<vscode.Uri | undefined> {
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    const chosen = await vscode.window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
        openLabel: 'Open Run',
        title: 'Open the runs in a folder, e.g. an output folder or a memory-model folder',
        ...(workspaceFolder === undefined ? {} : { defaultUri: workspaceFolder.uri })
    });

    return chosen?.[0];
}

/**
 * @returns The runs that the user picks, none if the user picks none or cancels.
 */
async function askForRuns(choices: readonly RunChoice[]): Promise<RunChoice[]> {
    const items = choices.map(choice => ({
        label: choice.label,
        ...(choice.runs > 1 ? { description: `evaluation with ${String(choice.runs)} runs` } : {}),
        choice
    }));
    const picked = await vscode.window.showQuickPick(items, {
        canPickMany: true,
        title: 'Open Run',
        placeHolder: 'The runs to open'
    });

    return picked?.map(item => item.choice) ?? [];
}

/**
 * @returns The folder in the form of the keys of the panels, whichever way its names are encoded.
 */
function keyOf(folder: string): string {
    return vscode.Uri.parse(folder).toString();
}

/**
 * @returns The title of the panel of a folder: the name of the folder above `memory-model`, which is the
 *   name of the OL file, e.g. "Run search", from the decoded path.
 */
function titleOf(folder: string): string {
    const names = vscode.Uri.parse(folder).path.split('/').filter(name => name !== '');
    const name = names.at(-1) ?? '';
    const shown = name === FOLDER_NAME && names.length > 1 ? names[names.length - 2] : name;

    return `Run ${shown}`;
}

/**
 * @returns The folder as the user knows it: its path for a folder on the disk, otherwise its URI.
 */
function displayed(folder: string): string {
    const uri = vscode.Uri.parse(folder);

    return uri.scheme === 'file' ? uri.fsPath : uri.toString(true);
}

/**
 * @returns A new random text for the content security policy of a page.
 */
function nonce(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(16));

    return btoa(String.fromCharCode(...bytes));
}
