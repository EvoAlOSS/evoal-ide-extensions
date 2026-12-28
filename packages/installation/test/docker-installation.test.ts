import { describe, expect, test } from 'vitest';

import type { CommandResult } from '../src/command-runner.ts';
import { DockerInstallation, imageInfoOf, type DockerHost, type PullProgress } from '../src/docker-installation.ts';
import type { LauncherRequest } from '../src/installation.ts';

/** The image with its tag of the tests. */
const REFERENCE = 'ghcr.io/evoaloss/evoal:nightly';

/** The id of the image of the tests. */
const IMAGE_ID = 'sha256:9f7a5065';

/** The digest of the image in its registry. */
const DIGEST = 'sha256:d1e2f3';

/** The installation in the image. */
const HOME = '/opt/evoal';

/** The folders on the host that exist. */
const FOLDERS = ['/home/anna/project', '/home/anna/shared', '/home/anna/data'];

/**
 * What `docker image inspect` says about the image of the tests, with changes.
 */
function inspected(changes: Record<string, unknown> = {}, labels: Record<string, string> = {}): string {
    return JSON.stringify({
        Id: IMAGE_ID,
        Architecture: 'arm64',
        RepoDigests: [`ghcr.io/evoaloss/evoal@${DIGEST}`],
        Config: {
            Env: ['PATH=/opt/evoal/bin:/usr/bin', 'JAVA_HOME=/opt/java/openjdk', `EVOAL_HOME=${HOME}`],
            Labels: {
                'org.opencontainers.image.version': 'nightly',
                'org.opencontainers.image.revision': '84f2860469df334b583eb5922c9a1320d8bc92b3',
                ...labels
            }
        },
        ...changes
    });
}

/**
 * A Docker that answers each command by the first answer whose words start its arguments, and records
 *   the calls.
 */
class FakeDocker {
    readonly calls: string[][] = [];
    private readonly answers: [string[], () => CommandResult][] = [];

    constructor() {
        this.answer(['version'], ok('29.1.0'));
        this.answer(['image', 'inspect'], ok(inspected()));
        this.answer(['run', '--detach'], ok('c0ffee'));
        this.answer(['exec', 'c0ffee', 'test'], ok(''));
        this.answer(['rm'], ok(''));
    }

    /** Answers the commands that start with the words, before the answers given so far. */
    answer(words: string[], result: CommandResult | (() => CommandResult)): this {
        const answer = typeof result === 'function' ? result : () => result;
        this.answers.unshift([words, answer]);
        return this;
    }

    readonly runner = (command: string,
                       args: readonly string[],
                       onLine?: (line: string) => void): Promise<CommandResult> => {
        this.calls.push([command, ...args]);
        const found = this.answers.find(([words]) => words.every((word, i) => args[i] === word));
        const result = found === undefined ? failed(`unknown command ${args.join(' ')}`) : found[1]();
        if(onLine !== undefined) {
            Buffer.from(result.stdout).toString('utf-8').split('\n').filter(line => line !== '').forEach(onLine);
        }

        return Promise.resolve(result);
    };

    /** The calls whose arguments start with the words. */
    callsOf(...words: string[]): string[][] {
        return this.calls.filter(call => words.every((word, i) => call[i + 1] === word));
    }
}

function ok(stdout: string): CommandResult {
    return { code: 0, stdout: Buffer.from(stdout), stderr: '' };
}

function failed(stderr: string, code = 1): CommandResult {
    return { code, stdout: Buffer.alloc(0), stderr };
}

/**
 * A host with the user anna (uid 501, gid 20) on the Mac `atelier`, on which {@link FOLDERS} exist.
 */
function hostOf(docker: FakeDocker, changes: Partial<DockerHost> = {}): DockerHost {
    let names = 0;
    return {
        runner: docker.runner,
        platform: 'darwin',
        architecture: 'arm64',
        name: 'atelier',
        user: 'anna',
        ids: { uid: 501, gid: 20 },
        pid: 4242,
        environment: { PATH: '/usr/bin', HOME: '/home/anna' },
        isFolder: path => Promise.resolve(FOLDERS.includes(path)),
        randomName: () => `name${++names}`,
        sleep: () => Promise.resolve(),
        ...changes
    };
}

/**
 * The installation of the image of the tests for the project folder.
 */
function installationOf(docker: FakeDocker, changes: Partial<DockerHost> = {},
                        progress?: PullProgress): DockerInstallation {
    const settings = { image: 'ghcr.io/evoaloss/evoal', tag: 'nightly', command: 'docker' };
    return new DockerInstallation(settings, ['/home/anna/project', '/home/anna/missing'], hostOf(docker, changes),
                                  progress);
}

/** A run of the launcher, as EvoAl Workbench asks for it. */
const RUN: LauncherRequest = {
    command: 'run',
    arguments: ['/home/anna/project/search.ol', '--output', 'output', '--search-path', '/home/anna/shared'],
    applicationArguments: [],
    folder: '/home/anna/project',
    environment: {},
    folders: [
        { path: '/home/anna/shared' },
        { path: '/home/anna/data', source: 'the property trainingData of the task' }
    ]
};

describe('given Docker and the image', () => {
    test('the language server runs in a container of the image, and the client adds --stdio', async () => {
        const docker = new FakeDocker();

        const launch = await installationOf(docker).languageServer();

        expect(launch).toEqual({
            kind: 'executable',
            command: 'docker',
            args: ['exec', '--interactive', 'c0ffee', '/opt/evoal/node/bin/node',
                   '/opt/evoal/language-server/main.cjs'],
            otherProcessIds: true
        });
    });

    test('the container runs as the user with group 0, with labels and the folders that exist', async () => {
        const docker = new FakeDocker();

        await installationOf(docker).languageServer();

        expect(docker.callsOf('run')).toEqual([[
            'docker', 'run', '--detach', '--rm', '--init', '--name', 'evoal-ide-name1',
            '--label', 'evoal.ide.host=atelier', '--label', 'evoal.ide.user=anna', '--label', 'evoal.ide.pid=4242',
            '--user', '501:20', '--group-add', '0',
            '--mount', 'type=bind,source=/home/anna/project,target=/home/anna/project',
            IMAGE_ID, 'sleep', 'infinity'
        ]]);
    });

    test('every caller waits for the same check and the same container', async () => {
        const docker = new FakeDocker();
        const installation = installationOf(docker);

        const callers = [installation.languageServer(), installation.problemForRuns(), installation.languageServer()];
        await Promise.all(callers);

        expect(docker.callsOf('version')).toHaveLength(1);
        expect(docker.callsOf('run')).toHaveLength(1);
    });

    test('the description names the image, its version and its commit', async () => {
        const docker = new FakeDocker();
        const installation = installationOf(docker);

        expect(installation.description).toBe(REFERENCE);
        await installation.languageServer();
        expect(installation.description).toBe(`${REFERENCE} (nightly, 84f2860)`);
    });

    test('an image of another platform runs emulated, which the description says', async () => {
        const docker = new FakeDocker().answer(['image', 'inspect'], ok(inspected({ Architecture: 'amd64' })));
        const installation = installationOf(docker);

        const launch = await installation.languageServer();

        expect('problem' in launch).toBe(false);
        expect(installation.description).toBe(`${REFERENCE} (nightly, 84f2860, emulated amd64)`);
    });

    test('dispose removes the container', async () => {
        const docker = new FakeDocker();
        const installation = installationOf(docker);
        await installation.languageServer();

        await installation.dispose();

        expect(docker.callsOf('rm')).toEqual([['docker', 'rm', '--force', 'c0ffee']]);
    });

    test('a run starts the launcher in a container of its own with its folders and the image environment', async () => {
        const docker = new FakeDocker();
        const installation = installationOf(docker, {
            environment: { PATH: '/usr/bin', HOME: '/home/anna', EVOAL_VM: '-Xmx8g' }
        });

        const launch = await installation.runLaunch({ ...RUN, environment: { EVOAL_SEED: '42' } });

        expect(launch).toMatchObject({
            command: 'docker',
            folder: '/home/anna/project',
            description: `${REFERENCE} (nightly, 84f2860) ${DIGEST}`
        });
        expect('args' in launch && launch.args).toEqual([
            'run', '--rm', '--init', '--name', 'evoal-ide-run-name2',
            '--label', 'evoal.ide.host=atelier', '--label', 'evoal.ide.user=anna', '--label', 'evoal.ide.pid=4242',
            '--user', '501:20', '--group-add', '0',
            '--mount', 'type=bind,source=/home/anna/data,target=/home/anna/data',
            '--mount', 'type=bind,source=/home/anna/project,target=/home/anna/project',
            '--mount', 'type=bind,source=/home/anna/shared,target=/home/anna/shared',
            '--workdir', '/home/anna/project',
            '--env', 'EVOAL_HOME=/opt/evoal', '--env', 'EVOAL_SEED=42',
            IMAGE_ID,
            '/opt/evoal/bin/evoal', 'run', ...RUN.arguments
        ]);
    });

    test('the -B arguments of a run go after --', async () => {
        const docker = new FakeDocker();
        const installation = installationOf(docker);

        const launch = await installation.runLaunch({ ...RUN, applicationArguments: ['-Bcore:override=a.b=1'] });

        const end = ['run', ...RUN.arguments, '--', '-Bcore:override=a.b=1'];
        expect('args' in launch && launch.args.slice(-end.length)).toEqual(end);
    });

    test('a stopped run stops its container, also after the installation was disposed', async () => {
        const docker = new FakeDocker().answer(['stop'], ok(''));
        const installation = installationOf(docker);

        const launch = await installation.runLaunch(RUN);
        await installation.dispose();
        await ('stop' in launch ? launch.stop?.() : undefined);

        expect(docker.callsOf('stop')).toEqual([['docker', 'stop', '--time', '10', 'evoal-ide-run-name2']]);
    });

    test('a run in an image without the launcher does not start, and its language server still does', async () => {
        const docker = new FakeDocker().answer(['exec', 'c0ffee', 'test', '-x', '/opt/evoal/bin/evoal'], failed(''));
        const installation = installationOf(docker);

        const launch = await installation.runLaunch(RUN);
        const server = await installation.languageServer();

        expect(launch).toEqual({
            problem: `The image ${REFERENCE} (nightly, 84f2860) has no launcher /opt/evoal/bin/evoal, which runs need.`
                     + ' EvoAl 2027.4.0 and later have it. Set evoal.docker.tag to nightly or to a release from'
                     + ' 2027.4.0 on.',
            canRetry: false
        });
        expect(server).toMatchObject({ kind: 'executable' });
    });

    test('the launcher describes its options in the container of the window', async () => {
        const docker = new FakeDocker().answer(['exec', 'c0ffee', '/opt/evoal/bin/evoal', 'run', '--describe'],
                                               ok('{ "contract" : "1.0" }\n'));

        const description = await installationOf(docker).launcherDescription();

        expect(description).toBe('{ "contract" : "1.0" }');
    });

    test('a launcher that does not describe its options in time says so, and trying again may work', async () => {
        const timedOut = { code: undefined, stdout: Buffer.alloc(0), stderr: '', timedOut: true };
        const docker = new FakeDocker().answer(['exec', 'c0ffee', '/opt/evoal/bin/evoal'], timedOut);

        const description = await installationOf(docker).launcherDescription();

        expect(description).toEqual({
            problem: `The launcher /opt/evoal/bin/evoal of the image ${REFERENCE} (nightly, 84f2860) did not describe`
                     + ' its options within 60 seconds. Check that Docker works, then run again.',
            canRetry: true
        });
    });

    test('a launcher that cannot describe its options says why, and trying again may work', async () => {
        const docker = new FakeDocker().answer(['exec', 'c0ffee', '/opt/evoal/bin/evoal'], failed('java: not found'));

        const description = await installationOf(docker).launcherDescription();

        expect(description).toEqual({
            problem: `The launcher /opt/evoal/bin/evoal of the image ${REFERENCE} (nightly, 84f2860) cannot describe`
                     + ' its options: java: not found.',
            canRetry: true
        });
    });

    test('a run that waits for a debugger publishes its port on the loopback and says the address', async () => {
        const docker = new FakeDocker().answer(['port', 'evoal-ide-run-name2', '1044'], ok('127.0.0.1:55001\n'));
        const installation = installationOf(docker);

        const launch = await installation.runLaunch({ ...RUN, debugPort: 1044 });

        expect('args' in launch && launch.args).toEqual(expect.arrayContaining(['--publish', '127.0.0.1::1044']));
        expect('args' in launch && launch.args.at(-1)).toBe('--jdwp=*:1044');
        const address = 'problem' in launch ? undefined : await launch.debuggerAddress?.(new AbortController().signal);
        expect(address).toBe('127.0.0.1:55001');
    });

    test('the questions for the address of the debugger end with the run', async () => {
        const docker = new FakeDocker().answer(['port'], failed('no public port'));
        const ended = new AbortController();
        const sleep = (): Promise<void> => {
            ended.abort();
            return Promise.resolve();
        };
        const installation = installationOf(docker, { sleep });

        const launch = await installation.runLaunch({ ...RUN, debugPort: 1044 });
        const address = 'problem' in launch ? undefined : await launch.debuggerAddress?.(ended.signal);

        expect(address).toBeUndefined();
        expect(docker.callsOf('port')).toHaveLength(1);
    });

    test('a run with a folder that would hide the Java of the image does not start', async () => {
        const docker = new FakeDocker();
        const isFolder = (path: string): Promise<boolean> => Promise.resolve(path === '/opt/java'
                                                                             || FOLDERS.includes(path));
        const installation = installationOf(docker, { isFolder });

        const launch = await installation.runLaunch({ ...RUN, folders: [{ path: '/opt/java' }] });

        expect('problem' in launch && launch.problem).toContain('would hide the Java /opt/java/openjdk of the image');
    });

    test('a run with a folder that would hide the installation does not start', async () => {
        const docker = new FakeDocker();
        const isFolder = (path: string): Promise<boolean> => Promise.resolve(path === '/opt' || FOLDERS.includes(path));
        const installation = installationOf(docker, { isFolder });

        const launch = await installation.runLaunch({ ...RUN, folders: [{ path: '/opt' }] });

        expect(launch).toEqual({
            problem: 'The folder /opt cannot be mounted into the container, since it would hide the installation'
                     + ' /opt/evoal of the image. Remove it from the workspace or from evoal.search-path.folders.',
            canRetry: false
        });
    });

    test('a folder of a property of the task that cannot be mounted names the property', async () => {
        const docker = new FakeDocker();
        const isFolder = (path: string): Promise<boolean> => Promise.resolve(path === '/' || FOLDERS.includes(path));
        const installation = installationOf(docker, { isFolder });
        const folders = [{ path: '/', source: 'the property targetPoints of the task' }];

        const launch = await installation.runLaunch({ ...RUN, folders });

        expect(launch).toEqual({
            problem: 'The folder / of the property targetPoints of the task cannot be mounted into the container, since'
                     + ' it would hide the installation /opt/evoal of the image. Change the property targetPoints of'
                     + ' the task.',
            canRetry: false
        });
    });

    test('the launcher is looked for once in the container of the window, also for several runs', async () => {
        const docker = new FakeDocker();
        const installation = installationOf(docker);

        await installation.problemForRuns();
        await installation.launcherDescription();
        await installation.runLaunch(RUN);
        await installation.runLaunch(RUN);

        expect(docker.callsOf('exec', 'c0ffee', 'test', '-x')).toHaveLength(1);
    });

    test('the identity of the launcher is the image with its id', async () => {
        const docker = new FakeDocker();
        const installation = installationOf(docker);

        await installation.problemForRuns();
        const identity = await installation.launcherIdentity();

        expect(identity).toBe(`${REFERENCE} (nightly, 84f2860) ${IMAGE_ID}`);
    });

    test('an entry of a jar is read in the container, with the characters of patterns in brackets', async () => {
        const docker = new FakeDocker().answer(['exec', 'c0ffee', 'unzip'], ok('module de.evoal.core.math;'));
        const installation = installationOf(docker);

        const content = await installation.readJarEntry('/opt/evoal/modules/core.jar', 'de/evoal/[a]*?.dl');

        expect(Buffer.from(content).toString('utf-8')).toBe('module de.evoal.core.math;');
        expect(docker.callsOf('exec', 'c0ffee', 'unzip')).toEqual([[
            'docker', 'exec', 'c0ffee', 'unzip', '-p', '/opt/evoal/modules/core.jar', 'de/evoal/[[]a][*][?].dl'
        ]]);
    });

    test('an entry that the jar does not have is an error that names both', async () => {
        const notMatched = failed('caution: filename not matched', 11);
        const docker = new FakeDocker().answer(['exec', 'c0ffee', 'unzip'], notMatched);

        await expect(installationOf(docker).readJarEntry('/opt/evoal/modules/core.jar', 'missing.dl')).rejects
            .toThrow('The jar /opt/evoal/modules/core.jar of the image has no entry missing.dl.');
    });
});

describe('given an image that is not here', () => {
    test('it is pulled with progress, then used', async () => {
        let isPulled = false;
        const docker = new FakeDocker()
            .answer(['image', 'inspect'], () => isPulled ? ok(inspected()) : failed('No such image'))
            .answer(['pull'], () => {
                isPulled = true;
                return ok('nightly: Pulling from evoaloss/evoal\nStatus: Downloaded newer image\n');
            });
        const events: string[] = [];
        const progress: PullProgress = {
            started: reference => events.push(`started ${reference}`),
            line: text => events.push(text),
            ended: () => events.push('ended')
        };

        const launch = await installationOf(docker, {}, progress).languageServer();

        expect('problem' in launch).toBe(false);
        expect(events).toEqual([`started ${REFERENCE}`, 'nightly: Pulling from evoaloss/evoal',
                                'Status: Downloaded newer image', 'ended']);
    });

    test('a pull that fails says why and that trying again may work', async () => {
        const docker = new FakeDocker()
            .answer(['image', 'inspect'], failed('No such image'))
            .answer(['pull'], failed('Error response from daemon: manifest unknown'));

        const launch = await installationOf(docker).languageServer();

        expect(launch).toEqual({
            problem: `The image ${REFERENCE} cannot be pulled: Error response from daemon: manifest unknown. Check`
                     + ' evoal.docker.image, evoal.docker.tag and the network, then try again.',
            canRetry: true
        });
    });
});

describe('given Docker that cannot be used', () => {
    test('a missing Docker command names the setting', async () => {
        const docker = new FakeDocker().answer(['version'], { code: undefined, stdout: Buffer.alloc(0), stderr: '',
                                                               startError: 'ENOENT' });

        const launch = await installationOf(docker).languageServer();

        expect(launch).toEqual({
            problem: "The Docker command 'docker' of evoal.docker.command cannot be found. Install Docker, or set"
                     + ' evoal.docker.command to its command.',
            canRetry: true
        });
    });

    test('Docker that is started after a problem is used by the next run, without a new installation', async () => {
        let isRunning = false;
        const docker = new FakeDocker()
            .answer(['version'], () => isRunning ? ok('29.1.0') : failed('Cannot connect to the Docker daemon.'));
        const installation = installationOf(docker);

        const before = await installation.problemForRuns();
        isRunning = true;
        const after = await installation.problemForRuns();
        const launch = await installation.runLaunch(RUN);

        expect(before).toContain('Docker does not run');
        expect(after).toBeUndefined();
        expect('args' in launch).toBe(true);
        expect(docker.callsOf('run', '--detach')).toHaveLength(1);
    });

    test('a problem that trying again cannot solve is kept, and Docker is not asked again', async () => {
        const docker = new FakeDocker().answer(['image', 'inspect'],
            ok(inspected({}, { 'org.opencontainers.image.version': '2026.4.0' })));
        const installation = installationOf(docker);

        await installation.problemForRuns();
        await installation.problemForRuns();

        expect(docker.callsOf('version')).toHaveLength(1);
    });

    test('Docker that does not run says to start it', async () => {
        const docker = new FakeDocker()
            .answer(['version'], failed('Cannot connect to the Docker daemon at unix:///var/run/docker.sock.'));

        const problem = await installationOf(docker).problemForRuns();

        expect(problem).toBe('Docker does not run: Cannot connect to the Docker daemon at unix:///var/run/docker.sock.'
                             + ' Start Docker, then try again.');
    });

    test('a container that Docker cannot mount names the file sharing', async () => {
        const docker = new FakeDocker().answer(['run', '--detach'],
            failed('docker: Error response from daemon: Mounts denied: The path /home/anna/project is not shared.'));

        const launch = await installationOf(docker).languageServer();

        expect('problem' in launch && launch.problem).toContain('Docker cannot mount the folders /home/anna/project:');
        expect('problem' in launch && launch.problem).toContain('Add them to the file sharing of Docker');
    });

    test('VS Code on Windows itself is refused with a message that names WSL', async () => {
        const docker = new FakeDocker();

        const launch = await installationOf(docker, { platform: 'win32', ids: undefined }).languageServer();

        expect('problem' in launch && launch.problem).toContain('Open the folder in WSL');
        expect(docker.calls).toEqual([]);
    });
});

describe('given an image that is no image of EvoAl for the extensions', () => {
    test('an image without EVOAL_HOME is refused', async () => {
        const withoutHome = inspected({ Config: { Env: ['PATH=/usr/bin'] } });
        const docker = new FakeDocker().answer(['image', 'inspect'], ok(withoutHome));

        const launch = await installationOf(docker).languageServer();

        expect('problem' in launch && launch.problem).toBe(`The image ${REFERENCE} has no EVOAL_HOME, so it is no EvoAl`
            + ' image. Set evoal.docker.image to an image of EvoAl, e.g. ghcr.io/evoaloss/evoal.');
    });

    test('an image without bin/paths.env is refused, and its container removed', async () => {
        const paths = ['exec', 'c0ffee', 'test', '-r', '/opt/evoal/bin/paths.env'];
        const docker = new FakeDocker().answer(paths, failed(''));

        const problem = await installationOf(docker).problemForRuns();

        expect(problem).toContain('has no readable /opt/evoal/bin/paths.env, so it is no EvoAl image.');
        expect(docker.callsOf('rm')).toEqual([['docker', 'rm', '--force', 'c0ffee']]);
    });

    test('a release before 2027.4.0 is refused with the offer of nightly', async () => {
        const docker = new FakeDocker().answer(['image', 'inspect'],
            ok(inspected({}, { 'org.opencontainers.image.version': '2026.4.0' })));

        const launch = await installationOf(docker).languageServer();

        expect('problem' in launch && launch.problem).toBe(`The image ${REFERENCE} has EvoAl 2026.4.0, and the editor`
            + ' and the runs need EvoAl 2027.4.0 or later. Set evoal.docker.tag to nightly or to a release from'
            + ' 2027.4.0 on.');
    });

    test('an image without a language server can still run, but has no server', async () => {
        const docker = new FakeDocker()
            .answer(['exec', 'c0ffee', 'test', '-r', '/opt/evoal/language-server/main.cjs'], failed(''));
        const installation = installationOf(docker);

        const launch = await installation.languageServer();
        const problem = await installation.problemForRuns();

        expect('problem' in launch && launch.problem).toContain('has no language server (language-server/main.cjs).');
        expect(problem).toBeUndefined();
    });
});

describe('given containers that windows left behind', () => {
    test('those of this host and user whose extension host ended are removed', async () => {
        const docker = new FakeDocker().answer(['ps'], ok('aaa 100\nbbb 200\nccc 300\n'));
        const running = new Set([200]);

        await DockerInstallation.removeLeftovers('docker', hostOf(docker), pid => running.has(pid));

        expect(docker.callsOf('ps')[0]).toEqual(expect.arrayContaining([
            '--filter', 'label=evoal.ide.host=atelier', '--filter', 'label=evoal.ide.user=anna'
        ]));
        expect(docker.callsOf('rm')).toEqual([['docker', 'rm', '--force', 'aaa', 'ccc']]);
    });

    test('nothing is removed when every extension host runs', async () => {
        const docker = new FakeDocker().answer(['ps'], ok('aaa 100\n'));

        await DockerInstallation.removeLeftovers('docker', hostOf(docker), () => true);

        expect(docker.callsOf('rm')).toEqual([]);
    });
});

describe('given a moving tag', () => {
    test('a newer image in the registry is found by its digest', async () => {
        const docker = new FakeDocker();
        const fetcher = (): Promise<Response> => Promise.resolve(new Response(null, {
            status: 200, headers: { 'Docker-Content-Digest': 'sha256:newer' }
        }));

        const hasNewer = await installationOf(docker).hasNewerImage(fetcher);

        expect(hasNewer).toBe(true);
    });

    test('a missing image is not pulled by the check, which finds nothing newer', async () => {
        const docker = new FakeDocker().answer(['image', 'inspect'], failed('No such image'));
        const fetcher = (): Promise<Response> => Promise.reject(new Error('the registry is not asked'));

        const hasNewer = await installationOf(docker).hasNewerImage(fetcher);

        expect(hasNewer).toBe(false);
        expect(docker.callsOf('pull')).toEqual([]);
    });

    test('an update pulls the image and names the one it replaced, which it keeps for the containers', async () => {
        let isPulled = false;
        const docker = new FakeDocker()
            .answer(['image', 'inspect'], () => ok(inspected({ Id: isPulled ? 'sha256:newer' : IMAGE_ID })))
            .answer(['pull'], () => {
                isPulled = true;
                return ok('');
            });

        const result = await installationOf(docker).update();

        expect(result).toEqual({ replacedId: IMAGE_ID });
        expect(docker.callsOf('image', 'rm')).toEqual([]);
    });

    test('an update to the same image names none', async () => {
        const docker = new FakeDocker().answer(['pull'], ok(''));

        const result = await installationOf(docker).update();

        expect(result).toEqual({ replacedId: undefined });
    });

    test('the replaced image is removed once no container uses it, and stays while one does', async () => {
        let isUsed = true;
        const docker = new FakeDocker().answer(['image', 'rm'], () => isUsed ? failed('image is being used') : ok(''));
        const installation = installationOf(docker);

        const whileUsed = await installation.removeImage(IMAGE_ID);
        isUsed = false;
        const afterwards = await installation.removeImage(IMAGE_ID);

        expect([whileUsed, afterwards]).toEqual([false, true]);
    });
});

describe('given what docker image inspect says', () => {
    test('the digest is the one of the image in its own repository', () => {
        const image = imageInfoOf(REFERENCE, 'ghcr.io/evoaloss/evoal', JSON.parse(inspected({
            RepoDigests: ['other/evoal@sha256:other', `ghcr.io/evoaloss/evoal@${DIGEST}`]
        })) as Record<string, unknown>);

        expect(image?.digest).toBe(DIGEST);
        expect(image?.home).toBe(HOME);
        expect(image?.javaHome).toBe('/opt/java/openjdk');
    });
});
