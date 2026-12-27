/**
 * The files of the extension that a release reads and changes, in the folder of the extension.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import type { ReleaseProject } from './release-job.ts';
import { changeFiles, withoutKindHeadings } from './version.ts';

/**
 * @param folder The folder of the extension.
 * @returns The version in `package.json`.
 */
export function currentVersion(folder: string = '.'): string {
    const packageJsonFile = join(folder, 'package.json');
    const packageJson = readFileSync(packageJsonFile, 'utf8');

    return versionIn(packageJson);
}

/**
 * @param folder The folder of the extension.
 * @returns The paths of the change files that no version has yet, relative to the folder.
 */
export function pendingChanges(folder: string = '.'): readonly string[] {
    const changesetFolder = join(folder, '.changeset');
    const fileNames = readdirSync(changesetFolder);

    return changeFiles(fileNames).map(name => `.changeset/${name}`);
}

/**
 * Finds the commit that set a version: the last commit that added the line `"version": "<version>"` to
 *   `package.json`. A commit that only moves or reformats the line does not count, since the line stays.
 *
 * @param version The version.
 * @param folder The folder of the extension, in a git repository with its whole history.
 * @returns The hash of the commit.
 */
export function commitOfVersion(version: string, folder: string = '.'): string {
    const commit = git(folder, 'log', '-1', '--format=%H', `-S"version": "${version}"`, '--', 'package.json');

    if(commit === '') {
        throw new Error(`No commit sets the version ${version} in package.json.`);
    }

    const packageJsonOfCommit = git(folder, 'show', `${commit}:./package.json`);
    const versionOfCommit = versionIn(packageJsonOfCommit);

    if(versionOfCommit !== version) {
        throw new Error(`The commit ${commit} was taken for version ${version}, but sets ${versionOfCommit}.`);
    }

    return commit;
}

/**
 * @param commit The commit.
 * @param folder The folder of the extension, in a git repository.
 * @returns The changelog as it is in the commit.
 */
export function changelogOf(commit: string, folder: string = '.'): string {
    return git(folder, 'show', `${commit}:./CHANGELOG.md`);
}

/**
 * Turns the change files into the next version: sets the number in `package.json` and in `package-lock.json`, which
 *   Changesets leaves out, writes the changelog without the headings of the kinds of changes and deletes the files.
 *
 * The command line tool of Changesets that the extension depends on is started directly, since `npx` would download
 *   the unrelated npm package `changeset` in a folder without it.
 *
 * @param folder The folder of the extension, in a git repository in which the change files are committed.
 * @returns The new version.
 */
export function applyChanges(folder: string = '.'): string {
    const resolver = createRequire(import.meta.url);
    const changeset = resolver.resolve('@changesets/cli/bin.js');
    execFileSync(process.execPath, [changeset, 'version'], { cwd: folder, stdio: ['ignore', 'inherit', 'inherit'] });

    const version = currentVersion(folder);
    writeVersionOfLock(folder, version);

    const changelogFile = join(folder, 'CHANGELOG.md');
    const changelog = readFileSync(changelogFile, 'utf8');
    const cleanedChangelog = withoutKindHeadings(changelog);
    writeFileSync(changelogFile, cleanedChangelog);

    return version;
}

/**
 * @param folder The folder of the extension.
 * @returns The project in the folder, for the job `release`.
 */
export function projectIn(folder: string): ReleaseProject {
    return {
        currentVersion: () => currentVersion(folder),
        pendingChanges: () => pendingChanges(folder),
        commitOfVersion: version => commitOfVersion(version, folder),
        changelogOf: commit => changelogOf(commit, folder),
        applyChanges: () => applyChanges(folder),
        contentOf: file => {
            const path = join(folder, file);

            return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
        },
    };
}

/** Sets the version in `package-lock.json`, which Changesets leaves out. */
function writeVersionOfLock(folder: string, version: string): void {
    const lockFile = join(folder, 'package-lock.json');
    const text = readFileSync(lockFile, 'utf8');
    const lock: unknown = JSON.parse(text);

    if(!isObject(lock) || !isObject(lock.packages) || !isObject(lock.packages[''])) {
        throw new Error('package-lock.json has no entry for the extension in "packages".');
    }

    lock.version = version;
    lock.packages[''].version = version;

    const updatedLock = JSON.stringify(lock, undefined, 4);
    writeFileSync(lockFile, `${updatedLock}\n`);
}

/** The version in the text of a `package.json`. */
function versionIn(packageJson: string): string {
    const parsed: unknown = JSON.parse(packageJson);
    const version = isObject(parsed) ? parsed.version : undefined;

    if(typeof version !== 'string') {
        throw new Error('package.json has no version.');
    }

    return version;
}

/** Whether a parsed JSON value is an object with named entries. */
function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Runs git in a folder and returns its output without the line break at the end. */
function git(folder: string, ...args: readonly string[]): string {
    return execFileSync('git', args, { cwd: folder, encoding: 'utf8' }).trimEnd();
}
