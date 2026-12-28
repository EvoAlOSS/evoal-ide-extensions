import {
    chmodSync,
    mkdirSync,
    mkdtempSync,
    realpathSync,
    rmSync,
    symlinkSync,
    utimesSync,
    writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import type { LauncherRequest } from '../src/installation.ts';
import { LocalInstallation, runsNodeVersion } from '../src/local-installation.ts';

/** A check of Node.js after which every Node.js runs. */
const RUNS = (): Promise<boolean> => Promise.resolve(true);

let root: string;

/** What the messages say to do about a folder that is no installation. */
const WHAT_TO_DO = ' Set evoal.home to the folder of the EvoAl installation.';

/** Where the messages say to get a language server or Node.js. */
const WHERE_TO_GET_IT = ' EvoAl 2027.4.0 and later have it, and a local build of evoal-core gets it with'
                        + ' ci/create-release.sh --with-node.';

/**
 * Writes a file below the root, with its folders.
 */
function write(path: string, content = ''): void {
    const file = join(root, path);
    const folder = join(file, '..');
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, content);
}

/**
 * Writes an installation below the root with the given files of `bin/paths.env`, `bin/evoal`,
 *   `language-server/main.cjs`, `node/bin/node` and `node/bin/node.exe`.
 */
function writeInstallation(folder: string, files: readonly string[]): void {
    mkdirSync(join(root, folder), { recursive: true });
    for(const file of files) {
        write(join(folder, file));
    }

    for(const executable of ['bin/evoal', 'node/bin/node', 'node/bin/node.exe']) {
        if(files.includes(executable)) {
            chmodSync(join(root, folder, executable), 0o755);
        }
    }
}

beforeAll(() => {
    const temporaryFolder = tmpdir();
    const prefix = join(temporaryFolder, 'evoal installation-');
    const createdFolder = mkdtempSync(prefix);
    root = realpathSync(createdFolder);

    writeInstallation('evoal', ['bin/paths.env', 'bin/evoal', 'language-server/main.cjs', 'node/bin/node']);
    writeInstallation('windows', ['bin/paths.env', 'bin/evoal', 'language-server/main.cjs', 'node/bin/node',
                                  'node/bin/node.exe']);
    writeInstallation('without server', ['bin/paths.env', 'bin/evoal', 'node/bin/node']);
    writeInstallation('without node', ['bin/paths.env', 'bin/evoal', 'language-server/main.cjs']);
    writeInstallation('node runs', ['bin/paths.env', 'bin/evoal', 'language-server/main.cjs']);
    write('node runs/node/bin/node', '#!/bin/sh\nexit 0\n');
    chmodSync(join(root, 'node runs/node/bin/node'), 0o755);
    writeInstallation('node fails', ['bin/paths.env', 'bin/evoal', 'language-server/main.cjs']);
    write('node fails/node/bin/node', '#!/bin/sh\nexit 1\n');
    chmodSync(join(root, 'node fails/node/bin/node'), 0o755);
    writeInstallation('node not executable', ['bin/paths.env', 'bin/evoal', 'language-server/main.cjs']);
    write('node not executable/node/bin/node');
    writeInstallation('not evoal', []);
    mkdirSync(join(root, 'folder as file/bin/paths.env'), { recursive: true });
    write('a file');
    mkdirSync(join(root, 'locked/evoal/bin'), { recursive: true });
    chmodSync(join(root, 'locked'), 0o000);
    symlinkSync(join(root, 'evoal'), join(root, 'link to evoal'));
    writeInstallation('linked files', ['bin/paths.env', 'bin/evoal']);
    symlinkSync(join(root, 'evoal/language-server'), join(root, 'linked files/language-server'));
    symlinkSync(join(root, 'evoal/node'), join(root, 'linked files/node'));
    writeInstallation('before the launcher', ['bin/paths.env', 'language-server/main.cjs', 'node/bin/node']);
    writeInstallation('launcher not executable', ['bin/paths.env']);
    write('launcher not executable/bin/evoal');
    writeInstallation('describing', ['bin/paths.env']);
    const describing = 'printf \'{ "contract" : "1.0", "home" : "%s", "arguments" : "%s" }\\n\' "$EVOAL_HOME" "$*"';
    write('describing/bin/evoal', `#!/bin/sh\n${describing}\n`);
    chmodSync(join(root, 'describing/bin/evoal'), 0o755);
    writeInstallation('not describing', ['bin/paths.env']);
    write('not describing/bin/evoal', '#!/bin/sh\necho "java: not found" >&2\nexit 1\n');
    chmodSync(join(root, 'not describing/bin/evoal'), 0o755);
});

afterAll(() => {
    chmodSync(join(root, 'locked'), 0o700);
    rmSync(root, { recursive: true, force: true });
});

/** Whether the tests run as root, for whom no permission keeps a folder closed. */
const isRoot = process.getuid?.() === 0;

describe('given an installation with the launcher, a language server and Node.js', () => {
    test('a run can start', async () => {
        // given
        const installation = new LocalInstallation(join(root, 'evoal'), RUNS);

        // when
        const problem = await installation.problemForRuns();

        // then
        expect(problem).toBeUndefined();
    });

    test.each([['evoal'], ['link to evoal'], ['linked files']])('the server of "%s" starts with its Node.js',
                                                                 async name => {
        // given
        const home = join(root, name);
        const installation = new LocalInstallation(home, RUNS);

        // when
        const server = await installation.languageServer();

        // then
        expect(server).toEqual({
            kind: 'node-module',
            runtime: join(home, 'node/bin/node'),
            module: join(home, 'language-server/main.cjs')
        });
    });

    test('the installation is described by its folder', () => {
        // given
        const home = join(root, 'evoal');

        // when
        const installation = new LocalInstallation(home);

        // then
        expect(installation.description).toBe(home);
    });
});

describe('given an installation with the Node.js of Windows', () => {
    test('the server starts with node.exe, as the tools of EvoAl choose it', async () => {
        // given
        const home = join(root, 'windows');
        const installation = new LocalInstallation(home, RUNS);

        // when
        const server = await installation.languageServer();

        // then
        expect(server).toEqual({
            kind: 'node-module',
            runtime: join(home, 'node/bin/node.exe'),
            module: join(home, 'language-server/main.cjs')
        });
    });
});

describe('given an installation without a language server', () => {
    test('the message names the module and where to get it', async () => {
        // given
        const home = join(root, 'without server');
        const installation = new LocalInstallation(home, RUNS);

        // when
        const server = await installation.languageServer();

        // then
        expect(server).toEqual({
            problem: `The folder ${home} of evoal.home has no language server (language-server/main.cjs).`
                     + WHERE_TO_GET_IT
        });
    });
});

describe('given an installation without Node.js', () => {
    test('the message names the folder and where to get it', async () => {
        // given
        const home = join(root, 'without node');
        const installation = new LocalInstallation(home, RUNS);

        // when
        const server = await installation.languageServer();

        // then
        expect(server).toEqual({
            problem: `The folder ${home} of evoal.home has no Node.js (node/bin/).` + WHERE_TO_GET_IT
        });
    });

    test('a run can start', async () => {
        // given
        const installation = new LocalInstallation(join(root, 'without node'), RUNS);

        // when
        const problem = await installation.problemForRuns();

        // then
        expect(problem).toBeUndefined();
    });
});

describe('given an installation whose Node.js does not run on this system', () => {
    test.each([['node fails'], ['node not executable']])('the message for "%s" names the platforms and libatomic1',
                                                         async name => {
        // given
        const home = join(root, name);
        const installation = new LocalInstallation(home);

        // when
        const server = await installation.languageServer();

        // then
        expect(server).toEqual({
            problem: `The Node.js of the installation (${join(home, 'node/bin/node')}) does not run on this system.`
                     + ' Use the package of your platform (linux-x86_64, linux-arm64, macosx-arm64, macosx-x86_64'
                     + ' or windows-x86_64). On Linux, Node.js needs the library libatomic1 (e.g. apt-get install'
                     + ' libatomic1).'
        });
    });
});

describe('given the check of Node.js', () => {
    test('a Node.js whose --version works runs', async () => {
        // when
        const runs = await runsNodeVersion(join(root, 'node runs/node/bin/node'));

        // then
        expect(runs).toBe(true);
    });

    test.each([['node fails'], ['node not executable'], ['missing']])('the Node.js of "%s" does not run',
                                                                      async name => {
        // when
        const runs = await runsNodeVersion(join(root, name, 'node/bin/node'));

        // then
        expect(runs).toBe(false);
    });
});

describe('given a folder that does not exist', () => {
    test.each([['missing'], ['a file']])('the messages name "%s" and the setting', async name => {
        // given
        const home = join(root, name);
        const installation = new LocalInstallation(home, RUNS);

        // when
        const problem = await installation.problemForRuns();
        const server = await installation.languageServer();

        // then
        const expected = `The folder ${home} of evoal.home does not exist.` + WHAT_TO_DO;
        expect(problem).toBe(expected);
        expect(server).toEqual({ problem: expected });
    });
});

describe('given a folder in a folder that may not be looked into', () => {
    test.skipIf(isRoot)('the messages say that the folder cannot be read', async () => {
        // given
        const home = join(root, 'locked/evoal');
        const installation = new LocalInstallation(home, RUNS);

        // when
        const problem = await installation.problemForRuns();
        const server = await installation.languageServer();

        // then
        const expected = `The folder ${home} of evoal.home cannot be read.` + WHAT_TO_DO;
        expect(problem).toBe(expected);
        expect(server).toEqual({ problem: expected });
    });
});

describe('given a folder without the launcher bin/evoal', () => {
    test.each([['not evoal'], ['folder as file']])('the message says that "%s" is no installation', async name => {
        // given
        const home = join(root, name);
        const installation = new LocalInstallation(home, RUNS);

        // when
        const problem = await installation.problemForRuns();

        // then
        expect(problem).toBe(`The folder ${home} of evoal.home has no launcher bin/evoal, so it is no EvoAl`
                             + ' installation.' + WHAT_TO_DO);
    });

    test('a release before 2027.4.0 cannot run, but edits', async () => {
        // given
        const home = join(root, 'before the launcher');
        const installation = new LocalInstallation(home, RUNS);

        // when
        const problem = await installation.problemForRuns();
        const server = await installation.languageServer();

        // then
        expect(problem).toBe(`The installation ${home} of evoal.home has no launcher bin/evoal, which runs need.`
                             + ' EvoAl 2027.4.0 and later have it. Set evoal.home to the folder of a newer'
                             + ' installation.');
        expect(server).not.toHaveProperty('problem');
    });

    test.skipIf(isRoot)('a launcher that is not executable is named, with how to make it executable', async () => {
        // given
        const home = join(root, 'launcher not executable');
        const installation = new LocalInstallation(home, RUNS);
        const launcher = join(home, 'bin/evoal');

        // when
        const problem = await installation.problemForRuns();

        // then
        expect(problem).toBe(`The launcher ${launcher} of the installation in evoal.home is not executable. Make it`
                             + ` executable, e.g. with chmod +x '${launcher}', then run again.`);
    });
});

describe('given a run in an installation', () => {
    /** A run of an OL file. */
    const RUN: LauncherRequest = {
        command: 'run',
        arguments: ['search.ol', '--output', 'output'],
        applicationArguments: [],
        folder: '/tmp',
        environment: { EVOAL_SEED: '42' },
        folders: []
    };

    test('it starts the launcher in its folder with EVOAL_HOME and the variables of the run', async () => {
        // given
        const home = join(root, 'evoal');
        const installation = new LocalInstallation(home, RUNS);

        // when
        const launch = await installation.runLaunch({ ...RUN, folder: root });

        // then
        expect(launch).toEqual({
            command: join(home, 'bin/evoal'),
            args: ['run', 'search.ol', '--output', 'output'],
            environment: { ...process.env, EVOAL_HOME: home, EVOAL_SEED: '42' },
            folder: root,
            description: home
        });
        expect('debuggerAddress' in launch || 'stop' in launch).toBe(false);
    });

    test('a debugger listens on the port of the run, and the -B arguments go after --', async () => {
        // given
        const installation = new LocalInstallation(join(root, 'evoal'), RUNS);

        // when
        const launch = await installation.runLaunch({
            ...RUN, debugPort: 53817, applicationArguments: ['-Bcore:override=a.b=1']
        });

        // then
        expect('args' in launch && launch.args).toEqual([
            'run', 'search.ol', '--output', 'output', '--jdwp=53817', '--', '-Bcore:override=a.b=1'
        ]);
    });

    test('a folder that is no installation keeps the run from starting', async () => {
        // given
        const installation = new LocalInstallation(join(root, 'not evoal'), RUNS);

        // when
        const launch = await installation.runLaunch(RUN);

        // then
        expect('problem' in launch && launch.problem).toContain('has no launcher bin/evoal');
    });
});

describe('given the launcher of an installation', () => {
    test('it describes its options, with the installation as EVOAL_HOME', async () => {
        // given
        const home = join(root, 'describing');
        const installation = new LocalInstallation(home, RUNS);

        // when
        const description = await installation.launcherDescription();

        // then
        expect(description).toBe(`{ "contract" : "1.0", "home" : "${home}", "arguments" : "run --describe" }`);
    });

    test('a launcher that cannot describe its options says why, and trying again may work', async () => {
        // given
        const home = join(root, 'not describing');
        const installation = new LocalInstallation(home, RUNS);

        // when
        const description = await installation.launcherDescription();

        // then
        expect(description).toEqual({
            problem: `The launcher ${join(home, 'bin/evoal')} cannot describe its options: java: not found.`,
            canRetry: true
        });
    });

    test('a launcher that does not describe its options in time says so', async () => {
        // given
        const home = join(root, 'describing');
        const timedOut = { code: undefined, stdout: new Uint8Array(), stderr: '', timedOut: true };
        const installation = new LocalInstallation(home, RUNS, undefined, () => Promise.resolve(timedOut));

        // when
        const description = await installation.launcherDescription();

        // then
        expect(description).toEqual({
            problem: `The launcher ${join(home, 'bin/evoal')} did not describe its options within 60 seconds. Check`
                     + ' that it runs in a terminal, e.g. with bin/evoal run --describe.',
            canRetry: true
        });
    });

    test('a rebuilt launcher or rebuilt modules change the identity of the launcher', async () => {
        // given
        const home = join(root, 'describing');
        mkdirSync(join(home, 'modules'), { recursive: true });
        const installation = new LocalInstallation(home, RUNS);
        utimesSync(join(home, 'bin/evoal'), 1_766_900_000, 1_766_900_000);
        utimesSync(join(home, 'modules'), 1_766_900_000, 1_766_900_000);
        const built = await installation.launcherIdentity();

        // when
        utimesSync(join(home, 'bin/evoal'), 1_766_990_000, 1_766_990_000);
        const launcherRebuilt = await installation.launcherIdentity();
        utimesSync(join(home, 'modules'), 1_766_990_000, 1_766_990_000);
        const modulesRebuilt = await installation.launcherIdentity();

        // then
        expect(built).toContain(home);
        expect(new Set([built, launcherRebuilt, modulesRebuilt]).size).toBe(3);
    });
});

describe('given the jars of an installation', () => {
    test('an entry is read by the reader of the jars', async () => {
        // given
        const content = new TextEncoder().encode('module core;');
        const installation = new LocalInstallation(join(root, 'evoal'), RUNS, () => Promise.resolve(content));

        // when
        const read = await installation.readJarEntry('/opt/evoal/lib/core.jar', 'core.dl');

        // then
        expect(read).toBe(content);
    });

    test('a missing entry and a missing reader say so', async () => {
        // given
        const withReader = new LocalInstallation(join(root, 'evoal'), RUNS, () => Promise.resolve(undefined));
        const withoutReader = new LocalInstallation(join(root, 'evoal'), RUNS);

        // when
        const missingEntry = withReader.readJarEntry('core.jar', 'missing.dl');
        const missingReader = withoutReader.readJarEntry('core.jar', 'core.dl');

        // then
        await expect(missingEntry).rejects.toThrow('The jar core.jar has no entry missing.dl.');
        await expect(missingReader).rejects.toThrow('The entry core.dl of the jar core.jar cannot be read here.');
    });
});
