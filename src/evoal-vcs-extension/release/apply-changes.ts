/**
 * Turns the change files into the next version, as the job `release` does: `package.json`, `package-lock.json` and
 *   the changelog, without the headings of the kinds of changes. For a version by hand, e.g. with new first numbers.
 *
 * Usage: node release/apply-changes.ts   (in the folder of the extension)
 */
import { applyChanges, pendingChanges } from './project.ts';

const changes = pendingChanges();

if(changes.length === 0) {
    console.error('There are no change files. Write the section of the new version in CHANGELOG.md by hand.');
    process.exitCode = 1;
} else {
    const version = applyChanges();
    console.log(`Version ${version}`);
}
