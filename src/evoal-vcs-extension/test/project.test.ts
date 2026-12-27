import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { applyChanges, changelogOf, commitOfVersion, currentVersion, pendingChanges } from '../release/project.ts';

/** The folder of the extension, with the configuration of Changesets. */
const EXTENSION = resolve(import.meta.dirname, '..');

/**
 * An identity for the commits, since the machines of CI and GitHub have none, and no configuration of the machine,
 *   whose signing of commits or hooks could stop the tests.
 */
const GIT_ENVIRONMENT = {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.org',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.org',
};

let folder: string;

beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'evoal release-'));
    git('init', '-q', '-b', 'develop');
});

afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
});

/** Runs git in the folder of the test. */
function git(...args: readonly string[]): string {
    return execFileSync('git', args, { cwd: folder, env: GIT_ENVIRONMENT, encoding: 'utf8' }).trim();
}

/** Writes a file of the extension in the folder of the test. */
function write(file: string, content: string): void {
    const path = join(folder, file);
    const parent = join(path, '..');
    mkdirSync(parent, { recursive: true });
    writeFileSync(path, content);
}

/** Reads a file of the extension in the folder of the test. */
function read(file: string): string {
    const path = join(folder, file);

    return readFileSync(path, 'utf8');
}

/** The `package.json` of the extension with a version and a dependency. */
function packageJson(version: string, langium: string = '4.5.0', indent: number = 4): string {
    const text = JSON.stringify({ name: 'evoal-languages', version, dependencies: { langium } }, undefined, indent);

    return `${text}\n`;
}

/** Commits everything in the folder and returns the hash of the commit. */
function commit(message: string): string {
    git('add', '-A');
    git('commit', '-q', '-m', message);

    return git('rev-parse', 'HEAD');
}

describe('given the history of a package.json', () => {
    test('the commit of a version is the one that set it, not a later change of the dependencies', () => {
        // given
        write('package.json', packageJson('0.9.54'));
        commit('Version 0.9.54');
        write('package.json', packageJson('0.9.55'));
        const versionCommit = commit('Version 0.9.55');
        write('package.json', packageJson('0.9.55', '4.6.0'));
        commit('A newer Langium');

        // when
        const found = commitOfVersion('0.9.55', folder);

        // then
        expect(found).toBe(versionCommit);
    });

    test('a commit that only reformats package.json is not the commit of the version', () => {
        // given
        write('package.json', packageJson('0.9.55'));
        const versionCommit = commit('Version 0.9.55');
        write('package.json', packageJson('0.9.55', '4.5.0', 2));
        commit('Two spaces');

        // when
        const found = commitOfVersion('0.9.55', folder);

        // then
        expect(found).toBe(versionCommit);
    });

    test('a version that no commit set is an error', () => {
        // given
        write('package.json', packageJson('0.9.55'));
        commit('Version 0.9.55');

        // when
        const lookup = () => commitOfVersion('0.9.56', folder);

        // then
        expect(lookup).toThrow('No commit sets the version 0.9.56 in package.json.');
    });
});

describe('given a changelog that changed after a commit', () => {
    test('the changelog of the commit is read, not the one of the working tree', () => {
        // given
        write('CHANGELOG.md', '## 0.9.55\n\n- Old\n');
        const versionCommit = commit('Version 0.9.55');
        write('CHANGELOG.md', '## 0.9.55\n\n- New\n');

        // when
        const changelog = changelogOf(versionCommit, folder);

        // then
        expect(changelog).toBe('## 0.9.55\n\n- Old');
    });
});

describe('given an extension in a folder', () => {
    test('the version and the change files are read from that folder', () => {
        // given
        write('package.json', packageJson('0.9.55'));
        write('.changeset/README.md', 'Change files');
        write('.changeset/b.md', 'B');
        write('.changeset/a.md', 'A');

        // when
        const version = currentVersion(folder);
        const changes = pendingChanges(folder);

        // then
        expect(version).toBe('0.9.55');
        expect(changes).toEqual(['.changeset/a.md', '.changeset/b.md']);
    });
});

describe('given an extension with a committed change file', () => {
    beforeEach(() => {
        write('package.json', packageJson('0.9.55'));
        write('package-lock.json', `${JSON.stringify({
            name: 'evoal-languages',
            version: '0.9.55',
            lockfileVersion: 3,
            packages: { '': { name: 'evoal-languages', version: '0.9.55' } },
        }, undefined, 4)}\n`);
        write('CHANGELOG.md', '# Changelog\n\n## 0.9.55\n\n- The editor checks constants.\n');
        for(const file of ['.changeset/config.json', '.changeset/changelog.mjs']) {
            const pathInExtension = join(EXTENSION, file);
            const content = readFileSync(pathInExtension, 'utf8');
            write(file, content);
        }

        write('.changeset/hover.md', "---\n'evoal-languages': patch\n---\n\nThe hover text shows the unit.\n");
        commit('The hover text shows the unit');
    });

    test('the next version is in package.json and package-lock.json', () => {
        // when
        const version = applyChanges(folder);

        // then
        const lockText = read('package-lock.json');
        const lock = JSON.parse(lockText);
        const versionInPackageJson = currentVersion(folder);
        expect(version).toBe('0.9.56');
        expect(versionInPackageJson).toBe('0.9.56');
        expect(lock.version).toBe('0.9.56');
        expect(lock.packages[''].version).toBe('0.9.56');
    });

    test('the changelog has the text of the change file without the heading of its kind', () => {
        // when
        applyChanges(folder);

        // then
        const changelog = read('CHANGELOG.md');
        expect(changelog).toBe('# Changelog\n\n'
            + '## 0.9.56\n\n- The hover text shows the unit.\n\n'
            + '## 0.9.55\n\n- The editor checks constants.\n');
    });

    test('the change file is deleted', () => {
        // when
        applyChanges(folder);

        // then
        const changes = pendingChanges(folder);
        expect(changes).toEqual([]);
    });
});
