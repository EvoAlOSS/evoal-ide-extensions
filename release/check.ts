/**
 * Checks that the extensions have the same version and that the change files are fine.
 *
 * Usage: node release/check.ts   (at the root of the repository)
 */
import { readFileSync } from 'node:fs';

import { currentVersion, pendingChanges } from './project.ts';
import { isPreRelease, problemOf } from './version.ts';

const version = currentVersion();
const kind = isPreRelease(version) ? 'pre-release' : 'release';
console.log(`Version ${version}, a ${kind}`);

for(const file of pendingChanges()) {
    const text = readFileSync(file, 'utf8');
    const problem = problemOf(text);
    console.log(`${file}: ${problem ?? 'ok'}`);

    if(problem !== undefined) {
        process.exitCode = 1;
    }
}
