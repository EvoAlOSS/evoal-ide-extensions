import { readdirSync, statSync, type Dirent } from 'node:fs';
import { join } from 'node:path';

/**
 * Lists the files that "Set Surrogate Folder" offers as the training data: the files of the folder
 *   and the links to files, without subfolders and without hidden files such as `.DS_Store`.
 *
 * @returns The paths of the files, sorted by their names as people read them.
 * @throws Error if the folder cannot be read.
 */
export function dataFilesIn(folder: string): readonly string[] {
    const entries = readdirSync(folder, { withFileTypes: true });

    return entries.filter(entry => !entry.name.startsWith('.'))
                  .filter(entry => isFile(folder, entry))
                  .map(entry => entry.name)
                  .sort((first, second) => first.localeCompare(second))
                  .map(name => join(folder, name));
}

/**
 * @returns Whether the entry is a file or a link to a file. A link that cannot be followed is none.
 */
function isFile(folder: string, entry: Dirent): boolean {
    if(entry.isFile()) {
        return true;
    }
    if(!entry.isSymbolicLink()) {
        return false;
    }

    const path = join(folder, entry.name);
    try {
        const target = statSync(path, { throwIfNoEntry: false });
        return target?.isFile() ?? false;
    } catch {
        // expected: a loop of links, or a target that this process may not look at
        return false;
    }
}
