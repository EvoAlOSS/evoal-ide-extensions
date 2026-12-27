import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { EXTENSIONS } from '../extensions.ts';
import { applyChanges, changelogOf, commitOfVersion, currentVersion, pendingChanges } from '../project.ts';

/** The two extensions. */
const [LANGUAGES, WORKBENCH] = EXTENSIONS;

/** The root of the repository, with the configuration of Changesets. */
const ROOT = resolve(import.meta.dirname, '../..');

/** The `package.json` of EvoAl Languages, whose history decides the commit of a version. */
const LANGUAGES_PACKAGE = 'extensions/languages/package.json';

/** The `package.json` of EvoAl Workbench. */
const WORKBENCH_PACKAGE = 'extensions/workbench/package.json';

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

/** Writes a file in the folder of the test. */
function write(file: string, content: string): void {
    const path = join(folder, file);
    const parent = join(path, '..');
    mkdirSync(parent, { recursive: true });
    writeFileSync(path, content);
}

/** Reads a file in the folder of the test. */
function read(file: string): string {
    const path = join(folder, file);

    return readFileSync(path, 'utf8');
}

/** The `package.json` of an extension with a version and a dependency. */
function packageJson(version: string,
                     langium: string = '4.5.0',
                     indent: number = 4,
                     name: string = 'evoal-languages'): string {
    const text = JSON.stringify({ name, version, dependencies: { langium } }, undefined, indent);

    return `${text}\n`;
}

/** Writes the `package.json` of both extensions with the same version. */
function writeBothPackages(version: string): void {
    write(LANGUAGES_PACKAGE, packageJson(version));
    write(WORKBENCH_PACKAGE, packageJson(version, '4.5.0', 4, 'evoal-workbench'));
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
        write(LANGUAGES_PACKAGE, packageJson('0.9.54'));
        commit('Version 0.9.54');
        write(LANGUAGES_PACKAGE, packageJson('0.9.55'));
        const versionCommit = commit('Version 0.9.55');
        write(LANGUAGES_PACKAGE, packageJson('0.9.55', '4.6.0'));
        commit('A newer Langium');

        // when
        const found = commitOfVersion('0.9.55', folder);

        // then
        expect(found).toBe(versionCommit);
    });

    test('a commit that only reformats package.json is not the commit of the version', () => {
        // given
        write(LANGUAGES_PACKAGE, packageJson('0.9.55'));
        const versionCommit = commit('Version 0.9.55');
        write(LANGUAGES_PACKAGE, packageJson('0.9.55', '4.5.0', 2));
        commit('Two spaces');

        // when
        const found = commitOfVersion('0.9.55', folder);

        // then
        expect(found).toBe(versionCommit);
    });

    test('a version that no commit set is an error', () => {
        // given
        write(LANGUAGES_PACKAGE, packageJson('0.9.55'));
        commit('Version 0.9.55');

        // when
        const lookup = () => commitOfVersion('0.9.56', folder);

        // then
        expect(lookup).toThrow('No commit sets the version 0.9.56 in extensions/languages/package.json.');
    });
});

describe('given a package.json that moved into extensions/languages, next to the one of the Workbench', () => {
    test('the move counts as the commit of its version, and the next version has its own commit', () => {
        // the job looks only for the commit of the current version, which the next one removes
        // given
        write('src/evoal-vcs-extension/package.json', packageJson('0.9.56'));
        commit('Version 0.9.56');
        mkdirSync(join(folder, 'extensions'));
        git('mv', 'src/evoal-vcs-extension', 'extensions/languages');
        write(WORKBENCH_PACKAGE, packageJson('0.9.56', '4.5.0', 4, 'evoal-workbench'));
        const moveCommit = commit('Two extensions');

        // when
        const foundForMove = commitOfVersion('0.9.56', folder);
        writeBothPackages('0.9.57');
        const versionCommit = commit('Version 0.9.57');
        const found = commitOfVersion('0.9.57', folder);

        // then
        expect(foundForMove).toBe(moveCommit);
        expect(found).toBe(versionCommit);
    });
});

describe('given changelogs that changed after a commit', () => {
    test('the changelog of the commit is read, not the one of the working tree', () => {
        // given
        write('extensions/languages/CHANGELOG.md', '## 0.9.55\n\n- Old\n');
        const versionCommit = commit('Version 0.9.55');
        write('extensions/languages/CHANGELOG.md', '## 0.9.55\n\n- New\n');

        // when
        const changelog = changelogOf(versionCommit, LANGUAGES, folder);

        // then
        expect(changelog).toBe('## 0.9.55\n\n- Old');
    });

    test('an extension without a changelog in the commit has none', () => {
        // given
        write('extensions/languages/CHANGELOG.md', '## 0.9.55\n\n- Old\n');
        const versionCommit = commit('Version 0.9.55');
        write('extensions/workbench/CHANGELOG.md', '# Changelog\n');
        commit('The Workbench');

        // when
        const changelog = changelogOf(versionCommit, WORKBENCH, folder);

        // then
        expect(changelog).toBeUndefined();
    });
});

describe('given two extensions', () => {
    test('their version and the change files are read from the root', () => {
        // given
        writeBothPackages('0.9.55');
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

    test('different versions are an error', () => {
        // given
        write(LANGUAGES_PACKAGE, packageJson('0.9.57'));
        write(WORKBENCH_PACKAGE, packageJson('0.9.56', '4.5.0', 4, 'evoal-workbench'));

        // when
        const version = () => currentVersion(folder);

        // then
        expect(version).toThrow('The extensions have different versions: evoal-languages 0.9.57,'
            + ' evoal-workbench 0.9.56. They always have the same version.');
    });
});

describe('given two extensions in a workspace with a committed change file', () => {
    /**
     * Writes the workspace with the version 0.9.56 and commits it with the change file. Both extensions build with a
     *   private package, which Changesets does not version.
     */
    function writeWorkspace(changeFile: string): void {
        write('package.json', `${JSON.stringify({
            name: 'evoal-ide-extensions',
            private: true,
            workspaces: ['packages/languages-api', 'extensions/languages', 'extensions/workbench'],
        }, undefined, 4)}\n`);
        write('packages/languages-api/package.json', `${JSON.stringify({
            name: '@evoal/languages-api',
            version: '0.0.0',
            private: true,
        }, undefined, 4)}\n`);
        for(const [path, name] of [[LANGUAGES_PACKAGE, 'evoal-languages'], [WORKBENCH_PACKAGE, 'evoal-workbench']]) {
            const text = JSON.stringify({
                name,
                version: '0.9.56',
                devDependencies: { '@evoal/languages-api': '*' },
            }, undefined, 4);
            write(path, `${text}\n`);
        }

        write('package-lock.json', `${JSON.stringify({
            name: 'evoal-ide-extensions',
            lockfileVersion: 3,
            packages: {
                '': { name: 'evoal-ide-extensions' },
                'extensions/languages': { name: 'evoal-languages', version: '0.9.56' },
                'extensions/workbench': { name: 'evoal-workbench', version: '0.9.56' },
            },
        }, undefined, 4)}\n`);
        write('extensions/languages/CHANGELOG.md', '# Changelog\n\n## 0.9.56\n\n- The editor checks constants.\n');
        write('extensions/workbench/CHANGELOG.md', '# Changelog\n');
        for(const file of ['.changeset/config.json', '.changeset/changelog.mjs']) {
            const pathInRoot = join(ROOT, file);
            const content = readFileSync(pathInRoot, 'utf8');
            write(file, content);
        }

        write('.changeset/hover.md', changeFile);
        commit('A change');
    }

    test('the next version is in both package.json and in package-lock.json', () => {
        // given
        writeWorkspace("---\n'evoal-languages': patch\n---\n\nThe hover text shows the unit.\n");

        // when
        const version = applyChanges(folder);

        // then
        const lockText = read('package-lock.json');
        const lock = JSON.parse(lockText);
        const versionInPackageJson = currentVersion(folder);
        expect(version).toBe('0.9.57');
        expect(versionInPackageJson).toBe('0.9.57');
        expect(lock.packages['extensions/languages'].version).toBe('0.9.57');
        expect(lock.packages['extensions/workbench'].version).toBe('0.9.57');
        expect(lock.packages['']).toEqual({ name: 'evoal-ide-extensions' });
    });

    test('the changelog of the changed extension has the text, the other one says that it has no changes', () => {
        // given
        writeWorkspace("---\n'evoal-languages': patch\n---\n\nThe hover text shows the unit.\n");

        // when
        applyChanges(folder);

        // then
        const languages = read('extensions/languages/CHANGELOG.md');
        const workbench = read('extensions/workbench/CHANGELOG.md');
        expect(languages).toBe('# Changelog\n\n'
            + '## 0.9.57\n\n- The hover text shows the unit.\n\n'
            + '## 0.9.56\n\n- The editor checks constants.\n');
        expect(workbench).toBe('# Changelog\n\n## 0.9.57\n\n'
            + 'No changes, released together with EvoAl Languages 0.9.57.\n');
    });

    test('a change of both extensions is in both changelogs', () => {
        // given
        writeWorkspace("---\n'evoal-languages': patch\n'evoal-workbench': patch\n---\n\nThe runs moved.\n");

        // when
        applyChanges(folder);

        // then
        const workbench = read('extensions/workbench/CHANGELOG.md');
        expect(workbench).toBe('# Changelog\n\n## 0.9.57\n\n- The runs moved.\n');
    });

    test('the change file is deleted', () => {
        // given
        writeWorkspace("---\n'evoal-workbench': patch\n---\n\nRun shows the time.\n");

        // when
        applyChanges(folder);

        // then
        const changes = pendingChanges(folder);
        expect(changes).toEqual([]);
    });
});
