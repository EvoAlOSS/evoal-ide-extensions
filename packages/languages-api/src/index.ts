/**
 * The API that EvoAl Languages returns from `activate`, for EvoAl Workbench and later extensions. It has
 *   only types and constants, so that every extension that bundles it agrees with Languages.
 */
import type { Uri } from 'vscode';

/** The ids of the extensions in the Marketplace. */
export const EXTENSION_IDS = {
    languages: 'evoal.evoal-languages',
    workbench: 'evoal.evoal-workbench'
} as const;

/** The ids of EvoAl's languages, as `contributes.languages` of Languages declares them. */
export const LANGUAGE_IDS: readonly string[] = [
    'evoal-definition-language',
    'evoal-data-description-language',
    'evoal-optimisation-language',
    'evoal-generator-language',
    'evoal-machine-learning-language'
];

/**
 * The version of the API. An addition raises `minor`, a removal or a change raises `major` and sets
 *   `minor` to 0. A user of the API needs the same `major` and at least the `minor` that it was built
 *   with.
 */
export interface ApiVersion {
    readonly major: number;
    readonly minor: number;
}

/** The version of the API in this package. */
export const LANGUAGES_API_VERSION: ApiVersion = { major: 1, minor: 1 };

/**
 * The installation of EvoAl that runs a file. A user of the API answers a `kind` that it does not know
 *   with a message, so that a new kind of installation is an addition.
 */
export type RunInstallation = LocalRunInstallation;

/**
 * An installation in a folder on the disk.
 */
export interface LocalRunInstallation {
    readonly kind: 'local';
    /** The folder of the installation, `evoal.home` with a leading `~` resolved. */
    readonly home: string;
}

/**
 * The installation and the search path of a run of a file, as the editor resolves them.
 */
export interface RunSettings {
    /** The installation that runs the file. */
    readonly installation: RunInstallation;
    /** The folders in which EvoAl searches imported files, in their order, before the jars of the installation. */
    readonly searchPath: readonly string[];
    /** The folder in which EvoAl starts, which it searches first. */
    readonly startFolder: string;
}

/** Why a file has no run settings, as a message for the user. */
export interface RunSettingsProblem {
    readonly problem: string;
}

/**
 * The API of EvoAl Languages, version {@link LANGUAGES_API_VERSION}.
 */
export interface EvoalLanguagesApi {
    readonly version: ApiVersion;

    /**
     * @param file A file on the disk.
     * @returns The run settings of the file with the settings that it has now, or why it has none.
     */
    runSettingsOf(file: Uri): RunSettings | RunSettingsProblem;

    /**
     * Checks an installation before a run, so that the run and the check use the same one. Since 1.1.
     *
     * @param installation The installation of the run settings of the file that runs.
     * @returns What keeps a run with the installation from starting, as a message for the user, or
     *   `undefined` if a run can start.
     */
    installationProblemOf(installation: RunInstallation): Promise<string | undefined>;
}
