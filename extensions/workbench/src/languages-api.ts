import type { ApiVersion, EvoalLanguagesApi } from '@evoal/languages-api';

/**
 * The versions of the two extensions, for the messages.
 */
export interface ExtensionVersions {
    /** The version of EvoAl Languages, or `undefined` if it is not installed. */
    readonly languages: string | undefined;
    readonly workbench: string;
}

/** The kinds of installation that this version of the Workbench runs with. */
const KNOWN_INSTALLATION_KINDS: readonly string[] = ['local', 'docker'];

/** Why the Workbench cannot use the API of EvoAl Languages. */
export interface ApiProblem {
    readonly problem: string;
}

/**
 * Checks what EvoAl Languages returned from `activate` against the version of the API that the
 *   Workbench was built with: it needs the same `major` and at least the same `minor`. A Languages
 *   from before the split returns nothing, which counts as too old.
 *
 * @param value What `activate` of EvoAl Languages returned.
 * @param needed The version of the API that the Workbench was built with.
 * @returns The API, or the problem as a message that names both extensions and what to update.
 */
export function languagesApiOf(value: unknown,
                               needed: ApiVersion,
                               versions: ExtensionVersions): EvoalLanguagesApi | ApiProblem {
    if(versions.languages === undefined) {
        return { problem: 'EvoAl Workbench needs the extension EvoAl Languages. Install it, then reload the window.' };
    }

    const provided = versionOf(value);
    const fits = provided !== undefined && provided.major === needed.major && provided.minor >= needed.minor;
    if(fits) {
        return value as EvoalLanguagesApi;
    }

    const isLanguagesOlder = provided === undefined
                             || provided.major < needed.major
                             || (provided.major === needed.major && provided.minor < needed.minor);
    const older = isLanguagesOlder ? 'EvoAl Languages' : 'EvoAl Workbench';
    const problem = `EvoAl Workbench ${versions.workbench} does not work with EvoAl Languages ${versions.languages},`
                    + ` so its commands do not run. Update ${older}, then reload the window.`;

    return { problem };
}

/**
 * @returns The version of the API, or `undefined` if the value is no API with a version.
 */
function versionOf(value: unknown): ApiVersion | undefined {
    if(typeof value !== 'object' || value === null || !('version' in value)) {
        return undefined;
    }

    const { version } = value;
    const isVersion = typeof version === 'object'
                      && version !== null
                      && 'major' in version
                      && 'minor' in version
                      && typeof version.major === 'number'
                      && typeof version.minor === 'number';

    return isVersion ? { major: version.major as number, minor: version.minor as number } : undefined;
}

/**
 * A newer EvoAl Languages may name a kind of installation that this Workbench does not know, e.g. the
 *   Docker image.
 *
 * @param installation The installation of a run, as EvoAl Languages gives it.
 * @returns Why the Workbench cannot run with the installation, or `undefined` if it knows its kind.
 */
export function installationKindProblemOf(installation: { readonly kind: string }): string | undefined {
    if(KNOWN_INSTALLATION_KINDS.includes(installation.kind)) {
        return undefined;
    }

    return `EvoAl Languages names an installation of the kind '${installation.kind}', with which this version of`
           + ' EvoAl Workbench cannot run. Update EvoAl Workbench.';
}
