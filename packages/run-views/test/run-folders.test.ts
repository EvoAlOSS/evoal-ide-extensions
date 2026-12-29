import { describe, expect, test } from 'vitest';

import { childOf, nameOf } from '../src/folder-access.js';
import { runFoldersOf, runPlaceOf, runsOfView } from '../src/run-folders.js';
import { memoryFolderOf } from './memory-folder.ts';

describe('given the output folder of a search', () => {
    const access = memoryFolderOf('statistics-output', '/output/search');
    const run = '/output/search/memory-model';

    test('the run is found from the output folder, the folder of the file, the memory model and itself', async () => {
        // when
        const found = [await runFoldersOf(access, '/output'), await runFoldersOf(access, '/output/search'),
                       await runFoldersOf(access, run)];

        // then
        expect(found).toEqual([[run], [run], [run]]);
    });

    test('a folder without runs has none', async () => {
        // when
        const found = await runFoldersOf(access, '/elsewhere');

        // then
        expect(found).toEqual([]);
    });

    test('the view of a run folder is the folder itself', () => {
        // when
        const place = runPlaceOf(run);

        // then
        expect(place).toEqual({ folder: run, run: '' });
    });
});

describe('given an OL file whose name holds characters of URIs and of glob patterns', () => {
    // the name is encoded in the paths, as the port says: 50% #1 (a) [b]{c,d}
    const name = encodeURIComponent('50% #1 (a) [b]{c,d}');
    const access = memoryFolderOf('statistics-output', `/output/${name}`);

    test('its run folder is found with the encoded name, which decodes to the name of the file', async () => {
        // when
        const found = await runFoldersOf(access, '/output');

        // then
        expect(found).toEqual([`/output/${name}/memory-model`]);
        expect(name).toBe('50%25%20%231%20(a)%20%5Bb%5D%7Bc%2Cd%7D');
        expect(decodeURIComponent(nameOf(`/output/${name}`))).toBe('50% #1 (a) [b]{c,d}');
    });

    test('its run folder is the view of itself, and a name from the list appends to its folder as it is', async () => {
        // given
        const folder = `/output/${name}/memory-model`;

        // when
        const runs = await runsOfView(access, folder);
        const names = await access.list(`/output/${name}`);

        // then
        expect(runs).toEqual(['']);
        expect(names?.map(entry => childOf(`/output/${name}`, entry))).toEqual([folder]);
    });
});

describe('given an evaluation with targets and repetitions', () => {
    const access = memoryFolderOf('hill-climbing-evaluation-targets', '/output/search');
    const memoryModel = '/output/search/memory-model';

    test('each repetition of each target is a run folder', async () => {
        // when
        const found = await runFoldersOf(access, '/output');

        // then
        expect(found).toEqual([`${memoryModel}/target-0/repetition-0`, `${memoryModel}/target-1/repetition-0`]);
    });

    test('a repetition belongs to the view of the memory-model folder, and a target finds its runs', async () => {
        // when
        const place = runPlaceOf(`${memoryModel}/target-1/repetition-0`);
        const ofTarget = await runFoldersOf(access, `${memoryModel}/target-1`);
        const ofView = await runsOfView(access, memoryModel);

        // then
        expect(place).toEqual({ folder: memoryModel, run: 'target-1/repetition-0' });
        expect(ofTarget).toEqual([`${memoryModel}/target-1/repetition-0`]);
        expect(ofView).toEqual(['target-0/repetition-0', 'target-1/repetition-0']);
    });

    test('repetitions without targets belong to the memory-model folder, by their numbers', async () => {
        // given
        const repetitions = memoryFolderOf('statistics-output', '/a');
        const text = repetitions.files.get('/a/memory-model/execution-information.json') ?? '';
        for(const repetition of ['repetition-9', 'repetition-10']) {
            repetitions.write(`/b/memory-model/${repetition}/execution-information.json`, text, true);
        }

        // when
        const runs = await runsOfView(repetitions, '/b/memory-model');
        const place = runPlaceOf('/b/memory-model/repetition-9');

        // then
        expect(runs).toEqual(['repetition-9', 'repetition-10']);
        expect(place).toEqual({ folder: '/b/memory-model', run: 'repetition-9' });
    });
});
