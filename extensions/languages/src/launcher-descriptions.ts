import type { EvoalInstallation } from '@evoal/installation';
import type { LauncherDescription, RunSettingsProblem } from '@evoal/languages-api';

/** The version of a contract, `major.minor`. */
const CONTRACT = /^\d+\.\d+$/;

/**
 * @param text What `evoal run --describe` printed.
 * @returns The description, or `undefined` if the text is not the JSON of a description: a version of the
 *   contract, commands and options with names.
 */
export function launcherDescriptionOf(text: string): LauncherDescription | undefined {
    let value: unknown;
    try {
        value = JSON.parse(text);
    } catch {
        // expected: e.g. a launcher that prints a warning before the JSON
        return undefined;
    }

    if(typeof value !== 'object' || value === null) {
        return undefined;
    }

    const { contract, commands, options } = value as Record<string, unknown>;
    const isDescription = typeof contract === 'string' && CONTRACT.test(contract)
                          && hasNamedEntries(commands) && hasNamedEntries(options);

    return isDescription ? value as LauncherDescription : undefined;
}

/**
 * @returns Whether the value is an array of objects with a name.
 */
function hasNamedEntries(value: unknown): boolean {
    return Array.isArray(value)
           && value.every(entry => typeof entry === 'object' && entry !== null
                                   && typeof (entry as Record<string, unknown>).name === 'string');
}

/**
 * The descriptions of the launchers of the installations, kept by the identity of the launcher (its folder
 *   with the times of the last change of the launcher and the modules, or its image with its id), so that
 *   the launcher is asked once, and again after the installation was rebuilt. A failure is not kept, so
 *   that a run after e.g. a start of Docker asks again.
 */
export class LauncherDescriptions {
    private readonly known = new Map<string, LauncherDescription>();

    /**
     * @returns The description of the launcher of the installation, or why it has none, after the check of
     *   the installation for runs.
     */
    async of(installation: EvoalInstallation): Promise<LauncherDescription | RunSettingsProblem> {
        const problem = await installation.problemForRuns();
        if(problem !== undefined) {
            return { problem };
        }

        // known only after the check, e.g. the id of an image
        const key = await installation.launcherIdentity();
        const known = this.known.get(key);
        if(known !== undefined) {
            return known;
        }

        const text = await installation.launcherDescription();
        if(typeof text !== 'string') {
            return { problem: text.problem };
        }

        const description = launcherDescriptionOf(text);
        if(description === undefined) {
            return { problem: `The launcher of the installation ${installation.description} does not describe its`
                              + ' options as EvoAl Workbench expects. Use EvoAl 2027.4.0 or later.' };
        }

        this.known.set(key, description);
        return description;
    }
}
