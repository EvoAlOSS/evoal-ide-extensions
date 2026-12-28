import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { join } from 'node:path';

import type {
    EvoalInstallation,
    InstallationProblem,
    JarReader,
    NoServer,
    RunLaunch,
    RunRequest,
    ServerLaunch
} from './installation.js';

/** What a message says to do about a folder that is no installation. */
const WHAT_TO_DO = 'Set evoal.home to the folder of the EvoAl installation.';

/** Where an installation without a language server or Node.js gets them. */
const WHERE_TO_GET_IT = 'EvoAl 2027.4.0 and later have it, and a local build of evoal-core gets it with'
                        + ' ci/create-release.sh --with-node.';

/** The module of the language server in an installation. */
const SERVER_MODULE = 'language-server/main.cjs';

/** How long the check of Node.js may take, in milliseconds. */
const NODE_CHECK_TIMEOUT = 10_000;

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
     */
    constructor(readonly home: string,
                private readonly nodeRuns: NodeCheck = runsNodeVersion,
                private readonly readJar?: JarReader) {
    }

    get description(): string {
        return this.home;
    }

    async problemForRuns(): Promise<string | undefined> {
        const folderProblem = await this.folderProblem();
        if(folderProblem !== undefined) {
            return folderProblem;
        }

        const paths = join(this.home, 'bin', 'paths.env');
        if(!await isReadableFile(paths)) {
            return `The folder ${this.home} of evoal.home has no readable bin/paths.env, so it is no EvoAl`
                   + ` installation. ${WHAT_TO_DO}`;
        }

        return undefined;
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
     * @returns The program in its start folder, with the environment of this process, `EVOAL_HOME` and
     *   the variables of the run. A local run needs no other folders, and its debugger listens on the
     *   port of the request.
     */
    async runLaunch(run: RunRequest): Promise<RunLaunch | InstallationProblem> {
        const problem = await this.problemForRuns();
        if(problem !== undefined) {
            return { problem };
        }

        const environment = { ...process.env, EVOAL_HOME: this.home, ...run.environment };

        return {
            command: run.program,
            args: [...run.arguments],
            environment,
            folder: run.folder,
            description: this.home
        };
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
 * @returns Whether the path is a file, or a link to one, that this process may read.
 */
async function isReadableFile(path: string): Promise<boolean> {
    return isFileWith(path, constants.R_OK);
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
