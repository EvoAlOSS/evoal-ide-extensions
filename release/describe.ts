/**
 * Checks that a tag belongs to the version of the extensions, writes the changes of this version into a
 *   file and prints `pre-release=true` or `pre-release=false` for the workflow on GitHub.
 *
 * Usage: node release/describe.ts <tag> <file for the changes>   (at the root of the repository)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { EXTENSIONS } from './extensions.ts';
import { currentVersion } from './project.ts';
import { isPreRelease, releaseNotesOf } from './version.ts';

const [tag, notesFile] = process.argv.slice(2);
const version = currentVersion();

if(tag !== version) {
    throw new Error(`The tag is '${tag}', but the extensions have the version '${version}'.`);
}

const changelogs = EXTENSIONS.map(extension => {
    const changelogFile = join(extension.folder, 'CHANGELOG.md');
    const changelog = readFileSync(changelogFile, 'utf8');

    return { extension, changelog };
});
const notes = releaseNotesOf(changelogs, version);
writeFileSync(notesFile, `${notes}\n`);
console.log(`pre-release=${isPreRelease(version)}`);
