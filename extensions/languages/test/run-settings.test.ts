import { homedir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, test } from 'vitest';

import type { RunSettings, RunSettingsProblem } from '@evoal/languages-api';

import { runSettingsOf } from '../src/run-settings.ts';

/** The installation of EvoAl, with a space in its path. */
const HOME = '/opt/evoal 2027';

/** The workspace of two folders. */
const WORKSPACE_FOLDERS = ['/ws/one', '/ws/two'];

/** The file that runs, in a subfolder of the second workspace folder. */
const FILE = '/ws/two/problems/search.ol';

/**
 * @param values The values of `evoal.search-path.folders`, `.ignore-root` and `.main-file-directory`.
 * @returns The run settings of the file, which the test expects to exist.
 */
function settingsOf(values: readonly unknown[] = [],
                    workspaceFolders: readonly string[] = WORKSPACE_FOLDERS,
                    file: string = FILE): RunSettings {
    const settings = runSettingsOf([HOME, ...values], workspaceFolders, file);
    expect(settings).not.toHaveProperty('problem');

    return settings as RunSettings;
}

describe('given evoal.home', () => {
    test('without it, the problem says to set it', () => {
        // when
        const settings = runSettingsOf([undefined], WORKSPACE_FOLDERS, FILE);

        // then
        expect(settings).toEqual({ problem: 'evoal.home is not set. Set it to the folder of the EvoAl installation.' });
    });

    test('a relative folder is a problem that names the setting', () => {
        // when
        const settings = runSettingsOf(['evoal'], WORKSPACE_FOLDERS, FILE) as RunSettingsProblem;

        // then
        expect(settings.problem).toMatch(/evoal\.home/);
    });

    test('a leading ~ is the home folder', () => {
        // when
        const settings = runSettingsOf(['~/bin/evoal'], WORKSPACE_FOLDERS, FILE) as RunSettings;

        // then
        const home = homedir();
        const expected = join(home, 'bin/evoal');
        expect(settings.installation).toEqual({ kind: 'local', home: expected });
    });
});

describe('given the settings of the search path', () => {
    test('a run starts in the workspace folder that contains the file, which is its search path', () => {
        // when
        const settings = settingsOf();

        // then
        expect(settings).toEqual({
            installation: { kind: 'local', home: HOME },
            searchPath: ['/ws/two'],
            startFolder: '/ws/two'
        });
    });

    test('a run starts in the folder of the file if main-file-directory is on', () => {
        // when
        const settings = settingsOf([[], false, true]);

        // then
        expect(settings.searchPath).toEqual(['/ws/two/problems', '/ws/two']);
        expect(settings.startFolder).toBe('/ws/two/problems');
    });

    test('the search path contains the folders of the settings, also in the home folder', () => {
        // when
        const settings = settingsOf([['shared', ' ~/dl ', '~name', '/opt/dl']]);

        // then
        const home = homedir();
        const dl = join(home, 'dl');
        expect(settings.searchPath).toEqual(['/ws/two', '/ws/two/shared', dl, '/ws/two/~name', '/opt/dl']);
        expect(settings.startFolder).toBe('/ws/two');
    });

    test('a run starts in the workspace folder also if ignore-root is on, only the search path leaves it out', () => {
        // when
        const settings = settingsOf([['shared'], true]);

        // then
        expect(settings.searchPath).toEqual(['/ws/two/shared']);
        expect(settings.startFolder).toBe('/ws/two');
    });

    test('a run starts in the folder of the file without a workspace folder, with only absolute folders', () => {
        // when
        const withoutFolders = settingsOf([['shared', '/opt/dl']], []);
        const elsewhere = settingsOf([], WORKSPACE_FOLDERS, '/elsewhere/search.ol');

        // then
        expect(withoutFolders.searchPath).toEqual(['/opt/dl']);
        expect(withoutFolders.startFolder).toBe('/ws/two/problems');
        expect(elsewhere.searchPath).toEqual([]);
        expect(elsewhere.startFolder).toBe('/elsewhere');
    });
});

describe('given the Docker image as the installation', () => {
    test('a run names the image and its tag, and needs no evoal.home', () => {
        // given
        const docker = { kind: 'docker', image: 'ghcr.io/evoaloss/evoal', tag: 'nightly', command: 'docker' } as const;

        // when
        const settings = runSettingsOf([undefined], WORKSPACE_FOLDERS, FILE, docker);

        // then
        expect(settings).toEqual({
            installation: { kind: 'docker', image: 'ghcr.io/evoaloss/evoal', tag: 'nightly' },
            searchPath: ['/ws/two'],
            startFolder: '/ws/two'
        });
    });
});
