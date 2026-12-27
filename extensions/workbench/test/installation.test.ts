import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { installationProblemOf } from '../src/runs/installation.ts';

let root: string;

beforeAll(() => {
    const temporaryFolder = tmpdir();
    const prefix = join(temporaryFolder, 'evoal installation-');
    const createdFolder = mkdtempSync(prefix);
    root = realpathSync(createdFolder);
    for(const folder of ['evoal/bin', 'not evoal', 'folder as file/bin/paths.env', 'locked/evoal/bin']) {
        const path = join(root, folder);
        mkdirSync(path, { recursive: true });
    }

    const pathsEnv = join(root, 'evoal/bin/paths.env');
    writeFileSync(pathsEnv, 'EVOAL_JVM_ARGUMENTS=()\n');
    const file = join(root, 'a file');
    writeFileSync(file, '');
    const locked = join(root, 'locked');
    chmodSync(locked, 0o000);
});

afterAll(() => {
    const locked = join(root, 'locked');
    chmodSync(locked, 0o700);
    rmSync(root, { recursive: true, force: true });
});

/** Whether the tests run as root, for whom no permission keeps a folder closed. */
const isRoot = process.getuid?.() === 0;

describe('given an installation with bin/paths.env', () => {
    test('a run can start', () => {
        // given
        const home = join(root, 'evoal');

        // when
        const problem = installationProblemOf(home);

        // then
        expect(problem).toBeUndefined();
    });
});

describe('given a folder that does not exist', () => {
    test.each([['missing'], ['a file']])('the message names "%s" and the setting', name => {
        // given
        const home = join(root, name);

        // when
        const problem = installationProblemOf(home);

        // then
        expect(problem).toBe(`The folder ${home} of evoal.home does not exist.`
                             + ' Set evoal.home to the folder of the EvoAl installation.');
    });
});

describe('given a folder in a folder that may not be looked into', () => {
    test.skipIf(isRoot)('the message says that the folder cannot be read', () => {
        // given
        const home = join(root, 'locked/evoal');

        // when
        const problem = installationProblemOf(home);

        // then
        expect(problem).toBe(`The folder ${home} of evoal.home cannot be read.`
                             + ' Set evoal.home to the folder of the EvoAl installation.');
    });
});

describe('given a folder without a readable bin/paths.env', () => {
    test.each([['not evoal'], ['folder as file']])('the message says that "%s" is no installation', name => {
        // given
        const home = join(root, name);

        // when
        const problem = installationProblemOf(home);

        // then
        expect(problem).toBe(`The folder ${home} of evoal.home has no readable bin/paths.env, so it is no EvoAl`
                             + ' installation. Set evoal.home to the folder of the EvoAl installation.');
    });
});
