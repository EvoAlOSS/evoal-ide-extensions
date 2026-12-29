/**
 * Where the runs of a memory model are: a run folder holds `execution-information.json`, and the evaluation
 *   setup writes one run folder per repetition, `memory-model/repetition-<r>/` or
 *   `memory-model/target-<t>/repetition-<r>/`.
 */
import { EXECUTION_INFORMATION, FOLDER_NAME, REPETITION, TARGET } from '@evoal/models/memory-model';

import { childOf, nameOf, parentOf, type RunFolderAccess } from './folder-access.js';

/**
 * A run folder and the folder that a view shows it in.
 */
export interface RunPlace {
    /**
     * The folder of the view: the `memory-model/` folder of an evaluation setup, which holds the runs of its
     *   repetitions, otherwise the run folder itself.
     */
    readonly folder: string;
    /** The run folder relative to {@link folder}, e.g. `target-1/repetition-0`, or `''` for the folder itself. */
    readonly run: string;
}

/**
 * Finds the run folders at or below a folder: the folder itself if it is one, the repetitions and targets
 *   of an evaluation setup in it, its subfolder `memory-model/`, and the folders `<name>/memory-model/` of
 *   the output folder of a run. It looks no deeper, so that a large folder costs little.
 *
 * @returns The run folders, in the order of their names.
 */
export async function runFoldersOf(access: RunFolderAccess, folder: string): Promise<string[]> {
    const names = await access.list(folder);
    if(names === undefined) {
        return [];
    }

    if(names.includes(EXECUTION_INFORMATION)) {
        return [folder];
    }

    const evaluation = await evaluationRunsOf(access, folder, names);
    if(evaluation.length > 0) {
        return evaluation;
    }

    if(names.includes(FOLDER_NAME)) {
        return memoryModelRunsOf(access, childOf(folder, FOLDER_NAME));
    }

    const runs: string[] = [];
    for(const name of sorted(names)) {
        const memoryModel = childOf(childOf(folder, name), FOLDER_NAME);
        runs.push(...await memoryModelRunsOf(access, memoryModel));
    }

    return runs;
}

/**
 * @param folder A run folder.
 * @returns The folder of its view and its place there: a repetition of an evaluation setup belongs to the
 *   folder above its repetitions and targets.
 */
export function runPlaceOf(folder: string): RunPlace {
    const name = nameOf(folder);
    const parent = parentOf(folder);
    if(!REPETITION.test(name) || parent === undefined) {
        return { folder, run: '' };
    }

    const parentName = nameOf(parent);
    const grandParent = parentOf(parent);
    if(TARGET.test(parentName) && grandParent !== undefined) {
        return { folder: grandParent, run: `${parentName}/${name}` };
    }

    return { folder: parent, run: name };
}

/**
 * @param folder The folder of a view.
 * @returns The runs of the view relative to its folder, `''` if the folder is a run folder itself.
 */
export async function runsOfView(access: RunFolderAccess, folder: string): Promise<string[]> {
    const runs = await runFoldersOf(access, folder);

    return runs.map(run => runPlaceOf(run))
               .filter(place => place.folder === folder)
               .map(place => place.run);
}

/**
 * @returns The run folders of a `memory-model/` folder: the folder itself, or the runs of an evaluation setup.
 */
async function memoryModelRunsOf(access: RunFolderAccess, folder: string): Promise<string[]> {
    const names = await access.list(folder);
    if(names === undefined) {
        return [];
    }

    if(names.includes(EXECUTION_INFORMATION)) {
        return [folder];
    }

    return evaluationRunsOf(access, folder, names);
}

/**
 * @returns The run folders of the repetitions and targets of an evaluation setup in the folder.
 */
async function evaluationRunsOf(access: RunFolderAccess,
                                folder: string,
                                names: readonly string[]): Promise<string[]> {
    const runs: string[] = [];
    for(const name of sorted(names)) {
        const child = childOf(folder, name);
        if(REPETITION.test(name)) {
            runs.push(...await runFolderOrNothing(access, child));
        } else if(TARGET.test(name)) {
            const repetitions = sorted(await access.list(child) ?? []).filter(entry => REPETITION.test(entry));
            for(const repetition of repetitions) {
                runs.push(...await runFolderOrNothing(access, childOf(child, repetition)));
            }
        }
    }

    return runs;
}

/**
 * @returns The folder if it holds `execution-information.json`, otherwise nothing.
 */
async function runFolderOrNothing(access: RunFolderAccess, folder: string): Promise<string[]> {
    const names = await access.list(folder);

    return names?.includes(EXECUTION_INFORMATION) === true ? [folder] : [];
}

/**
 * @returns The names in the order of their texts, with numbers compared by their values, so that
 *   `repetition-10` follows `repetition-9`.
 */
function sorted(names: readonly string[]): string[] {
    return [...names].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}
