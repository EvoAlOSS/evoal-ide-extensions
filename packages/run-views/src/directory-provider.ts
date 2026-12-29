import {
    EXECUTION_FINISHED,
    EXECUTION_INFORMATION,
    type ExecutionFinished,
    type ExecutionInformation,
    FORMAT_VERSION,
    type IndividualId,
    type Iteration,
    iterationFile
} from '@evoal/models/memory-model';

import { childOf, type Disposable, type RunFolderAccess } from './folder-access.js';
import {
    type ComponentGoal,
    componentGoalsOf,
    IndividualIndex,
    type RunDataProvider,
    type RunUpdate,
    summaryOf
} from './run-data.js';

/** The format of the memory model that the provider reads, as text, which a file may differ from. */
const READ_FORMAT: string = FORMAT_VERSION;

/** The name of the product in messages about the format. */
const READER = 'this version of EvoAl Workbench';

/**
 * Gives the time to other work between two files, so that a large finished run does not block the
 *   extension host while it is read.
 */
const pause = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

/**
 * The provider of a run folder of the `'memory-model'` writer. A change in the folder only starts a new
 *   look at it: the provider lists the folder and delivers the files that are new, in their order. Each file
 *   is complete, since the writer moves it into place from `.incomplete/`, which the provider ignores. It
 *   delivers `reset` when the folder disappears or `execution-information.json` changes, after which the run
 *   starts again.
 */
export class DirectoryProvider implements RunDataProvider {
    private readonly listeners = new Set<(update: RunUpdate) => void>();
    /** The updates so far, for a late listener, without `reading`. */
    private updates: RunUpdate[] = [];
    private informationText: string | undefined;
    private goals: readonly ComponentGoal[] = [];
    private index = new IndividualIndex([]);
    private nextIteration = 0;
    private finished = false;
    /** Whether the folder cannot be read, until `execution-information.json` changes. */
    private broken = false;
    private watcher: Disposable | undefined;
    private scanning: Promise<void> | undefined;
    private scanAgain = false;
    private disposed = false;

    /**
     * Starts to watch and read the folder.
     *
     * @param access How the folder is read.
     * @param folder The run folder, which holds `execution-information.json` once the run has started.
     */
    constructor(private readonly access: RunFolderAccess, readonly folder: string) {
        this.watcher = access.watch(folder, () => this.scan());
        this.scan();
    }

    subscribe(listener: (update: RunUpdate) => void): Disposable {
        for(const update of this.updates) {
            listener(update);
        }

        this.listeners.add(listener);
        return { dispose: () => this.listeners.delete(listener) };
    }

    /**
     * @throws Error If the file of the iteration is no JSON object, or the folder cannot be read.
     */
    async iteration(number: number): Promise<Iteration | undefined> {
        const text = await this.access.read(childOf(this.folder, iterationFile(number)));
        if(text === undefined) {
            return undefined;
        }

        const iteration = parsed<Iteration>(text, iterationFile(number));
        if(typeof iteration === 'string') {
            throw new Error(iteration);
        }

        return iteration;
    }

    iterationOf(id: IndividualId, number: number): number | undefined {
        return this.index.iterationOf(id, number);
    }

    /**
     * @returns Ends when the folder has been read as far as it is now, for the tests.
     */
    async settled(): Promise<void> {
        while(this.scanning !== undefined) {
            await this.scanning;
        }
    }

    dispose(): void {
        this.disposed = true;
        this.watcher?.dispose();
        this.watcher = undefined;
        this.listeners.clear();
    }

    /**
     * Looks at the folder now, or once more after the look that runs.
     */
    private scan(): void {
        if(this.scanning !== undefined) {
            this.scanAgain = true;
            return;
        }

        this.scanning = this.scanOnce().catch((error: unknown) => {
            const reason = error instanceof Error ? error.message : String(error);
            this.fail(`The run in ${this.folder} cannot be read: ${reason}`);
        }).finally(() => {
            this.scanning = undefined;
            if(this.scanAgain && !this.disposed) {
                this.scanAgain = false;
                this.scan();
            }
        });
    }

    private async scanOnce(): Promise<void> {
        const names = await this.access.list(this.folder);
        if(this.disposed) {
            return;
        }

        if(names === undefined) {
            this.reset();
            return;
        }

        if(!names.includes(EXECUTION_INFORMATION)) {
            this.reset();
            return;
        }

        const text = await this.access.read(childOf(this.folder, EXECUTION_INFORMATION));
        if(text === undefined) {
            this.reset();
            return;
        }

        if(text !== this.informationText) {
            this.reset();
            this.informationText = text;
            this.start(text);
        }

        if(this.broken) {
            return;
        }

        await this.readIterations(names);
        if(!this.finished && names.includes(EXECUTION_FINISHED)) {
            await this.readFinished();
        }
    }

    /**
     * Delivers `started` if the description of the run has the format of this reader.
     */
    private start(text: string): void {
        const information = parsed<ExecutionInformation>(text, EXECUTION_INFORMATION);
        if(typeof information === 'string') {
            this.fail(information);
            return;
        }

        const format = formatOf(information);
        if(format !== READ_FORMAT) {
            this.fail(`The memory model in ${this.folder} has the format ${format}, but ${READER} reads the format`
                      + ` ${READ_FORMAT}.`);
            return;
        }

        // the files of the format before the times and the plan have no metrics
        const complete = { ...information, metrics: information.metrics ?? {} };
        this.goals = componentGoalsOf(complete);
        this.index = new IndividualIndex(this.goals);
        this.deliver({ kind: 'started', information: complete });
    }

    /**
     * Reads the iteration files that follow the last one read, in their order, as long as there are some.
     */
    private async readIterations(names: readonly string[]): Promise<void> {
        const present = new Set(names);
        const total = names.filter(name => /^iteration-[0-9]+\.json$/.test(name)).length;
        while(present.has(iterationFile(this.nextIteration)) && !this.disposed && !this.broken) {
            const file = iterationFile(this.nextIteration);
            const text = await this.access.read(childOf(this.folder, file));
            if(text === undefined) {
                // deleted meanwhile, which the next look sees
                return;
            }

            const iteration = parsed<Iteration>(text, file);
            if(typeof iteration === 'string') {
                this.fail(iteration);
                return;
            }

            this.index.add(iteration);
            const summary = summaryOf(iteration, this.goals, this.index);
            this.nextIteration++;
            this.deliver({ kind: 'iteration', summary });
            this.notify({ kind: 'reading', read: this.nextIteration, total: Math.max(total, this.nextIteration) });
            await pause();
        }
    }

    private async readFinished(): Promise<void> {
        const text = await this.access.read(childOf(this.folder, EXECUTION_FINISHED));
        if(text === undefined || this.disposed) {
            return;
        }

        const finished = parsed<ExecutionFinished>(text, EXECUTION_FINISHED);
        if(typeof finished === 'string') {
            this.fail(finished);
            return;
        }

        if(finished.numberOfIterations > this.nextIteration) {
            // the iteration files follow, which the next look reads
            return;
        }

        this.finished = true;
        this.deliver({ kind: 'finished', finished });
    }

    /**
     * Forgets the run, and says so if it had started.
     */
    private reset(): void {
        const started = this.updates.length > 0;
        this.updates = [];
        this.informationText = undefined;
        this.goals = [];
        this.index = new IndividualIndex([]);
        this.nextIteration = 0;
        this.finished = false;
        this.broken = false;
        if(started) {
            this.notify({ kind: 'reset' });
        }
    }

    private fail(message: string): void {
        this.broken = true;
        this.deliver({ kind: 'problem', message });
    }

    /**
     * Delivers an update and keeps it for later listeners.
     */
    private deliver(update: RunUpdate): void {
        this.updates.push(update);
        this.notify(update);
    }

    private notify(update: RunUpdate): void {
        if(this.disposed) {
            return;
        }

        for(const listener of this.listeners) {
            listener(update);
        }
    }
}

/**
 * @returns The format version of a description as text, also if it is no text, as in a damaged file.
 */
function formatOf(information: ExecutionInformation): string {
    const version: unknown = information.formatVersion;

    return typeof version === 'string' ? version : JSON.stringify(version) ?? 'none';
}

/**
 * @returns The content of the file, or why it cannot be read.
 */
function parsed<T>(text: string, file: string): T | string {
    try {
        const value: unknown = JSON.parse(text);
        if(typeof value !== 'object' || value === null) {
            return `${file} holds no JSON object.`;
        }

        return value as T;
    } catch(error) {
        const reason = error instanceof Error ? error.message : String(error);
        return `${file} is no JSON file: ${reason}`;
    }
}
