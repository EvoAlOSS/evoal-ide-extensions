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
export const LANGUAGES_API_VERSION: ApiVersion = { major: 1, minor: 2 };

/**
 * The installation of EvoAl that runs a file. A user of the API answers a `kind` that it does not know
 *   with a message, so that a new kind of installation is an addition.
 */
export type RunInstallation = LocalRunInstallation | DockerRunInstallation;

/**
 * An installation in a folder on the disk.
 */
export interface LocalRunInstallation {
    readonly kind: 'local';
    /** The folder of the installation, `evoal.home` with a leading `~` resolved. */
    readonly home: string;
}

/**
 * The Docker image as the installation, whose runs work in containers. Since 1.2.
 */
export interface DockerRunInstallation {
    readonly kind: 'docker';
    /** The image without tag, `evoal.docker.image`. */
    readonly image: string;
    /** The tag of the image, `evoal.docker.tag`. */
    readonly tag: string;
}

/**
 * A program that runs in the installation, e.g. the run script of EvoAl Workbench. Since 1.2.
 */
export interface RunRequest {
    /** The program, e.g. `bash`. */
    readonly program: string;
    readonly arguments: readonly string[];
    /** The folder in which the program starts. */
    readonly folder: string;
    /**
     * The variables that the run adds to the environment of the installation, `undefined` for one that it
     *   must not have.
     */
    readonly environment: Readonly<Record<string, string | undefined>>;
    /** The folders that the run reads or writes besides its start folder, e.g. those of the search path. */
    readonly folders: readonly string[];
    /** The port on which the Java debugger of the run listens, if the run waits for one. */
    readonly debugPort?: number;
}

/**
 * How a run starts, which the caller spawns without a shell. Since 1.2.
 */
export interface RunLaunch {
    readonly command: string;
    readonly args: readonly string[];
    readonly environment: Readonly<Record<string, string | undefined>>;
    /** The folder in which the process starts. */
    readonly folder: string;
    /** The installation that runs, e.g. its folder or the image with its version and digest, for the output. */
    readonly description: string;
    /**
     * Says where the Java debugger attaches once the run has started, if it differs from the port of the
     *   request, e.g. the port that a container publishes.
     */
    debuggerAddress?(signal: AbortSignal): Promise<string | undefined>;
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

    /**
     * Gives the call of a program in an installation, after the check of {@link installationProblemOf}, so
     *   that the check and the call use the same installation. Since 1.2.
     *
     * @param installation The installation of the run settings of the file that runs.
     * @param run The program, its arguments, its start folder and the folders that it uses.
     * @returns How the run starts, or what keeps it from starting, as a message for the user.
     */
    runLaunchOf(installation: RunInstallation, run: RunRequest): Promise<RunLaunch | RunSettingsProblem>;
}
