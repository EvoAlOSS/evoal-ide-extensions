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
export const LANGUAGES_API_VERSION: ApiVersion = { major: 2, minor: 0 };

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
 * The Docker image as the installation, whose runs work in containers.
 */
export interface DockerRunInstallation {
    readonly kind: 'docker';
    /** The image without tag, `evoal.docker.image`. */
    readonly image: string;
    /** The tag of the image, `evoal.docker.tag`. */
    readonly tag: string;
}

/**
 * A run of the launcher `bin/evoal` of the installation, e.g. `evoal run <file> [options]`. The installation
 *   adds the path of its launcher and the address of the debugger. Since 2.0.
 */
export interface LauncherRequest {
    /** The command of the launcher. */
    readonly command: 'run';
    /** The arguments and the options of the command, which come before `--`. */
    readonly arguments: readonly string[];
    /** The `-B` arguments, which go after `--` to the application unchanged. */
    readonly applicationArguments: readonly string[];
    /** The folder in which the run starts. */
    readonly folder: string;
    /**
     * The variables that the run adds to the environment of the installation, `undefined` for one that it
     *   must not have.
     */
    readonly environment: Readonly<Record<string, string | undefined>>;
    /** The folders that the run reads or writes besides its start folder, e.g. those of the search path. */
    readonly folders: readonly RunFolder[];
    /** The port on which the Java debugger of the run listens, if the run waits for one. */
    readonly debugPort?: number;
}

/**
 * A folder that a run reads or writes. Since 2.0.
 */
export interface RunFolder {
    readonly path: string;
    /**
     * What names the folder, for a message that says what to change, e.g. `the property targetPoints of the
     *   task`. Without it, the folder comes from the workspace or the search path.
     */
    readonly source?: string;
}

/**
 * How a run starts, which the caller spawns without a shell.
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

    /**
     * Stops the run where the signal to the process does not reach it, e.g. a container. The caller also
     *   ends its process. It never fails. Since 2.0.
     */
    stop?(): Promise<void>;
}

/**
 * What `evoal run --describe` of an installation says: the version of its contract with the tools that
 *   start EvoAl, and its commands and options. Since 2.0.
 */
export interface LauncherDescription {
    /** The version of the contract, `major.minor`. */
    readonly contract: string;
    readonly commands: readonly LauncherCommandDescription[];
    readonly options: readonly LauncherOptionDescription[];
}

/** A command of the launcher, e.g. `run`. */
export interface LauncherCommandDescription {
    readonly name: string;
    readonly usage: string;
    /** The names of the arguments, e.g. `<file>`. */
    readonly arguments: readonly string[];
    readonly applications: readonly LauncherApplicationDescription[];
}

/** An application of EvoAl that a command starts, e.g. the search for an `.ol` file. */
export interface LauncherApplicationDescription {
    readonly name: string;
    /** The extension of the files that select it, e.g. `.ol`, or `null`. */
    readonly extension: string | null;
    /** The option that selects it among those of the same extension, e.g. `--runs`, or `null`. */
    readonly selectingOption: string | null;
    /** The options that it needs, e.g. `--output`. */
    readonly requiredOptions: readonly string[];
}

/** An option of the launcher, e.g. `--seed`. */
export interface LauncherOptionDescription {
    /** The name with its dashes, e.g. `--seed`. */
    readonly name: string;
    /** The value in the help, e.g. `<n>`. */
    readonly value: string;
    readonly valueRequired: boolean;
    readonly repeatable: boolean;
    /** The names of the applications that take the option. */
    readonly applications: readonly string[];
    readonly help: string;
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
     * Gives the call of the launcher of an installation, after it checked the installation for runs.
     *   Changed in 2.0.
     *
     * @param installation The installation of the run settings of the file that runs.
     * @param run The command of the launcher, its arguments, its start folder and the folders that it uses.
     * @returns How the run starts, or what keeps it from starting, as a message for the user.
     */
    runLaunchOf(installation: RunInstallation, run: LauncherRequest): Promise<RunLaunch | RunSettingsProblem>;

    /**
     * Says what the launcher of an installation knows, after it checked the installation for runs. The answer
     *   is kept until the installation changes: a folder with the times of the last change of its launcher
     *   `bin/evoal` and of its folder `modules`, an image with its id. A failure is not kept. Since 2.0.
     *
     * @param installation The installation of the run settings of the file that runs.
     * @returns What `evoal run --describe` of the installation says, or why it cannot be asked.
     */
    launcherOf(installation: RunInstallation): Promise<LauncherDescription | RunSettingsProblem>;
}
