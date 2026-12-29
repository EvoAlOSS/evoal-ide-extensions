/**
 * What the views need to know about a run that a task starts, without VS Code and without Node: where its
 *   memory model is, whether a memory model is new, what the view of the run shows while the run works and
 *   after it ended, and the hint for a run that wrote none.
 */
import { FOLDER_NAME } from '@evoal/models/memory-model';
import type { RunProcess } from '@evoal/run-views';

/**
 * A run of an `.ol` file whose output folder is known.
 */
export interface WatchedRun {
    /** The OL file, with an absolute path. */
    readonly file: string;
    /** The output folder, with an absolute path. */
    readonly output: string;
}

/**
 * How the process of a run ended.
 */
export interface RunOutcome {
    /** The exit code, `undefined` if a signal stopped the process or it did not start. */
    readonly code: number | undefined;
    /** Whether the task was terminated or Ctrl+C stopped it. */
    readonly stopped: boolean;
}

/**
 * The watch of the memory model of a run while it works.
 */
export interface RunWatch {
    /**
     * Ends the watch with the end of the process, which the view of the run shows.
     *
     * @returns Whether the run wrote a new memory model.
     */
    ended(outcome: RunOutcome): Promise<boolean>;
}

/** The hint after a run that wrote no memory model. */
export const MEMORY_MODEL_HINT = 'The run wrote no memory model, so EvoAl Workbench has nothing to show. Add'
                                 + " 'memory-model' {} once to the document list of the problem or the algorithm in"
                                 + ' the OL file, then run it again. If the language server of the installation'
                                 + ' offers it, the light bulb or "Refactor…" on the algorithm in the editor has'
                                 + " the action \"Add the 'memory-model' writer\".";

/** The extension of the files of the optimisation language. */
const OL_EXTENSION = /\.ol$/i;

/**
 * @param run A run of an `.ol` file.
 * @returns The folder of its memory model, `<output>/<name of the file without .ol>/memory-model`, with the
 *   separator of the output folder, as EvoAl names it.
 */
export function memoryModelFolderOf(run: WatchedRun): string {
    const separator = run.output.includes('/') || !run.output.includes('\\') ? '/' : '\\';
    const name = (run.file.split(/[/\\]/).at(-1) ?? run.file).replace(OL_EXTENSION, '');
    const output = run.output.replace(/[/\\]+$/, '');

    return [output, name, FOLDER_NAME].join(separator);
}

/**
 * @param file A file of a task.
 * @param output The output folder of the task.
 * @returns The run that the views watch, if the task runs an `.ol` file, in any case, with an output folder.
 */
export function watchedRunOf(file: string, output: string | undefined): WatchedRun | undefined {
    return output !== undefined && OL_EXTENSION.test(file) ? { file, output } : undefined;
}

/**
 * @param before When the file of the description of a run was changed before the task started, in
 *   milliseconds since 1970, or `undefined` if it did not exist.
 * @param now When it was changed now, or `undefined` if it does not exist.
 * @returns Whether the file belongs to a run of the task, not to an older run whose folder is still there.
 *   Only the times of the file system are compared, so that another clock, e.g. of a container, does not
 *   matter.
 */
export function isNewRun(before: number | undefined, now: number | undefined): boolean {
    return now !== undefined && now !== before;
}

/**
 * @param appeared Whether the run wrote a new memory model.
 * @returns The hint that the terminal of a run gives after it ended with 0 without a new memory model,
 *   otherwise `undefined`.
 */
export function memoryModelHintOf(outcome: RunOutcome, appeared: boolean): string | undefined {
    return outcome.code === 0 && !outcome.stopped && !appeared ? MEMORY_MODEL_HINT : undefined;
}

/**
 * @returns The ended process of a run for its view.
 */
export function endedProcessOf(outcome: RunOutcome): RunProcess {
    return { kind: 'ended', code: outcome.code, stopped: outcome.stopped };
}

/**
 * A change of the view of a run that a task started.
 */
export interface ViewStep {
    /** The process that the view shows from now on. */
    readonly process: RunProcess;
    /**
     * Whether a panel opens for it if none is open, as for a run that the watch sees for the first time.
     *   Otherwise only an open panel changes, so that a panel that the user closed stays closed.
     */
    readonly opens: boolean;
}

/**
 * What the view of a run that a task started shows, in the order in which the watch learns it. The watch
 *   learns of a new memory model from the file system and of the end from the task, in any order, and a
 *   look at the files may still run when the task ends. The view therefore always gets the newest that the
 *   watch knows: the run works until the task ended, then it ended as the task did.
 */
export class RunWatchState {
    private seen = false;
    private outcome: RunOutcome | undefined;

    /** Whether a new memory model appeared. */
    get appeared(): boolean {
        return this.seen;
    }

    /**
     * Records a new memory model that a look at the files found.
     *
     * @returns How the view changes, or `undefined` if it already shows the run.
     */
    newRunSeen(): ViewStep | undefined {
        if(this.seen) {
            return undefined;
        }

        this.seen = true;
        return { process: this.process(), opens: true };
    }

    /**
     * Records the end of the task, before the last look at the files, so that a look that ends later shows
     *   the end, not a working run.
     */
    taskEnded(outcome: RunOutcome): void {
        this.outcome = outcome;
    }

    /**
     * Records the last look at the files after the end of the task.
     *
     * @param newRun Whether the last look found a new memory model, which the watcher may have missed.
     * @returns How the view changes: an open view shows the end, and a run that only the last look found
     *   opens its view. `undefined` if the run wrote no new memory model, so that no view shows an older run
     *   as this one.
     */
    lastLook(newRun: boolean): ViewStep | undefined {
        if(this.seen) {
            return { process: this.process(), opens: false };
        }

        return newRun ? this.newRunSeen() : undefined;
    }

    private process(): RunProcess {
        return this.outcome === undefined ? { kind: 'running' } : endedProcessOf(this.outcome);
    }
}
