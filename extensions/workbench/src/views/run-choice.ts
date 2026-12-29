/**
 * Which runs "Open Run" offers for a folder, without VS Code: one entry per panel, a run folder or the
 *   `memory-model/` folder of an evaluation setup with its repetitions.
 */
import { runPlaceOf } from '@evoal/run-views';

/**
 * A panel that "Open Run" offers.
 */
export interface RunChoice {
    /** The folder of the panel, as the folders of the runs give it. */
    readonly folder: string;
    /** The folder of the panel relative to the chosen folder, decoded, or the name of the chosen folder. */
    readonly label: string;
    /** The number of the runs that the panel offers, more than 1 for an evaluation setup. */
    readonly runs: number;
    /** The run that the panel shows first, for an evaluation setup with a single repetition. */
    readonly run?: string;
}

/**
 * @param chosen The folder that the user chose, as text in the form of the port of `@evoal/run-views`.
 * @param runs The run folders at or below it, as `runFoldersOf` finds them.
 * @returns One choice per panel, in the order of the runs.
 */
export function runChoicesOf(chosen: string, runs: readonly string[]): RunChoice[] {
    const places = runs.map(runPlaceOf);
    const folders = [...new Set(places.map(place => place.folder))];

    return folders.map(folder => {
        const ofFolder = places.filter(place => place.folder === folder);
        const single = ofFolder.length === 1 && ofFolder[0].run !== '' ? { run: ofFolder[0].run } : {};

        return { folder, label: labelOf(chosen, folder), runs: ofFolder.length, ...single };
    });
}

/**
 * @param choices The choices of a folder.
 * @returns Whether "Open Run" asks which of them to open: only if there is more than one.
 */
export function asksForRuns(choices: readonly RunChoice[]): boolean {
    return choices.length > 1;
}

/**
 * @returns The folder relative to the chosen one with its names decoded, or the decoded name of the chosen
 *   folder if it is the folder itself.
 */
function labelOf(chosen: string, folder: string): string {
    const top = chosen.replace(/\/+$/, '');
    const relative = folder.startsWith(`${top}/`) ? folder.slice(top.length + 1) : undefined;
    const names = relative === undefined || relative === '' ? [top.split('/').at(-1) ?? top] : relative.split('/');

    return names.map(decoded).join('/');
}

/**
 * @returns The name decoded, or as it is if it is not encoded properly, e.g. from another adapter.
 */
function decoded(name: string): string {
    try {
        return decodeURIComponent(name);
    } catch {
        // a `%` without two hex digits is shown as it is
        return name;
    }
}
