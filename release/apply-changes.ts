/**
 * Turns the change files into the next version, as the job `release` does: the `package.json` and the changelog of
 *   each extension and `package-lock.json`. For a version by hand, e.g. with new first numbers.
 *
 * Usage: node release/apply-changes.ts   (at the root of the repository)
 */
import { applyChanges, pendingChanges } from './project.ts';

const changes = pendingChanges();

if(changes.length === 0) {
    console.error('There are no change files. Write the section of the new version in each CHANGELOG.md by hand.');
    process.exitCode = 1;
} else {
    const version = applyChanges();
    console.log(`Version ${version}`);
}
