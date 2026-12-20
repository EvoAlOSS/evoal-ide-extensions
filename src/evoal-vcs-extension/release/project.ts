/**
 * The files of the extension that a release reads and changes.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { changeFiles } from './version.ts';

/** The version in `package.json`. */
export function currentVersion(): string {
    return JSON.parse(readFileSync('package.json', 'utf8')).version;
}

/** The paths of the change files that no version has yet. */
export function pendingChanges(): string[] {
    return changeFiles(readdirSync('.changeset')).map(name => `.changeset/${name}`);
}

/**
 * Turns the change files into the next version: sets the number in `package.json` and in
 *   `package-lock.json`, which Changesets leaves out, writes the changelog and deletes the files.
 *
 * @returns the new version
 */
export function applyChanges(): string {
    execFileSync('npx', ['changeset', 'version'], { stdio: ['ignore', 'inherit', 'inherit'] });

    const version = currentVersion();
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
    lock.version = version;
    lock.packages[''].version = version;
    writeFileSync('package-lock.json', `${JSON.stringify(lock, undefined, 4)}\n`);

    return version;
}
