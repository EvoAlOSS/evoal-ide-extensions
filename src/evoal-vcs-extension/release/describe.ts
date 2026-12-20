/**
 * Checks that a tag belongs to the version in `package.json`, writes the changes of this version
 *   into a file and prints `pre-release=true` or `pre-release=false` for the workflow on GitHub.
 *
 * Usage: node release/describe.ts <tag> <file for the changes>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { currentVersion } from './project.ts';
import { changesOf, isPreRelease } from './version.ts';

const [tag, notesFile] = process.argv.slice(2);
const version = currentVersion();

if (tag !== version) {
    throw new Error(`The tag is '${tag}', but package.json has the version '${version}'.`);
}

writeFileSync(notesFile, `${changesOf(readFileSync('CHANGELOG.md', 'utf8'), version)}\n`);
console.log(`pre-release=${isPreRelease(version)}`);
