import { randomBytes } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { hostname, userInfo } from 'node:os';
import { posix } from 'node:path';

import { firstLineOf, runCommand, textOf, type CommandResult, type CommandRunner } from './command-runner.js';
import { mountsOf, type ImageFolder } from './docker-mounts.js';
import type {
    EvoalInstallation,
    ExecutableLaunch,
    InstallationProblem,
    RunLaunch,
    LauncherRequest,
    ServerLaunch
} from './installation.js';
import { isReleaseTag, releaseOf, remoteDigestOf, type Fetch } from './registry.js';

/** The first release of EvoAl with which the extensions work, the first with a language server. */
const FIRST_RELEASE = [2027, 4, 0];

/** The label of the container with the host on which the extension that started it runs. */
const HOST_LABEL = 'evoal.ide.host';

/** The label of the container with the user who started it. */
const USER_LABEL = 'evoal.ide.user';

/** The label of the container with the process id of the extension host that started it. */
const PID_LABEL = 'evoal.ide.pid';

/** The module of the language server in an installation. */
const SERVER_MODULE = 'language-server/main.cjs';

/** The launcher of an installation, relative to its folder. */
const LAUNCHER = 'bin/evoal';

/** How long a stopped run in a container may take to end before Docker kills it, in seconds. */
const STOP_SECONDS = 10;

/** How long the launcher may take to describe its options, in milliseconds. */
const DESCRIBE_TIMEOUT = 60_000;

/** The exit code of `unzip` if the jar has no such entry. */
const UNZIP_NO_ENTRY = 11;

/** How often and how long a run is asked for the port that its container publishes for the debugger. */
const PORT_ATTEMPTS = 50;
const PORT_INTERVAL = 200;

/**
 * The settings of a Docker installation.
 */
export interface DockerSettings {
    /** The image without tag, `evoal.docker.image`. */
    readonly image: string;
    /** The tag, `evoal.docker.tag`. */
    readonly tag: string;
    /** The Docker command, `evoal.docker.command`. */
    readonly command: string;
}

/**
 * The system on which the extension runs, which the tests replace.
 */
export interface DockerHost {
    readonly runner: CommandRunner;
    readonly platform: NodeJS.Platform;
    /** The architecture of the host as Docker names it, e.g. `arm64` or `amd64`. */
    readonly architecture: string;
    /** The name of the host, for the labels of the containers. */
    readonly name: string;
    /** The user, for the labels of the containers. */
    readonly user: string;
    /** The uid and gid with which a container runs, `undefined` on a system without them. */
    readonly ids: { readonly uid: number, readonly gid: number } | undefined;
    /** The process id of the extension host. */
    readonly pid: number;
    /** The environment of the extension host, with which the Docker command runs. */
    readonly environment: Readonly<Record<string, string | undefined>>;
    isFolder(path: string): Promise<boolean>;
    /** A new random part of the name of a container. */
    randomName(): string;
    /** Waits, between two questions for the port of a run. */
    sleep(milliseconds: number): Promise<void>;
}

/**
 * What the extension reports while the image is pulled.
 */
export interface PullProgress {
    /** The pull starts, e.g. to show a notification. */
    started(reference: string): void;
    /** A line of the output of the pull. */
    line(text: string): void;
    /** The pull ends, also when it fails. */
    ended(): void;
}

/** A problem of a Docker installation, which always says whether trying again may succeed. */
export interface DockerProblem extends InstallationProblem {
    readonly canRetry: boolean;
}

/**
 * The result of an update: why the pull failed, or the id of the image that the pulled one replaced.
 */
export type UpdateResult = { readonly problem: string } | { readonly replacedId: string | undefined };

/**
 * What the image says about itself.
 */
export interface ImageInfo {
    /** The image with tag, e.g. `ghcr.io/evoaloss/evoal:nightly`. */
    readonly reference: string;
    /** The id of the image, which every container of the installation uses, so that a moved tag changes nothing. */
    readonly id: string;
    /** The installation in the image, its `EVOAL_HOME`. */
    readonly home: string;
    /** The Java of the image, its `JAVA_HOME`, `undefined` if it has none. */
    readonly javaHome: string | undefined;
    /** The version of EvoAl, from the label `org.opencontainers.image.version`, e.g. `2027.4.0` or `nightly`. */
    readonly version: string | undefined;
    /** The commit of EvoAl, from the label `org.opencontainers.image.revision`. */
    readonly revision: string | undefined;
    /** The digest of the image in its registry, `undefined` for an image that was built here. */
    readonly digest: string | undefined;
    /** The architecture of the image, e.g. `amd64`. */
    readonly architecture: string | undefined;
}

/**
 * The container of the language server and of the reading of jars.
 */
interface ServerContainer {
    readonly id: string;
    readonly image: ImageInfo;
    /** Whether the image has the language server. */
    readonly hasServer: boolean;
}

/**
 * The host of this system.
 */
export function systemHost(environment: Readonly<Record<string, string | undefined>> = process.env): DockerHost {
    const user = userInfo();
    const ids = process.platform === 'win32' ? undefined : { uid: user.uid, gid: user.gid };
    const architecture = process.arch === 'x64' ? 'amd64' : process.arch;

    return {
        runner: runCommand,
        platform: process.platform,
        architecture,
        name: hostname(),
        user: user.username,
        ids,
        pid: process.pid,
        environment,
        isFolder: async path => {
            try {
                const folder = await stat(path);
                return folder.isDirectory();
            } catch {
                // expected: the folder does not exist or cannot be seen
                return false;
            }
        },
        randomName: () => randomBytes(4).toString('hex'),
        sleep: milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))
    };
}

/**
 * An installation that is a Docker image, `ghcr.io/evoaloss/evoal` by default. VS Code stays on the
 *   host. The language server runs in a container of the image, which lives as long as the
 *   installation and in which the jars of the image are read, and each run runs in a container of its
 *   own. Each folder is mounted at the same path as on the host, so that no path needs a mapping. Its
 *   first use checks Docker and the image, pulls the image if it is missing and starts the container,
 *   once for every caller. A problem that may pass, e.g. a Docker that does not run yet, is not kept,
 *   so that the next use tries again.
 */
export class DockerInstallation implements EvoalInstallation {
    private imageInfo?: Promise<ImageInfo | DockerProblem>;
    private container?: Promise<ServerContainer | DockerProblem>;
    private describedImage?: ImageInfo;
    /** The id of the container of the window in which the launcher was found, so that it is looked for once. */
    private containerWithLauncher?: string;
    private disposed = false;

    /**
     * @param settings The image, its tag and the Docker command.
     * @param folders The folders that the language server reads, on the host: the workspace folders and
     *   the folders of the search path.
     * @param host The system on which the extension runs.
     * @param progress Receives the progress of a pull of the image.
     */
    constructor(readonly settings: DockerSettings,
                readonly folders: readonly string[],
                private readonly host: DockerHost = systemHost(),
                private readonly progress?: PullProgress) {
    }

    /** The image with its tag, and with its version, commit and platform once it is known. */
    get description(): string {
        const reference = referenceOf(this.settings);
        const image = this.describedImage;
        if(image === undefined) {
            return reference;
        }

        const details = [image.version, image.revision?.substring(0, 7)].filter(detail => detail !== undefined);
        const emulated = image.architecture !== undefined && image.architecture !== this.host.architecture
                         ? [`emulated ${image.architecture}`] : [];
        const all = [...details, ...emulated];

        return all.length === 0 ? reference : `${reference} (${all.join(', ')})`;
    }

    async problemForRuns(): Promise<string | undefined> {
        const container = await this.runContainer();
        return 'problem' in container ? container.problem : undefined;
    }

    /** The image with its version, commit and id, once {@link problemForRuns} has found it. */
    async launcherIdentity(): Promise<string> {
        const id = this.describedImage?.id;
        return id === undefined ? this.description : `${this.description} ${id}`;
    }

    async languageServer(): Promise<ServerLaunch | DockerProblem> {
        const container = await this.serverContainer();
        if('problem' in container) {
            return container;
        }

        if(!container.hasServer) {
            return {
                problem: `The image ${this.description} has no language server (${SERVER_MODULE}). EvoAl 2027.4.0`
                         + ' and later have it. Set evoal.docker.tag to nightly or to a release from 2027.4.0 on.',
                canRetry: false
            };
        }

        const { home } = container.image;
        const node = posix.join(home, 'node', 'bin', 'node');
        const module = posix.join(home, SERVER_MODULE);
        const launch: ExecutableLaunch = {
            kind: 'executable',
            command: this.settings.command,
            // the language client adds --stdio
            args: ['exec', '--interactive', container.id, node, module],
            otherProcessIds: true
        };

        return launch;
    }

    /**
     * @returns The run of the launcher in a container of its own, with its start folder and its folders
     *   mounted, the environment of the image and the variables of the run. A debugger listens on all
     *   interfaces of the container, and its port is published on a random port of the host's loopback.
     */
    async runLaunch(run: LauncherRequest): Promise<RunLaunch | DockerProblem> {
        const container = await this.runContainer();
        if('problem' in container) {
            return container;
        }

        const { image } = container;
        const runFolders = [run.folder, ...run.folders];
        const mounts = await mountsOf(runFolders, imageFoldersOf(image), path => this.host.isFolder(path));
        if(mounts.problems.length > 0) {
            return { problem: mounts.problems[0], canRetry: false };
        }

        const name = `evoal-ide-run-${this.host.randomName()}`;
        const variables = { EVOAL_HOME: image.home, ...run.environment };
        const publish = run.debugPort === undefined ? [] : ['--publish', `127.0.0.1::${run.debugPort}`];
        // only the container listens on all its interfaces, the host publishes the port on its loopback
        const jdwp = run.debugPort === undefined ? [] : [`--jdwp=*:${run.debugPort}`];
        const applicationArguments = run.applicationArguments.length === 0 ? [] : ['--', ...run.applicationArguments];
        const args = [
            'run', '--rm', '--init', '--name', name,
            ...this.labelArgs(),
            ...this.userArgs(),
            ...mounts.args,
            '--workdir', run.folder,
            ...Object.entries(variables).filter(([, value]) => value !== undefined)
                                        .flatMap(([key, value]) => ['--env', `${key}=${value}`]),
            ...publish,
            image.id,
            posix.join(image.home, LAUNCHER),
            run.command,
            ...run.arguments,
            ...jdwp,
            ...applicationArguments
        ];
        const digest = image.digest === undefined ? [] : [image.digest];
        const description = [this.description, ...digest].join(' ');
        const launch: RunLaunch = {
            command: this.settings.command,
            args,
            environment: { ...this.host.environment },
            folder: run.folder,
            description,
            stop: () => this.stopContainer(name)
        };
        if(run.debugPort === undefined) {
            return launch;
        }

        const port = run.debugPort;
        return { ...launch, debuggerAddress: signal => this.publishedAddressOf(name, port, signal) };
    }

    async launcherDescription(): Promise<string | DockerProblem> {
        const container = await this.runContainer();
        if('problem' in container) {
            return container;
        }

        const launcher = posix.join(container.image.home, LAUNCHER);
        const args = ['exec', container.id, launcher, 'run', '--describe'];
        const result = await this.host.runner(this.settings.command, args, undefined, undefined, DESCRIBE_TIMEOUT);
        if(result.timedOut === true) {
            return {
                problem: `The launcher ${launcher} of the image ${this.description} did not describe its options within`
                         + ` ${DESCRIBE_TIMEOUT / 1000} seconds. Check that Docker works, then run again.`,
                canRetry: true
            };
        }

        if(result.code !== 0) {
            return {
                problem: `The launcher ${launcher} of the image ${this.description} cannot describe its options:`
                         + ` ${firstLineOf(result)}`,
                canRetry: true
            };
        }

        return textOf(result);
    }

    async readJarEntry(jar: string, entry: string): Promise<Uint8Array> {
        const container = await this.serverContainer();
        if('problem' in container) {
            throw new Error(container.problem);
        }

        // unzip reads [, * and ? of a name as a pattern, and each of them in brackets as itself
        const pattern = entry.replace(/[[*?]/g, character => `[${character}]`);
        const result = await this.docker(['exec', container.id, 'unzip', '-p', jar, pattern]);
        if(result.code === UNZIP_NO_ENTRY) {
            throw new Error(`The jar ${jar} of the image has no entry ${entry}.`);
        }

        if(result.code !== 0) {
            throw new Error(`The entry ${entry} of the jar ${jar} of the image cannot be read: ${firstLineOf(result)}`);
        }

        return result.stdout;
    }

    async dispose(): Promise<void> {
        this.disposed = true;
        const container = await this.container?.catch(() => undefined);
        if(container !== undefined && !('problem' in container)) {
            await this.docker(['rm', '--force', container.id]);
        }
    }

    /**
     * @returns What the image says about itself, after Docker was checked and the image pulled if it
     *   is missing, or why it is no image of EvoAl with which the extensions work.
     */
    image(): Promise<ImageInfo | DockerProblem> {
        this.imageInfo ??= this.checkedImage().then(result => {
            if(isPassing(result)) {
                this.imageInfo = undefined;
            }

            return result;
        });
        return this.imageInfo;
    }

    /**
     * @returns Whether the registry has a newer image for the tag than the one here, `false` for a
     *   release, which never moves, and for an image that is not here, which this never pulls.
     * @throws Error If the registry cannot be asked.
     */
    async hasNewerImage(fetcher?: Fetch): Promise<boolean> {
        if(isReleaseTag(this.settings.tag)) {
            return false;
        }

        const reference = referenceOf(this.settings);
        const inspected = await this.inspect(reference);
        const image = inspected === undefined ? undefined : imageInfoOf(reference, this.settings.image, inspected);
        if(image?.digest === undefined) {
            return false;
        }

        const remote = await remoteDigestOf(this.settings.image, this.settings.tag, fetcher);
        return remote !== image.digest;
    }

    /**
     * Pulls the image of the tag. The image that it replaced stays until {@link removeImage}, since the
     *   containers of the installations still use it.
     *
     * @returns Why the pull failed, or the id of the image that the pulled one replaced, `undefined` if
     *   the tag names the same image as before.
     */
    async update(): Promise<UpdateResult> {
        const reference = referenceOf(this.settings);
        const before = await this.inspect(reference);
        const pulled = await this.pull(reference);
        if(pulled !== undefined) {
            return { problem: pulled.problem };
        }

        const after = await this.inspect(reference);
        const isReplaced = before !== undefined && after !== undefined && before.Id !== after.Id;

        return { replacedId: isReplaced ? String(before.Id) : undefined };
    }

    /**
     * Removes an image, e.g. the one that an update replaced, if no container uses it any more.
     *
     * @returns Whether it was removed.
     */
    async removeImage(id: string): Promise<boolean> {
        // fails while a container, e.g. a run, still uses the image, which then stays
        const result = await this.docker(['image', 'rm', id]);
        return result.code === 0;
    }

    /**
     * Removes the containers that a window of this user on this host left behind when it ended without
     *   removing them, e.g. after a crash: those whose extension host no longer runs.
     *
     * @param isRunning Whether a process of this host runs.
     */
    static async removeLeftovers(command: string,
                                 host: DockerHost,
                                 isRunning: (pid: number) => boolean): Promise<void> {
        const list = await host.runner(command, [
            'ps', '--all',
            '--filter', `label=${HOST_LABEL}=${host.name}`,
            '--filter', `label=${USER_LABEL}=${host.user}`,
            '--format', `{{.ID}} {{.Label "${PID_LABEL}"}}`
        ]);
        if(list.code !== 0) {
            return;
        }

        const leftovers = textOf(list).split('\n')
                                      .map(line => line.trim().split(/\s+/))
                                      .filter(([id, pid]) => id !== undefined && id !== '' && pid !== undefined)
                                      .filter(([, pid]) => !isRunning(Number(pid)))
                                      .map(([id]) => id);
        if(leftovers.length > 0) {
            await host.runner(command, ['rm', '--force', ...leftovers]);
        }
    }

    /**
     * @returns The container of the server, started once for every caller, or why it cannot start. A
     *   problem that may pass is not kept.
     */
    private serverContainer(): Promise<ServerContainer | DockerProblem> {
        this.container ??= this.startedContainer().then(result => {
            if(isPassing(result)) {
                this.container = undefined;
            }

            return result;
        });
        return this.container;
    }

    private async startedContainer(): Promise<ServerContainer | DockerProblem> {
        if(this.host.platform === 'win32') {
            return {
                problem: 'The EvoAl image cannot be the installation in VS Code on Windows itself, since the folders'
                         + ' of Windows cannot be mounted at their paths. Open the folder in WSL (VS Code Remote -'
                         + ' WSL), or set evoal.installation to folder.',
                canRetry: false
            };
        }

        const image = await this.image();
        if('problem' in image) {
            return image;
        }

        const mounts = await mountsOf(this.folders, imageFoldersOf(image), path => this.host.isFolder(path));
        if(mounts.problems.length > 0) {
            return { problem: mounts.problems[0], canRetry: false };
        }

        const name = `evoal-ide-${this.host.randomName()}`;
        const started = await this.docker([
            'run', '--detach', '--rm', '--init', '--name', name,
            ...this.labelArgs(),
            ...this.userArgs(),
            ...mounts.args,
            image.id,
            'sleep', 'infinity'
        ]);
        if(started.code !== 0) {
            return this.startProblemOf(started, mounts.folders);
        }

        const id = textOf(started);
        if(this.disposed) {
            // disposed while it started
            await this.docker(['rm', '--force', id]);
            return { problem: `The container of ${this.description} was stopped.`, canRetry: true };
        }

        const paths = posix.join(image.home, 'bin', 'paths.env');
        const hasPaths = await this.docker(['exec', id, 'test', '-r', paths]);
        if(hasPaths.code !== 0) {
            await this.docker(['rm', '--force', id]);
            return {
                problem: `The image ${this.description} has no readable ${paths}, so it is no EvoAl image. Set`
                         + ' evoal.docker.image to an image of EvoAl, e.g. ghcr.io/evoaloss/evoal.',
                canRetry: false
            };
        }

        const module = posix.join(image.home, SERVER_MODULE);
        const hasServer = await this.docker(['exec', id, 'test', '-r', module]);

        return { id, image, hasServer: hasServer.code === 0 };
    }

    /**
     * @returns Why the container did not start: Docker cannot mount the folders, or another reason.
     */
    private startProblemOf(started: CommandResult, folders: readonly string[]): DockerProblem {
        const reason = firstLineOf(started);
        if(/mount|file sharing|not shared|bind source/i.test(started.stderr)) {
            return {
                problem: `Docker cannot mount the folders ${folders.join(', ')}: ${reason} Docker Desktop, Colima and`
                         + ' Rancher Desktop share only some folders of the host. Add them to the file sharing of'
                         + ' Docker, then try again.',
                canRetry: true
            };
        }

        return { problem: `The container of ${this.description} did not start: ${reason}`, canRetry: true };
    }

    private async checkedImage(): Promise<ImageInfo | DockerProblem> {
        const dockerProblem = await this.dockerProblem();
        if(dockerProblem !== undefined) {
            return dockerProblem;
        }

        const reference = referenceOf(this.settings);
        let inspected = await this.inspect(reference);
        if(inspected === undefined) {
            const pullProblem = await this.pull(reference);
            if(pullProblem !== undefined) {
                return pullProblem;
            }

            inspected = await this.inspect(reference);
        }

        if(inspected === undefined) {
            return { problem: `The image ${reference} cannot be inspected after its pull.`, canRetry: true };
        }

        const image = imageInfoOf(reference, this.settings.image, inspected);
        if(image === undefined) {
            return {
                problem: `The image ${reference} has no EVOAL_HOME, so it is no EvoAl image. Set evoal.docker.image to`
                         + ' an image of EvoAl, e.g. ghcr.io/evoaloss/evoal.',
                canRetry: false
            };
        }

        this.describedImage = image;
        const release = image.version === undefined ? undefined : releaseOf(image.version);
        if(release !== undefined && isBefore(release, FIRST_RELEASE)) {
            return {
                problem: `The image ${reference} has EvoAl ${image.version}, and the editor and the runs need EvoAl`
                         + ' 2027.4.0 or later. Set evoal.docker.tag to nightly or to a release from 2027.4.0 on.',
                canRetry: false
            };
        }

        return image;
    }

    /**
     * @returns Why Docker cannot be used, or `undefined` if it runs.
     */
    private async dockerProblem(): Promise<DockerProblem | undefined> {
        const { command } = this.settings;
        const version = await this.docker(['version', '--format', '{{.Server.Version}}']);
        if(version.startError === 'ENOENT') {
            return {
                problem: `The Docker command '${command}' of evoal.docker.command cannot be found. Install Docker,`
                         + ' or set evoal.docker.command to its command.',
                canRetry: true
            };
        }

        if(version.startError !== undefined) {
            return {
                problem: `The Docker command '${command}' of evoal.docker.command cannot be started`
                         + ` (${version.startError}).`,
                canRetry: true
            };
        }

        if(version.code !== 0) {
            const reason = firstLineOf(version);
            return { problem: `Docker does not run: ${reason} Start Docker, then try again.`, canRetry: true };
        }

        return undefined;
    }

    /**
     * @returns What `docker image inspect` says about the image, `undefined` if it is not here.
     */
    private async inspect(reference: string): Promise<Record<string, unknown> | undefined> {
        const result = await this.docker(['image', 'inspect', '--format', '{{json .}}', reference]);
        if(result.code !== 0) {
            return undefined;
        }

        try {
            const text = textOf(result);
            const parsed: unknown = JSON.parse(text);
            return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : undefined;
        } catch {
            // expected only from a Docker that answers in another format
            return undefined;
        }
    }

    /**
     * @returns Why the pull failed, or `undefined` if it worked.
     */
    private async pull(reference: string): Promise<DockerProblem | undefined> {
        this.progress?.started(reference);
        try {
            const result = await this.docker(['pull', reference], line => this.progress?.line(line));
            if(result.code !== 0) {
                return {
                    problem: `The image ${reference} cannot be pulled: ${firstLineOf(result)} Check evoal.docker.image,`
                             + ' evoal.docker.tag and the network, then try again.',
                    canRetry: true
                };
            }

            return undefined;
        } finally {
            this.progress?.ended();
        }
    }

    /**
     * @param signal Ends the questions, e.g. when the run has ended.
     * @returns The address of the host at which the debugger of a run attaches, once its container has
     *   published the port, `undefined` if it does not within ten seconds or the signal ends the questions.
     */
    private async publishedAddressOf(name: string, port: number, signal: AbortSignal): Promise<string | undefined> {
        for(let attempt = 0; attempt < PORT_ATTEMPTS && !signal.aborted; attempt++) {
            const result = await this.docker(['port', name, String(port)]);
            const address = textOf(result).split('\n')[0]?.trim();
            if(result.code === 0 && address) {
                return address;
            }

            await this.host.sleep(PORT_INTERVAL);
        }

        return undefined;
    }

    /**
     * @returns The labels with which leftover containers are found and removed.
     */
    private labelArgs(): string[] {
        return [
            '--label', `${HOST_LABEL}=${this.host.name}`,
            '--label', `${USER_LABEL}=${this.host.user}`,
            '--label', `${PID_LABEL}=${this.host.pid}`
        ];
    }

    /**
     * @returns The user of the host with its group and group 0, which may write the home folder of the
     *   image, so that files of a run belong to the user.
     */
    private userArgs(): string[] {
        const { ids } = this.host;
        return ids === undefined ? [] : ['--user', `${ids.uid}:${ids.gid}`, '--group-add', '0'];
    }

    /**
     * @returns The container of the window, once it is checked that the image has the launcher, which runs
     *   need. The check is not part of the container, whose language server works without the launcher. A
     *   container in which the launcher was found is not checked again, since its image does not change.
     */
    private async runContainer(): Promise<ServerContainer | DockerProblem> {
        const container = await this.serverContainer();
        if('problem' in container || container.id === this.containerWithLauncher) {
            return container;
        }

        const launcher = posix.join(container.image.home, LAUNCHER);
        const hasLauncher = await this.docker(['exec', container.id, 'test', '-x', launcher]);
        if(hasLauncher.code !== 0) {
            return {
                problem: `The image ${this.description} has no launcher ${launcher}, which runs need. EvoAl 2027.4.0`
                         + ' and later have it. Set evoal.docker.tag to nightly or to a release from 2027.4.0 on.',
                canRetry: false
            };
        }

        this.containerWithLauncher = container.id;
        return container;
    }

    /**
     * Stops the container of a run. A container that has ended already is no failure.
     */
    private async stopContainer(name: string): Promise<void> {
        await this.docker(['stop', '--time', String(STOP_SECONDS), name]);
    }

    private docker(args: readonly string[], onLine?: (line: string) => void): Promise<CommandResult> {
        return this.host.runner(this.settings.command, args, onLine);
    }
}

/**
 * @returns The image with its tag.
 */
export function referenceOf(settings: DockerSettings): string {
    return `${settings.image}:${settings.tag}`;
}

/**
 * @param reference The image with its tag.
 * @param image The image without tag.
 * @param inspected What `docker image inspect` says about it.
 * @returns What the image says about itself, or `undefined` if it has no `EVOAL_HOME`.
 */
export function imageInfoOf(reference: string,
                            image: string,
                            inspected: Readonly<Record<string, unknown>>): ImageInfo | undefined {
    const config = recordOf(inspected.Config);
    const environment = Array.isArray(config.Env) ? config.Env.filter(entry => typeof entry === 'string') : [];
    const home = variableOf(environment, 'EVOAL_HOME');
    if(home === undefined) {
        return undefined;
    }

    const labels = recordOf(config.Labels);
    const repoDigests = Array.isArray(inspected.RepoDigests) ? inspected.RepoDigests : [];
    const ownDigest = repoDigests.filter(entry => typeof entry === 'string')
                                 .find(entry => entry.startsWith(`${image}@`));

    return {
        reference,
        id: String(inspected.Id),
        home,
        javaHome: variableOf(environment, 'JAVA_HOME'),
        version: stringOf(labels['org.opencontainers.image.version']),
        revision: stringOf(labels['org.opencontainers.image.revision']),
        digest: ownDigest?.substring(image.length + 1),
        architecture: stringOf(inspected.Architecture)
    };
}

/**
 * @returns The folders of the image that a mount must not hide: its installation and its Java.
 */
function imageFoldersOf(image: ImageInfo): ImageFolder[] {
    const installation = { path: image.home, name: 'the installation' };
    const java = image.javaHome === undefined ? [] : [{ path: image.javaHome, name: 'the Java' }];
    return [installation, ...java];
}

/**
 * @returns Whether the result is a problem that may pass, e.g. a Docker that does not run yet.
 */
function isPassing(result: object): boolean {
    return 'problem' in result && 'canRetry' in result && result.canRetry === true;
}

/**
 * @returns The value of a variable of the environment of an image, `undefined` if it is not set or empty.
 */
function variableOf(environment: readonly string[], name: string): string | undefined {
    const entry = environment.find(text => text.startsWith(`${name}=`));
    const value = entry?.substring(name.length + 1);
    return value === '' ? undefined : value;
}

/**
 * @returns Whether the first version is before the second.
 */
function isBefore(version: readonly number[], other: readonly number[]): boolean {
    for(let i = 0; i < other.length; i++) {
        const difference = (version[i] ?? 0) - other[i];
        if(difference !== 0) {
            return difference < 0;
        }
    }

    return false;
}

function recordOf(value: unknown): Record<string, unknown> {
    return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
}

function stringOf(value: unknown): string | undefined {
    return typeof value === 'string' && value !== '' ? value : undefined;
}
