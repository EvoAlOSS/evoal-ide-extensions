/**
 * The summaries of the iterations of a fixture, as the provider computes them.
 */
import type { ExecutionFinished } from '@evoal/models/memory-model';

import { DirectoryProvider } from '../src/directory-provider.js';
import type { IterationSummary } from '../src/run-data.js';
import { fixtureJson, memoryFolderOf } from './memory-folder.ts';

/**
 * The summaries of the iterations of a run and its end.
 */
export interface RunSummaries {
    readonly summaries: IterationSummary[];
    readonly finished: ExecutionFinished;
}

/**
 * @returns The summaries of the iterations of the fixture with one run folder, and its end.
 */
export async function summariesOf(name: string): Promise<RunSummaries> {
    const provider = new DirectoryProvider(memoryFolderOf(name), '/runs/memory-model');
    const summaries: IterationSummary[] = [];
    provider.subscribe(update => {
        if(update.kind === 'iteration') {
            summaries.push(update.summary);
        }
    });
    await provider.settled();
    provider.dispose();

    return { summaries, finished: fixtureJson(name, 'memory-model/execution-finished.json') as ExecutionFinished };
}
