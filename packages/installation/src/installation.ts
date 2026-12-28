/**
 * The port of the installations of EvoAl, with which the extensions edit and run. A local installation
 *   is a folder on the disk, a Docker installation an image whose language server and runs work in
 *   containers.
 */

/**
 * How the language server of an installation starts, without the types of VS Code, which the
 *   extension maps to the options of its language client.
 */
export type ServerLaunch = NodeModuleLaunch | ExecutableLaunch;

/**
 * A server that is a Node module, started with a given Node.js and connected through Node's ipc
 *   channel.
 */
export interface NodeModuleLaunch {
    readonly kind: 'node-module';
    /** The Node.js that runs the module. */
    readonly runtime: string;
    /** The module of the server. */
    readonly module: string;
}

/**
 * A server that a program starts, connected through its standard input and output, e.g. in a
 *   container.
 */
export interface ExecutableLaunch {
    readonly kind: 'executable';
    readonly command: string;
    readonly args: readonly string[];
    /**
     * Whether the server runs where the process ids of this system do not exist, e.g. in a container.
     *   The client then sends no process id, since the server ends when it cannot find that process.
     */
    readonly otherProcessIds: boolean;
}

/** Why an installation cannot do something, as a message for the user. */
export interface InstallationProblem {
    readonly problem: string;
    /** Whether trying again may succeed without a change of the settings, e.g. after Docker was started. */
    readonly canRetry?: boolean;
}

/** Why an installation has no language server that can start, as a message for the user. */
export type NoServer = InstallationProblem;

/**
 * A run of the launcher `bin/evoal` of an installation, e.g. `evoal run <file> [options]`.
 */
export interface LauncherRequest {
    /** The command of the launcher. */
    readonly command: 'run';
    /** The arguments and the options of the command, which come before `--`. */
    readonly arguments: readonly string[];
    /** The `-B` arguments, which go after `--` to the application unchanged. */
    readonly applicationArguments: readonly string[];
    /** The folder in which the run starts, on the disk of this system. */
    readonly folder: string;
    /**
     * The variables that the run adds to the environment of the installation, `undefined` for one that
     *   it must not have, e.g. one that this process has.
     */
    readonly environment: Readonly<Record<string, string | undefined>>;
    /**
     * The folders that the run reads or writes besides its start folder, e.g. the folders of the
     *   search path and of the output, so that an installation in a container can see them.
     */
    readonly folders: readonly RunFolder[];
    /**
     * The port on which the Java debugger of the run listens, if the run waits for one. The installation
     *   adds `--jdwp` with the address that the port needs where the run works.
     */
    readonly debugPort?: number;
}

/**
 * A folder that a run reads or writes, on the disk of this system.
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
 * How a run starts on this system, which the extension spawns without a shell.
 */
export interface RunLaunch {
    readonly command: string;
    readonly args: readonly string[];
    /** The environment of the process. */
    readonly environment: Readonly<Record<string, string | undefined>>;
    /** The folder in which the process starts. */
    readonly folder: string;
    /** The installation that runs, e.g. its folder or the image with its version, for the output. */
    readonly description: string;
    /**
     * Says where the Java debugger attaches, once the run has started, if it differs from the port of
     *   the request, e.g. the port that a container publishes. `undefined` if there is nothing to say.
     */
    debuggerAddress?(signal: AbortSignal): Promise<string | undefined>;

    /**
     * Stops the run where the signal to the process does not reach it, e.g. a container. The caller also
     *   ends its process. It never fails, and it works after the installation was disposed.
     */
    stop?(): Promise<void>;
}

/**
 * An installation of EvoAl.
 */
export interface EvoalInstallation {
    /** The installation for messages and the log, e.g. its folder. */
    readonly description: string;

    /**
     * @returns What keeps a run with the installation from starting, as a message for the user, or
     *   `undefined` if a run can start.
     */
    problemForRuns(): Promise<string | undefined>;

    /**
     * @returns How the language server of the installation starts, or why it has none that can.
     */
    languageServer(): Promise<ServerLaunch | NoServer>;

    /**
     * @returns How the run starts in the installation, or what keeps it from starting, which
     *   {@link problemForRuns} also says.
     */
    runLaunch(run: LauncherRequest): Promise<RunLaunch | InstallationProblem>;

    /**
     * @returns What `bin/evoal run --describe` of the installation prints: its commands, applications and
     *   options as JSON with the version of its contract, or why it cannot say it.
     */
    launcherDescription(): Promise<string | InstallationProblem>;

    /**
     * @returns What changes when the launcher of the installation may describe itself differently, e.g. its
     *   folder with the times of the last change of the launcher and the modules, after
     *   {@link problemForRuns} found no problem. A cache of the description is kept by it.
     */
    launcherIdentity(): Promise<string>;

    /**
     * Reads an entry of a jar of the installation, e.g. a DL file that the language server names as
     *   the target of a definition.
     *
     * @param jar The path of the jar, as the language server names it.
     * @param entry The path of the entry in the jar, e.g. `de/evoal/core/math.dl`.
     * @returns The content of the entry.
     * @throws Error If the jar or the entry cannot be read, with a message that names both.
     */
    readJarEntry(jar: string, entry: string): Promise<Uint8Array>;

    /**
     * Releases what the installation holds, e.g. a container. It never fails.
     */
    dispose(): Promise<void>;
}

/**
 * Reads an entry of a jar on the disk of this system.
 *
 * @returns The content of the entry, or `undefined` if the jar has no such entry.
 * @throws Error If the jar cannot be read.
 */
export type JarReader = (jar: string, entry: string) => Promise<Uint8Array | undefined>;
