import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { join } from 'node:path';

import { firstLineOf, runCommand, textOf, type CommandRunner } from './command-runner.js';
import type {
    EvoalInstallation,
    InstallationProblem,
    JarReader,
    LauncherRequest,
    NoServer,
    RunLaunch,
    ServerLaunch
} from './installation.js';

/** What a message says to do about a folder that is no installation. */
const WHAT_TO_DO = 'Set evoal.home to the folder of the EvoAl installation.';

/** Where an installation without a language server or Node.js gets them. */
const WHERE_TO_GET_IT = 'EvoAl 2027.4.0 and later have it, and a local build of evoal-core gets it with'
                        + ' ci/create-release.sh --with-node.';

/** The module of the language server in an installation. */
const SERVER_MODULE = 'language-server/main.cjs';

/** The launcher of an installation, relative to its folder. */
const LAUNCHER = 'bin/evoal';

/** How long the check of Node.js may take, in milliseconds. */
const NODE_CHECK_TIMEOUT = 10_000;

/** How long the launcher may take to describe its options, in milliseconds. */
const DESCRIBE_TIMEOUT = 60_000;

/**
 * Checks whether a Node.js runs on this system.
 *
 * @param node The executable of Node.js.
 * @returns Whether `node --version` works.
 */
export type NodeCheck = (node: string) => Promise<boolean>;

/**
 * Runs `node --version`, as `bin/evoal-lang.sh` and the runs of EvoAl check the Node.js of an
 *   installation.
 */
export const runsNodeVersion: NodeCheck = node => new Promise(resolve => {
    execFile(node, ['--version'], { timeout: NODE_CHECK_TIMEOUT }, error => resolve(error === null));
});

/**
 * An installation in a folder on the disk, `evoal.home`.
 */
export class LocalInstallation implements EvoalInstallation {
    /**
     * @param home The folder of the installation, with `~` resolved.
     * @param nodeRuns The check whether the Node.js of the installation runs on this system.
     * @param readJar Reads the jars of the installation, which only the extension that shows them needs.
     * @param runner Runs the launcher when it describes its options.
     */
    constructor(readonly home: string,
                private readonly nodeRuns: NodeCheck = runsNodeVersion,
                private readonly readJar?: JarReader,
                private readonly runner: CommandRunner = runCommand) {
    }

    get description(): string {
        return this.home;
    }

    async problemForRuns(): Promise<string | undefined> {
        const folderProblem = await this.folderProblem();
        if(folderProblem !== undefined) {
            return folderProblem;
        }

        if(await isExecutableFile(this.launcher)) {
            return undefined;
        }

        if(await isFile(this.launcher)) {
            return `The launcher ${this.launcher} of the installation in evoal.home is not executable. Make it`
                   + ` executable, e.g. with chmod +x '${this.launcher}', then run again.`;
        }

        // bin/paths.env is in every release, also in those before the launcher
        const paths = join(this.home, 'bin', 'paths.env');
        if(await isReadableFile(paths)) {
            return `The installation ${this.home} of evoal.home has no launcher ${LAUNCHER}, which runs need. EvoAl`
                   + ' 2027.4.0 and later have it. Set evoal.home to the folder of a newer installation.';
        }

        return `The folder ${this.home} of evoal.home has no launcher ${LAUNCHER}, so it is no EvoAl installation.`
               + ` ${WHAT_TO_DO}`;
    }

    async languageServer(): Promise<ServerLaunch | NoServer> {
        const folderProblem = await this.folderProblem();
        if(folderProblem !== undefined) {
            return { problem: folderProblem };
        }

        const module = join(this.home, SERVER_MODULE);
        if(!await isReadableFile(module)) {
            return { problem: `The folder ${this.home} of evoal.home has no language server (${SERVER_MODULE}).`
                              + ` ${WHERE_TO_GET_IT}` };
        }

        // the Node.js of Windows if there is one, as bin/evoal-lang.sh and the runs of EvoAl choose it
        const node = join(this.home, 'node', 'bin', 'node');
        const windowsNode = `${node}.exe`;
        const runtime = await isFile(windowsNode) ? windowsNode : node;
        if(!await isFile(runtime)) {
            return { problem: `The folder ${this.home} of evoal.home has no Node.js (node/bin/). ${WHERE_TO_GET_IT}` };
        }

        if(!await this.nodeRuns(runtime)) {
            return { problem: `The Node.js of the installation (${runtime}) does not run on this system. Use the`
                              + ' package of your platform (linux-x86_64, linux-arm64, macosx-arm64, macosx-x86_64'
                              + ' or windows-x86_64). On Linux, Node.js needs the library libatomic1 (e.g. apt-get'
                              + ' install libatomic1).' };
        }

        return { kind: 'node-module', runtime, module };
    }

    /**
     * @returns The launcher in the start folder of the run, with the environment of this process,
     *   `EVOAL_HOME` and the variables of the run. A local run needs no other folders, and its debugger
     *   listens on the port of the request, which only this machine can reach.
     */
    async runLaunch(run: LauncherRequest): Promise<RunLaunch | InstallationProblem> {
        const problem = await this.problemForRuns();
        if(problem !== undefined) {
            return { problem };
        }

        const jdwp = run.debugPort === undefined ? [] : [`--jdwp=${run.debugPort}`];
        const applicationArguments = run.applicationArguments.length === 0 ? [] : ['--', ...run.applicationArguments];

        return {
            command: this.launcher,
            args: [run.command, ...run.arguments, ...jdwp, ...applicationArguments],
            environment: { ...this.environment, ...run.environment },
            folder: run.folder,
            description: this.home
        };
    }

    async launcherDescription(): Promise<string | InstallationProblem> {
        const problem = await this.problemForRuns();
        if(problem !== undefined) {
            return { problem };
        }

        const args = ['run', '--describe'];
        const result = await this.runner(this.launcher, args, undefined, this.environment, DESCRIBE_TIMEOUT);
        if(result.timedOut === true) {
            return {
                problem: `The launcher ${this.launcher} did not describe its options within ${DESCRIBE_TIMEOUT / 1000}`
                         + ' seconds. Check that it runs in a terminal, e.g. with bin/evoal run --describe.',
                canRetry: true
            };
        }

        if(result.code !== 0) {
            const reason = firstLineOf(result);
            return { problem: `The launcher ${this.launcher} cannot describe its options: ${reason}`, canRetry: true };
        }

        return textOf(result);
    }

    /**
     * The folder with the times of the last change of the launcher and of the folder `modules`, so that a
     *   rebuilt installation is described again.
     */
    async launcherIdentity(): Promise<string> {
        const times = await Promise.all([this.launcher, join(this.home, 'modules')].map(changeTimeOf));
        return [this.home, ...times].join(' ');
    }

    /** The launcher `bin/evoal` of the installation. */
    private get launcher(): string {
        return join(this.home, LAUNCHER);
    }

    /** The environment of this process with the installation as `EVOAL_HOME`, which the launcher prefers. */
    private get environment(): Readonly<Record<string, string | undefined>> {
        return { ...process.env, EVOAL_HOME: this.home };
    }

    async readJarEntry(jar: string, entry: string): Promise<Uint8Array> {
        if(this.readJar === undefined) {
            throw new Error(`The entry ${entry} of the jar ${jar} cannot be read here.`);
        }

        const content = await this.readJar(jar, entry);
        if(content === undefined) {
            throw new Error(`The jar ${jar} has no entry ${entry}.`);
        }

        return content;
    }

    async dispose(): Promise<void> {
        // a folder holds nothing
    }

    /**
     * @returns What is wrong with the folder, or `undefined` if it is a folder.
     */
    private async folderProblem(): Promise<string | undefined> {
        try {
            const folder = await stat(this.home);
            return folder.isDirectory() ? undefined : this.missingFolder();
        } catch(error) {
            // expected: the folder does not exist, or a folder above it does not allow this process to look into it
            if(codeOf(error) === 'ENOENT') {
                return this.missingFolder();
            }

            return `The folder ${this.home} of evoal.home cannot be read. ${WHAT_TO_DO}`;
        }
    }

    private missingFolder(): string {
        return `The folder ${this.home} of evoal.home does not exist. ${WHAT_TO_DO}`;
    }
}

/**
 * @returns The code of a system error, e.g. `ENOENT`, or `undefined` for another value.
 */
function codeOf(error: unknown): unknown {
    return error instanceof Error && 'code' in error ? error.code : undefined;
}

/**
 * @returns The time of the last change of the file or folder in milliseconds, or `-` if it cannot be read.
 */
async function changeTimeOf(path: string): Promise<string> {
    try {
        const file = await stat(path);
        return String(file.mtimeMs);
    } catch {
        // expected: e.g. an installation without the folder modules
        return '-';
    }
}

/**
 * @returns Whether the path is a file, or a link to one, that this process may read.
 */
async function isReadableFile(path: string): Promise<boolean> {
    return isFileWith(path, constants.R_OK);
}

/**
 * @returns Whether the path is a file, or a link to one, that this process may run.
 */
async function isExecutableFile(path: string): Promise<boolean> {
    return isFileWith(path, constants.X_OK);
}

/**
 * @returns Whether the path is a file, or a link to one.
 */
async function isFile(path: string): Promise<boolean> {
    return isFileWith(path, constants.F_OK);
}

async function isFileWith(path: string, mode: number): Promise<boolean> {
    try {
        const file = await stat(path);
        await access(path, mode);
        return file.isFile();
    } catch {
        // expected: the file does not exist, or it or a folder above it does not allow this process to use it
        return false;
    }
}
