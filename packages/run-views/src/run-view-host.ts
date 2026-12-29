/**
 * The host side of the view of a run, without the editor: it reads the runs of the folder of the view with
 *   a provider, keeps the summaries, computes the view model of the shown tab and sends it to the webview,
 *   and follows the choices of the user.
 */
import type { ExecutionFinished, ExecutionInformation, Iteration } from '@evoal/models/memory-model';

import { browserViewOf } from './browser-model.js';
import { correlationViewOf } from './correlation-model.js';
import { DirectoryProvider } from './directory-provider.js';
import { childOf, type Disposable, type RunFolderAccess } from './folder-access.js';
import { type PopulationAxes, populationViewOf } from './population-model.js';
import { DEFAULT_PROGRESS_OPTIONS, type ProgressOptions, progressViewOf } from './progress-model.js';
import { fromWebviewOf, type FromWebview, type RunHeader, type TabId, type ToWebview } from './protocol.js';
import type { IterationSummary } from './run-data.js';
import { runsOfView } from './run-folders.js';
import { type RunProcess, type RunState, runStateOf, stateTextOf } from './run-state.js';

/**
 * How long the host collects updates before it sends the view again, in milliseconds. It sends at most once
 *   in this time, also while the updates go on, e.g. while a large run is read.
 */
const UPDATE_DELAY = 100;

/**
 * How a view of a run starts.
 */
export interface RunViewOptions {
    /** The folder of the view as the user knows it, e.g. a path. */
    readonly title: string;
    /** The run to show first, relative to the folder, without it the newest one, which the view follows. */
    readonly run?: string;
    /** The process of the run, if the editor started it. */
    readonly process?: RunProcess;
}

/**
 * The state of a view, for the tests of the editor.
 */
export interface RunViewSnapshot {
    readonly folder: string;
    readonly run: string | undefined;
    readonly runs: readonly string[];
    readonly state: RunState;
    readonly iterations: number;
    readonly rendered: readonly TabId[];
    /** What the webview reported as going wrong, e.g. violations of its content security policy. */
    readonly problems: readonly string[];
}

/**
 * The view of the runs of one folder: a run folder, or the `memory-model/` folder of an evaluation setup,
 *   whose runs the user chooses and which follows the newest one until the user chooses.
 */
export class RunViewHost {
    private runs: string[] = [];
    private run: string | undefined;
    private followsNewestRun: boolean;
    private provider: DirectoryProvider | undefined;
    private subscription: Disposable | undefined;
    private information: ExecutionInformation | undefined;
    private summaries: IterationSummary[] = [];
    private finished: ExecutionFinished | undefined;
    private problem: string | undefined;
    private reading: { read: number, total: number } | undefined;
    private tab: TabId = 'progress';
    private progressOptions: ProgressOptions = DEFAULT_PROGRESS_OPTIONS;
    private axes: PopulationAxes | undefined;
    private iterationChoice: number | 'newest' = 'newest';
    private individual: number | undefined;
    private loaded: { run: string, iteration: Iteration } | undefined;
    private process: RunProcess | undefined;
    private readonly problems: string[] = [];
    private readonly rendered = new Set<TabId>();
    private readonly folderWatch: Disposable;
    private timer: ReturnType<typeof setTimeout> | undefined;
    private ready = false;
    private disposed = false;
    /** Whether the folder changed, so that its runs are listed again before the next send. */
    private runsOutdated = true;
    /** Counts the sends, so that a slow read does not send an old view after a newer one. */
    private sends = 0;

    /**
     * @param access How the folders are read.
     * @param folder The folder of the view.
     * @param post Sends a message to the webview.
     */
    constructor(private readonly access: RunFolderAccess,
                readonly folder: string,
                private readonly post: (message: ToWebview) => void,
                private readonly options: RunViewOptions) {
        this.followsNewestRun = options.run === undefined;
        this.run = options.run;
        this.process = options.process;
        if(this.run !== undefined) {
            this.select(this.run);
        }

        this.folderWatch = access.watch(folder, () => {
            this.runsOutdated = true;
            this.schedule();
        });
        this.schedule();
    }

    /**
     * Reports the process of the run, which the editor started.
     */
    setProcess(process: RunProcess): void {
        this.process = process;
        this.schedule();
    }

    /**
     * Shows a run of the folder, which the view then keeps.
     *
     * @param run The run folder relative to the folder of the view.
     */
    show(run: string): void {
        this.followsNewestRun = false;
        if(run !== this.run) {
            this.select(run);
        }
    }

    /**
     * Handles a message of the webview.
     */
    receive(message: unknown): void {
        const checked = fromWebviewOf(message);
        if(checked !== undefined) {
            this.handle(checked);
        }
    }

    snapshot(): RunViewSnapshot {
        return {
            folder: this.folder,
            run: this.run,
            runs: this.runs,
            state: this.state(),
            iterations: this.summaries.length,
            rendered: [...this.rendered],
            problems: [...this.problems]
        };
    }

    /**
     * @returns Ends when the run has been read as far as it is now, for the tests.
     */
    async settled(): Promise<void> {
        await this.provider?.settled();
    }

    dispose(): void {
        this.disposed = true;
        clearTimeout(this.timer);
        this.folderWatch.dispose();
        this.subscription?.dispose();
        this.provider?.dispose();
    }

    private handle(message: FromWebview): void {
        switch(message.type) {
            case 'ready':
                this.ready = true;
                break;
            case 'tab':
                this.tab = message.tab;
                break;
            case 'run':
                // only a run of the folder, since the message comes from the page
                if(this.runs.includes(message.run)) {
                    this.show(message.run);
                }

                return;
            case 'progress-options':
                this.progressOptions = { xAxis: message.xAxis, values: message.values };
                break;
            case 'iteration':
                this.iterationChoice = message.iteration;
                break;
            case 'axes':
                this.axes = { x: message.x, y: message.y };
                break;
            case 'individual':
                this.iterationChoice = message.iteration;
                this.individual = message.id;
                break;
            case 'rendered':
                this.rendered.add(message.tab);
                return;
            case 'problem':
                this.problems.push(message.text);
                return;
        }

        this.send().catch((error: unknown) => this.fail(error));
    }

    /**
     * Lists the runs of the folder, and shows the newest one while the view follows it.
     */
    private async findRuns(): Promise<void> {
        const runs = await runsOfView(this.access, this.folder);
        if(this.disposed) {
            return;
        }

        this.runs = runs;
        const newest = runs.at(-1);
        if(this.run === undefined || (this.followsNewestRun && newest !== undefined && newest !== this.run)) {
            this.select(newest ?? '');
        }
    }

    /**
     * Reads another run.
     */
    private select(run: string): void {
        this.subscription?.dispose();
        this.provider?.dispose();
        this.run = run;
        this.clear();
        const folder = run === '' ? this.folder : childOf(this.folder, run);
        this.provider = new DirectoryProvider(this.access, folder);
        this.subscription = this.provider.subscribe(update => {
            switch(update.kind) {
                case 'started':
                    this.information = update.information;
                    break;
                case 'iteration':
                    this.summaries.push(update.summary);
                    break;
                case 'finished':
                    this.finished = update.finished;
                    this.reading = undefined;
                    break;
                case 'reset':
                    this.clear();
                    break;
                case 'reading':
                    this.reading = update.read < update.total ? { read: update.read, total: update.total } : undefined;
                    break;
                case 'problem':
                    this.problem = update.message;
                    break;
            }

            this.schedule();
        });
        this.schedule();
    }

    private clear(): void {
        this.information = undefined;
        this.summaries = [];
        this.finished = undefined;
        this.problem = undefined;
        this.reading = undefined;
        this.loaded = undefined;
    }

    /**
     * Sends the view after a short time, which collects the updates of a fast run, unless a send is already
     *   planned, so that the view also changes while the updates go on.
     */
    private schedule(): void {
        if(this.disposed || this.timer !== undefined) {
            return;
        }

        this.timer = setTimeout(() => {
            this.timer = undefined;
            this.update().catch((error: unknown) => this.fail(error));
        }, UPDATE_DELAY);
    }

    /**
     * Lists the runs of the folder if it changed, then sends the view.
     */
    private async update(): Promise<void> {
        if(this.runsOutdated) {
            this.runsOutdated = false;
            await this.findRuns();
        }

        await this.send();
    }

    /**
     * Shows what went wrong while the folder was read as the problem of the view.
     */
    private fail(error: unknown): void {
        if(this.disposed) {
            return;
        }

        const reason = error instanceof Error ? error.message : String(error);
        this.problem = `The runs in ${this.options.title} cannot be read: ${reason}`;
        if(this.ready) {
            this.post({ type: 'header', header: this.header(undefined) });
        }
    }

    /**
     * @returns The state of the shown run.
     */
    private state(): RunState {
        const latest = this.runs.length === 0 || this.run === this.runs.at(-1);

        return runStateOf(this.process, this.finished !== undefined, latest);
    }

    /**
     * Sends the head and the shown tab, once the webview is ready.
     */
    private async send(): Promise<void> {
        if(!this.ready || this.disposed) {
            return;
        }

        const send = ++this.sends;
        const iteration = await this.chosenIteration();
        if(send !== this.sends || this.disposed) {
            return;
        }

        this.post({ type: 'header', header: this.header(iteration?.number) });
        const information = this.information;
        switch(this.tab) {
            case 'progress': {
                const view = information === undefined ? undefined : progressViewOf({
                    information,
                    summaries: this.summaries,
                    ...(this.finished === undefined ? {} : { finished: this.finished }),
                    state: this.state(),
                    options: this.progressOptions
                });
                this.post({ type: 'progress', view });
                return;
            }
            case 'population': {
                const view = information === undefined || iteration === undefined ? undefined
                    : populationViewOf(information, iteration, this.axes);
                this.post({ type: 'population', view });
                return;
            }
            case 'correlation': {
                const view = information === undefined || iteration === undefined ? undefined
                    : correlationViewOf(information, iteration);
                this.post({ type: 'correlation', view });
                return;
            }
            case 'memory-model': {
                const provider = this.provider;
                const view = information === undefined || iteration === undefined || provider === undefined ? undefined
                    : browserViewOf(information, iteration, this.individual,
                                    (id, number) => provider.iterationOf(id, number));
                this.post({ type: 'memory-model', view });
                return;
            }
        }
    }

    /**
     * @returns The chosen iteration of the tabs that show one, read once from its file, or `undefined` for
     *   the progress tab and before the first iteration.
     */
    private async chosenIteration(): Promise<Iteration | undefined> {
        const count = this.summaries.length;
        if(this.tab === 'progress' || count === 0 || this.run === undefined || this.provider === undefined) {
            return undefined;
        }

        const number = this.iterationChoice === 'newest' ? count - 1
            : Math.max(0, Math.min(this.iterationChoice, count - 1));
        if(this.loaded?.run === this.run && this.loaded.iteration.number === number) {
            return this.loaded.iteration;
        }

        const run = this.run;
        const iteration = await this.provider.iteration(number);
        if(iteration !== undefined && run === this.run) {
            this.loaded = { run, iteration };
        }

        return iteration;
    }

    private header(iteration: number | undefined): RunHeader {
        const state = this.state();

        return {
            title: this.options.title,
            folder: this.folder,
            runs: this.runs,
            run: this.run ?? '',
            tab: this.tab,
            state,
            status: stateTextOf(state, this.summaries.length),
            iterations: this.summaries.length,
            ...(iteration === undefined ? {} : { iteration }),
            followsNewest: this.iterationChoice === 'newest',
            ...(this.reading === undefined ? {} : { reading: this.reading }),
            ...(this.problem === undefined ? {} : { problem: this.problem })
        };
    }
}
