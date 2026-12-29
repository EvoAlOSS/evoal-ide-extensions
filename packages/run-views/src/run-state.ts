/**
 * The states of a run, from its files and from its process if the editor started it.
 */

/**
 * - `running`: the process of the run works.
 * - `finished`: the run wrote `execution-finished.json`.
 * - `stopped`: the task of the run was terminated, or Ctrl+C stopped it.
 * - `failed`: the process ended with an exit code other than 0.
 * - `incomplete`: the process ended without `execution-finished.json`.
 * - `unknown`: the run was opened without its process, and no end is recorded. Its files may still grow.
 */
export type RunState = 'running' | 'finished' | 'stopped' | 'failed' | 'incomplete' | 'unknown';

/**
 * The process of a run as the task that started it reports it.
 */
export type RunProcess =
    | { readonly kind: 'running' }
    | { readonly kind: 'ended', readonly code: number | undefined, readonly stopped: boolean };

/**
 * @param process The process of the run, `undefined` if the run was opened without it.
 * @param finished Whether the run folder holds `execution-finished.json`.
 * @param latest Whether it is the run that the process works on, which in an evaluation setup is the newest
 *   one. An earlier run of the same process without its end did not finish.
 * @returns The state of the run.
 */
export function runStateOf(process: RunProcess | undefined, finished: boolean, latest = true): RunState {
    if(finished) {
        return 'finished';
    }

    if(process === undefined) {
        return 'unknown';
    }

    if(!latest) {
        return 'incomplete';
    }

    if(process.kind === 'running') {
        return 'running';
    }

    if(process.stopped) {
        return 'stopped';
    }

    return process.code === 0 ? 'incomplete' : 'failed';
}

/**
 * @param state The state of a run.
 * @param iterations The number of iterations that the run has written.
 * @returns The state as the views show it.
 */
export function stateTextOf(state: RunState, iterations: number): string {
    const written = iterations === 1 ? '1 iteration' : `${iterations} iterations`;
    switch(state) {
        case 'running':
            return `Running, ${written} so far`;
        case 'finished':
            return `Finished after ${written}`;
        case 'stopped':
            return `Stopped after ${written}`;
        case 'failed':
            return `Failed after ${written}`;
        case 'incomplete':
            return `Ended after ${written} without its end in the memory model`;
        case 'unknown':
            return `No end recorded, ${written}`;
    }
}
