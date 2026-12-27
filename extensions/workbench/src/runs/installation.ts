import { accessSync, constants, statSync } from 'node:fs';
import { join } from 'node:path';

/** What a message says to do about a wrong installation. */
const WHAT_TO_DO = 'Set evoal.home to the folder of the EvoAl installation.';

/**
 * Checks the installation of EvoAl in `evoal.home` before a run. W4 replaces it with the setting of
 *   the installation.
 *
 * @param home The folder of `evoal.home`, with `~` resolved.
 * @returns What is wrong with the installation, or `undefined` if a run can start with it.
 */
export function installationProblemOf(home: string): string | undefined {
    const folderProblem = folderProblemOf(home);
    if(folderProblem !== undefined) {
        return folderProblem;
    }

    const paths = join(home, 'bin', 'paths.env');
    if(!isReadableFile(paths)) {
        return `The folder ${home} of evoal.home has no readable bin/paths.env, so it is no EvoAl installation. `
               + WHAT_TO_DO;
    }

    return undefined;
}

/**
 * @returns What is wrong with the folder of `evoal.home`, or `undefined` if it is a folder.
 */
function folderProblemOf(home: string): string | undefined {
    try {
        const folder = statSync(home, { throwIfNoEntry: false });
        return folder?.isDirectory() ? undefined : `The folder ${home} of evoal.home does not exist. ${WHAT_TO_DO}`;
    } catch {
        // expected: a folder above it does not allow this process to look into it
        return `The folder ${home} of evoal.home cannot be read. ${WHAT_TO_DO}`;
    }
}

/**
 * @returns Whether the path is a file, or a link to one, that this process may read.
 */
function isReadableFile(path: string): boolean {
    try {
        const file = statSync(path, { throwIfNoEntry: false });
        accessSync(path, constants.R_OK);
        return file?.isFile() ?? false;
    } catch {
        // expected: the file or a folder above it does not allow this process to read it
        return false;
    }
}
