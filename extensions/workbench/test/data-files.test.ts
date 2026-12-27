import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { dataFilesIn } from '../src/runs/data-files.ts';

let root: string;

beforeAll(() => {
    const temporaryFolder = tmpdir();
    const prefix = join(temporaryFolder, 'evoal data-');
    const createdFolder = mkdtempSync(prefix);
    root = realpathSync(createdFolder);
    for(const folder of ['data/subfolder', 'empty', 'only hidden', 'elsewhere']) {
        const path = join(root, folder);
        mkdirSync(path, { recursive: true });
    }

    for(const file of ['data/points.json', 'data/B.csv', 'data/a.csv', 'data/.DS_Store', 'only hidden/.DS_Store',
                       'elsewhere/linked.json']) {
        const path = join(root, file);
        writeFileSync(path, '');
    }

    const linkedFile = join(root, 'elsewhere/linked.json');
    const linkToFile = join(root, 'data/linked.json');
    symlinkSync(linkedFile, linkToFile);
    const linkedFolder = join(root, 'elsewhere');
    const linkToFolder = join(root, 'data/linked folder');
    symlinkSync(linkedFolder, linkToFolder);
    const missing = join(root, 'missing.json');
    const brokenLink = join(root, 'data/broken.json');
    symlinkSync(missing, brokenLink);
    const loop = join(root, 'data/loop');
    symlinkSync(loop, loop);
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('given a folder with files, links, a link loop, a subfolder and a hidden file', () => {
    test('the files and the links to files are offered, sorted by name as people read them', () => {
        // given
        const folder = join(root, 'data');

        // when
        const files = dataFilesIn(folder);

        // then
        const expected = ['a.csv', 'B.csv', 'linked.json', 'points.json'].map(name => join(folder, name));
        expect(files).toEqual(expected);
    });
});

describe('given a folder without data files', () => {
    test.each([['empty'], ['only hidden']])('no file is offered in "%s"', name => {
        // given
        const folder = join(root, name);

        // when
        const files = dataFilesIn(folder);

        // then
        expect(files).toEqual([]);
    });
});

describe('given a folder that does not exist', () => {
    test('the error names the folder', () => {
        // given
        const folder = join(root, 'missing');

        // when
        const list = (): readonly string[] => dataFilesIn(folder);

        // then
        expect(list).toThrow(folder);
    });
});
