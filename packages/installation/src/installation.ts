/**
 * The port of the installations of EvoAl, with which the extensions edit and run. A local installation
 *   is a folder on the disk. W4b adds the Docker image, whose language server runs in the container.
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
}

/** Why an installation has no language server that can start, as a message for the user. */
export interface NoServer {
    readonly problem: string;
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
     * Releases what the installation holds, e.g. a container. It never fails.
     */
    dispose(): Promise<void>;
}
