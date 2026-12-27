/**
 * The files of the extensions that a release reads and changes, from the root of the repository.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { EXTENSIONS, type Extension } from './extensions.ts';
import type { ReleaseProject } from './release-job.ts';
import { changeFiles, withNoChangesLines, withoutKindHeadings } from './version.ts';

/**
 * @param folder The root of the repository.
 * @returns The version of the extensions, which all have the same one.
 * @throws Error If the versions in their `package.json` differ.
 */
export function currentVersion(folder: string = '.'): string {
    const versions = EXTENSIONS.map(extension => {
        const packageJsonFile = join(folder, extension.folder, 'package.json');
        const packageJson = readFileSync(packageJsonFile, 'utf8');

        return versionIn(packageJson);
    });

    if(new Set(versions).size > 1) {
        const named = EXTENSIONS.map((extension, position) => `${extension.name} ${versions[position]}`).join(', ');
        throw new Error(`The extensions have different versions: ${named}. They always have the same version.`);
    }

    return versions[0];
}

/**
 * @param folder The root of the repository.
 * @returns The paths of the change files that no version has yet, relative to the root.
 */
export function pendingChanges(folder: string = '.'): readonly string[] {
    const changesetFolder = join(folder, '.changeset');
    const fileNames = readdirSync(changesetFolder);

    return changeFiles(fileNames).map(name => `.changeset/${name}`);
}

/**
 * Finds the commit that set a version: the last commit that added the line `"version": "<version>"` to the
 *   `package.json` of EvoAl Languages. A commit that only reformats the line does not count, since the line stays.
 *
 * @param version The version.
 * @param folder The root of the repository, with its whole history.
 * @returns The hash of the commit.
 */
export function commitOfVersion(version: string, folder: string = '.'): string {
    const packageJsonFile = `${EXTENSIONS[0].folder}/package.json`;
    const commit = git(folder, 'log', '-1', '--format=%H', `-S"version": "${version}"`, '--', packageJsonFile);

    if(commit === '') {
        throw new Error(`No commit sets the version ${version} in ${packageJsonFile}.`);
    }

    const packageJsonOfCommit = git(folder, 'show', `${commit}:${packageJsonFile}`);
    const versionOfCommit = versionIn(packageJsonOfCommit);

    if(versionOfCommit !== version) {
        throw new Error(`The commit ${commit} was taken for version ${version}, but sets ${versionOfCommit}.`);
    }

    return commit;
}

/**
 * @param commit The commit.
 * @param folder The root of the repository.
 * @returns The changelog of the extension as it is in the commit, or `undefined` if the commit has none, as
 *   for EvoAl Workbench before it existed.
 */
export function changelogOf(commit: string, extension: Extension, folder: string = '.'): string | undefined {
    const changelogFile = `${extension.folder}/CHANGELOG.md`;
    const listed = git(folder, 'ls-tree', '--name-only', commit, '--', changelogFile);

    return listed === '' ? undefined : git(folder, 'show', `${commit}:${changelogFile}`);
}

/**
 * Turns the change files into the next version: sets the number in the `package.json` of each extension and in
 *   `package-lock.json`, which Changesets leaves out, writes the changelogs without the headings of the kinds of
 *   changes, with a line in the empty section of an extension without changes, and deletes the files.
 *
 * The command line tool of Changesets is started directly, since `npx` would download the unrelated npm package
 *   `changeset` in a folder without it.
 *
 * @param folder The root of the repository, a git repository in which the change files are committed.
 * @returns The new version.
 */
export function applyChanges(folder: string = '.'): string {
    const resolver = createRequire(import.meta.url);
    const changeset = resolver.resolve('@changesets/cli/bin.js');
    execFileSync(process.execPath, [changeset, 'version'], { cwd: folder, stdio: ['ignore', 'inherit', 'inherit'] });

    const version = currentVersion(folder);
    writeVersionOfLock(folder, version);

    const changelogFiles = EXTENSIONS.map(extension => join(folder, extension.folder, 'CHANGELOG.md'));
    const changelogs = changelogFiles.map(file => {
        const changelog = readFileSync(file, 'utf8');

        return withoutKindHeadings(changelog);
    });
    const completed = withNoChangesLines(changelogs, version);
    changelogFiles.forEach((file, position) => writeFileSync(file, completed[position]));

    return version;
}

/**
 * @param folder The root of the repository.
 * @returns The project in the folder, for the job `release`.
 */
export function projectIn(folder: string): ReleaseProject {
    return {
        currentVersion: () => currentVersion(folder),
        pendingChanges: () => pendingChanges(folder),
        commitOfVersion: version => commitOfVersion(version, folder),
        changelogOf: (commit, extension) => changelogOf(commit, extension, folder),
        applyChanges: () => applyChanges(folder),
        contentOf: file => {
            const path = join(folder, file);

            return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
        },
    };
}

/** Sets the version of each extension in `package-lock.json`, which Changesets leaves out. */
function writeVersionOfLock(folder: string, version: string): void {
    const lockFile = join(folder, 'package-lock.json');
    const text = readFileSync(lockFile, 'utf8');
    const lock: unknown = JSON.parse(text);

    if(!isObject(lock) || !isObject(lock.packages)) {
        throw new Error('package-lock.json has no "packages".');
    }

    for(const extension of EXTENSIONS) {
        const entry = lock.packages[extension.folder];

        if(!isObject(entry)) {
            throw new Error(`package-lock.json has no entry for ${extension.folder} in "packages".`);
        }

        entry.version = version;
    }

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
