import { describe, expect, test } from 'vitest';

import { DirectoryProvider } from '../src/directory-provider.js';
import type { RunUpdate } from '../src/run-data.js';
import { fixtureFiles, MemoryFolder, memoryFolderOf } from './memory-folder.ts';

/** The run folder of the fixtures in memory. */
const RUN = '/runs/memory-model';

/** The description of the run of the fixtures in memory. */
const INFORMATION = `${RUN}/execution-information.json`;

/**
 * A provider and the updates that it delivered.
 */
interface Provided {
    readonly provider: DirectoryProvider;
    readonly updates: RunUpdate[];
}

/**
 * @returns The kinds of the updates with the number of an iteration, without `reading`.
 */
function kindsOf(updates: readonly RunUpdate[]): string[] {
    return updates.filter(update => update.kind !== 'reading')
                  .map(update => update.kind === 'iteration' ? iterations(update.summary.number + 1).at(-1) ?? ''
                                                             : update.kind);
}

/**
 * @returns The kinds of the updates of the iterations 0 to `count - 1`.
 */
function iterations(count: number): string[] {
    return Array.from({ length: count }, (_, n) => `iteration ${String(n)}`);
}

/**
 * @returns A provider of the folder and the updates that it delivers.
 */
function providerOf(access: MemoryFolder, folder = RUN): Provided {
    const provider = new DirectoryProvider(access, folder);
    const updates: RunUpdate[] = [];
    provider.subscribe(update => updates.push(update));

    return { provider, updates };
}

describe('given a finished run', () => {
    test('the updates come in the order of the run, and the progress of the reading with them', async () => {
        // given
        const { provider, updates } = providerOf(memoryFolderOf('statistics-output'));

        // when
        await provider.settled();

        // then
        expect(kindsOf(updates)).toEqual(['started', ...iterations(11), 'finished']);
        expect(updates.filter(update => update.kind === 'reading').at(-1))
            .toEqual({ kind: 'reading', read: 11, total: 11 });
    });

    test('a late subscriber gets the updates so far, without the progress of the reading', async () => {
        // given
        const { provider } = providerOf(memoryFolderOf('statistics-output'));
        await provider.settled();

        // when
        const late: RunUpdate[] = [];
        provider.subscribe(update => late.push(update));

        // then
        expect(kindsOf(late)).toHaveLength(13);
        expect(late.some(update => update.kind === 'reading')).toBe(false);
    });

    test('an iteration is read again on demand, and an individual is found in its latest iteration', async () => {
        // given
        const access = memoryFolderOf('non-finite-values');
        const { provider } = providerOf(access);
        await provider.settled();

        // when
        const iteration = await provider.iteration(1);

        // then: individual 3 is in the iterations 0 and 1, individual 5 in 1 and 2
        expect(iteration?.number).toBe(1);
        expect(access.reads.get(`${RUN}/iteration-1.json`)).toBe(2);
        expect(provider.iterationOf(3, 2)).toBe(1);
        expect(provider.iterationOf(3, 0)).toBe(0);
        expect(provider.iterationOf(5, 0)).toBeUndefined();
        expect(provider.iterationOf(9999, 2)).toBeUndefined();
    });

    test('an iteration that is no JSON any more is refused on demand with the reason', async () => {
        // given
        const access = memoryFolderOf('statistics-output');
        const { provider } = providerOf(access);
        await provider.settled();
        access.write(`${RUN}/iteration-1.json`, '3', true);

        // when
        const iteration = provider.iteration(1);

        // then
        await expect(iteration).rejects.toThrow('iteration-1.json holds no JSON object.');
    });
});

describe('given a run that is written file by file', () => {
    test('each file is delivered once it is there, also with merged and early events', async () => {
        // given
        const files = fixtureFiles('statistics-output');
        const access = new MemoryFolder();
        const { provider, updates } = providerOf(access);
        const write = (name: string, quiet = false): void => {
            access.write(`${RUN}/${name}`, files.get(`memory-model/${name}`) ?? '', quiet);
        };

        // when: an event before the folder exists
        access.changed();
        await provider.settled();
        write('execution-information.json');
        await provider.settled();
        const started = kindsOf(updates);
        // two files with one event, and the second one before the first one
        write('iteration-1.json', true);
        write('iteration-0.json');
        await provider.settled();
        const merged = kindsOf(updates);
        // a gap: iteration 3 waits for iteration 2
        write('iteration-3.json');
        await provider.settled();
        const gap = kindsOf(updates);
        write('iteration-2.json');
        await provider.settled();

        // then
        expect(started).toEqual(['started']);
        expect(merged).toEqual(['started', ...iterations(2)]);
        expect(gap).toEqual(merged);
        expect(kindsOf(updates)).toEqual(['started', ...iterations(4)]);
    });

    test('the files in .incomplete are ignored, and a run without its end is not finished', async () => {
        // given
        const files = fixtureFiles('statistics-output');
        const access = new MemoryFolder();
        access.write(INFORMATION, files.get('memory-model/execution-information.json') ?? '', true);
        access.write(`${RUN}/iteration-0.json`, files.get('memory-model/iteration-0.json') ?? '', true);
        access.write(`${RUN}/.incomplete/iteration-1.json`, '{"truncated', true);

        // when
        const { provider, updates } = providerOf(access);
        await provider.settled();

        // then
        expect(kindsOf(updates)).toEqual(['started', 'iteration 0']);
    });

    test('the end waits for the iterations that it counts', async () => {
        // given
        const files = fixtureFiles('hill-climbing-block-evaluation-cut-off');
        const access = new MemoryFolder();
        const write = (name: string): void => {
            access.write(`${RUN}/${name}`, files.get(`memory-model/${name}`) ?? '', true);
        };
        for(const name of ['execution-information.json', 'iteration-0.json', 'execution-finished.json']) {
            write(name);
        }

        const { provider, updates } = providerOf(access);
        await provider.settled();
        const early = kindsOf(updates);

        // when
        for(const name of ['iteration-1.json', 'iteration-2.json', 'iteration-3.json', 'iteration-4.json']) {
            write(name);
        }

        access.changed();
        await provider.settled();

        // then
        expect(early).toEqual(['started', 'iteration 0']);
        expect(kindsOf(updates).at(-1)).toBe('finished');
    });
});

describe('given a run folder that changes', () => {
    test('a deleted folder resets the run, and a new run starts again', async () => {
        // given
        const access = memoryFolderOf('statistics-output');
        const { provider, updates } = providerOf(access);
        await provider.settled();

        // when
        access.delete(RUN);
        await provider.settled();
        const deleted = kindsOf(updates).at(-1);
        const files = fixtureFiles('hill-climbing-maximise');
        access.write(INFORMATION, files.get('memory-model/execution-information.json') ?? '');
        await provider.settled();

        // then
        expect(deleted).toBe('reset');
        expect(kindsOf(updates).slice(-2)).toEqual(['reset', 'started']);
    });

    test('a changed execution-information.json resets the run', async () => {
        // given
        const access = memoryFolderOf('statistics-output');
        const { provider, updates } = providerOf(access);
        await provider.settled();

        // when
        const files = fixtureFiles('hill-climbing-maximise');
        access.write(INFORMATION, files.get('memory-model/execution-information.json') ?? '');
        await provider.settled();

        // then
        expect(kindsOf(updates).slice(13, 15)).toEqual(['reset', 'started']);
    });

    test('a disposed provider stops watching', () => {
        // given
        const access = memoryFolderOf('statistics-output');
        const { provider } = providerOf(access);

        // when
        provider.dispose();

        // then
        expect(access.watcherCount).toBe(0);
    });
});

describe('given a folder that cannot be read', () => {
    test('another format is refused with both versions', async () => {
        // given
        const access = memoryFolderOf('statistics-output');
        access.write(INFORMATION, (access.files.get(INFORMATION) ?? '').replace('"2027.4.0"', '"2028.4.0"'), true);

        // when
        const { provider, updates } = providerOf(access);
        await provider.settled();

        // then
        expect(updates).toEqual([{
            kind: 'problem',
            message: `The memory model in ${RUN} has the format 2028.4.0, but this version of EvoAl Workbench reads`
                     + ' the format 2027.4.0.'
        }]);
    });

    test('a file that is no JSON is a problem', async () => {
        // given
        const access = memoryFolderOf('statistics-output');
        access.write(`${RUN}/iteration-0.json`, '{', true);

        // when
        const { provider, updates } = providerOf(access);
        await provider.settled();

        // then
        expect(kindsOf(updates)).toEqual(['started', 'problem']);
    });

    test('a folder without the permission to read it is a problem with the reason, not a missing run', async () => {
        // given
        const access = memoryFolderOf('statistics-output');
        access.failures.set(RUN, new Error('EACCES: permission denied'));

        // when
        const { provider, updates } = providerOf(access);
        await provider.settled();

        // then
        expect(updates).toEqual([{
            kind: 'problem',
            message: `The run in ${RUN} cannot be read: EACCES: permission denied`
        }]);
    });

    test('a folder of the format before the times and the plan has empty metrics', async () => {
        // given
        const access = memoryFolderOf('statistics-output');
        const information = JSON.parse(access.files.get(INFORMATION) ?? '{}') as Record<string, unknown>;
        delete information.metrics;
        access.write(INFORMATION, JSON.stringify(information), true);

        // when
        const { provider, updates } = providerOf(access);
        await provider.settled();

        // then
        const started = updates.find(update => update.kind === 'started');
        expect(started?.kind === 'started' ? started.information.metrics : undefined).toEqual({});
    });
});
