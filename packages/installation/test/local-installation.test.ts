import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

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
 * Writes an installation below the root with the given files of `bin/paths.env`,
 *   `language-server/main.cjs`, `node/bin/node` and `node/bin/node.exe`.
 */
function writeInstallation(folder: string, files: readonly string[]): void {
    mkdirSync(join(root, folder), { recursive: true });
    for(const file of files) {
        write(join(folder, file));
    }

    for(const node of ['node/bin/node', 'node/bin/node.exe']) {
        if(files.includes(node)) {
            chmodSync(join(root, folder, node), 0o755);
        }
    }
}

beforeAll(() => {
    const temporaryFolder = tmpdir();
    const prefix = join(temporaryFolder, 'evoal installation-');
    const createdFolder = mkdtempSync(prefix);
    root = realpathSync(createdFolder);

    writeInstallation('evoal', ['bin/paths.env', 'language-server/main.cjs', 'node/bin/node']);
    writeInstallation('windows', ['bin/paths.env', 'language-server/main.cjs', 'node/bin/node', 'node/bin/node.exe']);
    writeInstallation('without server', ['bin/paths.env', 'node/bin/node']);
    writeInstallation('without node', ['bin/paths.env', 'language-server/main.cjs']);
    writeInstallation('node runs', ['bin/paths.env', 'language-server/main.cjs']);
    write('node runs/node/bin/node', '#!/bin/sh\nexit 0\n');
    chmodSync(join(root, 'node runs/node/bin/node'), 0o755);
    writeInstallation('node fails', ['bin/paths.env', 'language-server/main.cjs']);
    write('node fails/node/bin/node', '#!/bin/sh\nexit 1\n');
    chmodSync(join(root, 'node fails/node/bin/node'), 0o755);
    writeInstallation('node not executable', ['bin/paths.env', 'language-server/main.cjs']);
    write('node not executable/node/bin/node');
    writeInstallation('not evoal', []);
    mkdirSync(join(root, 'folder as file/bin/paths.env'), { recursive: true });
    write('a file');
    mkdirSync(join(root, 'locked/evoal/bin'), { recursive: true });
    chmodSync(join(root, 'locked'), 0o000);
    symlinkSync(join(root, 'evoal'), join(root, 'link to evoal'));
    writeInstallation('linked files', ['bin/paths.env']);
    symlinkSync(join(root, 'evoal/language-server'), join(root, 'linked files/language-server'));
    symlinkSync(join(root, 'evoal/node'), join(root, 'linked files/node'));
});

afterAll(() => {
    chmodSync(join(root, 'locked'), 0o700);
    rmSync(root, { recursive: true, force: true });
});

/** Whether the tests run as root, for whom no permission keeps a folder closed. */
const isRoot = process.getuid?.() === 0;

describe('given an installation with bin/paths.env, a language server and Node.js', () => {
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

describe('given a folder without a readable bin/paths.env', () => {
    test.each([['not evoal'], ['folder as file']])('the message says that "%s" is no installation', async name => {
        // given
        const home = join(root, name);
        const installation = new LocalInstallation(home, RUNS);

        // when
        const problem = await installation.problemForRuns();

        // then
        expect(problem).toBe(`The folder ${home} of evoal.home has no readable bin/paths.env, so it is no EvoAl`
                             + ' installation.' + WHAT_TO_DO);
    });
});

describe('given a run in an installation', () => {
    test('it starts the program in its folder with EVOAL_HOME and the variables of the run', async () => {
        // given
        const home = join(root, 'evoal');
        const installation = new LocalInstallation(home, RUNS);
        const run = {
            program: 'bash',
            arguments: ['-c', 'echo run'],
            folder: root,
            environment: { EVOAL_DEBUG: 'true' },
            folders: [join(root, 'a file')]
        };

        // when
        const launch = await installation.runLaunch(run);

        // then
        expect(launch).toEqual({
            command: 'bash',
            args: ['-c', 'echo run'],
            environment: { ...process.env, EVOAL_HOME: home, EVOAL_DEBUG: 'true' },
            folder: root,
            description: home
        });
        expect('debuggerAddress' in launch).toBe(false);
    });

    test('a folder that is no installation keeps the run from starting', async () => {
        // given
        const home = join(root, 'not evoal');
        const installation = new LocalInstallation(home, RUNS);
        const run = { program: 'bash', arguments: [], folder: root, environment: {}, folders: [] };

        // when
        const launch = await installation.runLaunch(run);

        // then
        expect('problem' in launch && launch.problem).toContain('has no readable bin/paths.env');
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
