/**
 * Checks the change files and the version of the extension.
 *
 * Usage: node release/check.ts
 */
import { readFileSync } from 'node:fs';
import { currentVersion, pendingChanges } from './project.ts';
import { isPreRelease, problemOf } from './version.ts';

const version = currentVersion();
console.log(`Version ${version}, a ${isPreRelease(version) ? 'pre-release' : 'release'}`);

for (const file of pendingChanges()) {
    const problem = problemOf(readFileSync(file, 'utf8'));
    console.log(`${file}: ${problem ?? 'ok'}`);

    if (problem !== undefined) {
        process.exitCode = 1;
    }
}
