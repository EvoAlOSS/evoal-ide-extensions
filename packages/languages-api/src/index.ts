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
export const LANGUAGES_API_VERSION: ApiVersion = { major: 1, minor: 0 };

/**
 * The installation and the search path of a run of a file, as the editor resolves them.
 */
export interface RunSettings {
    /** The folder of the EvoAl installation, `evoal.home` with a leading `~` resolved. */
    readonly home: string;
    /** The folders in which EvoAl searches imported files, in their order, before the jars of `home`. */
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
}
