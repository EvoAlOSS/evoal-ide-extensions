import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import type { RunLaunch } from '@evoal/languages-api';

import { startRun } from '../src/runs/run-process.ts';
import { ScriptBuilder, type RunCommand } from '../src/runs/script-builder.ts';

/**
 * A run: the call of the run script and how the local installation starts it.
 */
interface Run {
    readonly command: RunCommand;
    readonly launch: RunLaunch;
}

/** The folder of the extension, with the run script. */
const EXTENSION = resolve(import.meta.dirname, '..');

/** A `paths.env` as the one of EvoAl, whose `java` prints its folder and its arguments instead. */
const PATHS_ENV = `
EVOAL_JVM_ARGUMENTS=( --module-path "$EVOAL_HOME/modules/" )
java() {
  echo "folder <$PWD>"
  printf 'argument <%s>\\n' "$@"
  echo "to the standard error" >&2
  return 3
}`;

let root: string;

/** The file that the java of the temporary folder creates. */
let javaMarker: string;

beforeAll(() => {
    const temporaryFolder = tmpdir();
    const prefix = join(temporaryFolder, 'evoal run-');
    const createdFolder = mkdtempSync(prefix);
    root = realpathSync(createdFolder);
    javaMarker = join(root, 'java started');
    for(const folder of ['my evoal/bin', 'empty evoal', 'my workspace', 'bin']) {
        const path = join(root, folder);
        mkdirSync(path, { recursive: true });
    }

    const pathsEnv = join(root, 'my evoal/bin/paths.env');
    writeFileSync(pathsEnv, PATHS_ENV);
    // a java on the PATH that leaves a marker, for the runs that must not start java
    const java = join(root, 'bin/java');
    writeFileSync(java, `#!/bin/sh\ntouch '${javaMarker}'\n`);
    chmodSync(java, 0o755);
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

/**
 * @param home The installation of EvoAl below the temporary folder.
 * @returns The evaluation of the file in the workspace, started as the local installation starts it,
 *   with the java of the temporary folder first on the PATH.
 */
function runOf(file: string, home: string = 'my evoal'): Run {
    const workspace = join(root, 'my workspace');
    const installation = join(root, home);
    const builder = new ScriptBuilder(EXTENSION, {
        installation: { kind: 'local', home: installation },
        searchPath: [workspace],
        startFolder: workspace
    });
    const filePath = join(workspace, file);
    const command = builder.buildEvalScript(filePath);
    expect(command).toBeDefined();
    const javaFolder = join(root, 'bin');
    const path = [javaFolder, process.env.PATH].join(delimiter);
    const launch: RunLaunch = {
        command: command!.script,
        args: command!.arguments,
        environment: { ...process.env, EVOAL_HOME: installation, ...command!.environment, PATH: path },
        folder: workspace,
        description: installation
    };

    return { command: command!, launch };
}

/**
 * @returns What the run reports.
 */
async function outputOf({ command, launch }: Run): Promise<string> {
    const texts: string[] = [];
    await startRun(launch, command, text => texts.push(text));

    return texts.join('');
}

describe('given an installation whose java prints its folder and its arguments', () => {
    test('a run reports its command, its output and its exit code, also for paths with spaces', async () => {
        // given
        const run = runOf('search.ol');

        // when
        const output = await outputOf(run);

        // then
        const [line, installationLine] = output.split('\n');
        const script = join(EXTENSION, 'bland_script.sh');
        expect(line).toBe(`${script} '${root}/my workspace'`
                          + ' -Bcore:main=heuristic-search-evaluation'
                          + ` '-Boptimisation:optimisation-configuration-file=${root}/my workspace/search.ol'`
                          + ' -Boptimisation:evaluation-iterations=10 -Boptimisation:evaluation-output-folder=output'
                          + ` '-Bcore:search-path=${root}/my workspace'`);
        expect(installationLine).toBe(`The run uses the installation ${root}/my evoal.`);
        expect(output).toContain(`folder <${root}/my workspace>\n`);
        expect(output).toContain(`argument <${root}/my evoal/modules/>\n`);
        const configuration = `-Boptimisation:optimisation-configuration-file=${root}/my workspace/search.ol`;
        expect(output).toContain(`argument <${configuration}>\n`);
        expect(output).toContain('to the standard error\n');
        expect(output).toMatch(/\nExit code: 3\n$/);
    });

    test('no shell reads the name of a file', async () => {
        // given
        const name = 'a $(echo b) `echo c` "d\' ;&.ol';
        const run = runOf(name);

        // when
        const output = await outputOf(run);

        // then
        const configuration = `-Boptimisation:optimisation-configuration-file=${root}/my workspace/${name}`;
        expect(output).toContain(`argument <${configuration}>\n`);
    });
});

describe('given a run script that cannot be started', () => {
    test.each([
        ['', 'ENOENT'],
        // no folder, for which spawn throws the error
        ['my evoal/bin/paths.env', 'ENOTDIR']
    ])('the run reports it, with the extension in "%s"', async (extension, code) => {
        // given
        const run = runOf('search.ol');
        const script = join(root, extension, 'bland_script.sh');

        // when
        const output = await outputOf({ ...run, launch: { ...run.launch, command: script } });

        // then
        const failure = new RegExp(`\\nThe run cannot be started: .*${code}\\n$`);
        expect(output).toMatch(failure);
    });
});

describe('given an installation without bin/paths.env', () => {
    test('the run script stops with exit code 1 and names the file, and java does not start', async () => {
        // given
        const run = runOf('search.ol', 'empty evoal');

        // when
        const output = await outputOf(run);

        // then
        expect(output).toContain(`${root}/empty evoal/bin/paths.env cannot be read`);
        expect(output).toMatch(/\nExit code: 1\n$/);
        const javaStarted = existsSync(javaMarker);
        expect(javaStarted).toBe(false);
    });
});

describe('given no EVOAL_HOME', () => {
    test('the run script stops with exit code 1 and names the setting, and java does not start', async () => {
        // given
        const run = runOf('search.ol');
        const environment = { ...run.launch.environment };
        delete environment.EVOAL_HOME;

        // when
        const output = await outputOf({ ...run, launch: { ...run.launch, environment } });

        // then
        expect(output).toContain('EVOAL_HOME is not set. Set evoal.home to the folder of the EvoAl installation.');
        expect(output).toMatch(/\nExit code: 1\n$/);
        const javaStarted = existsSync(javaMarker);
        expect(javaStarted).toBe(false);
    });
});

describe('given an installation that says where the Java debugger attaches', () => {
    test('the run reports the address once it has started', async () => {
        // given
        const run = runOf('search.ol');
        const launch: RunLaunch = { ...run.launch, debuggerAddress: () => Promise.resolve('127.0.0.1:55001') };

        // when
        const output = await outputOf({ ...run, launch });

        // then
        expect(output).toContain('The run waits for the Java debugger at 127.0.0.1:55001.\n');
    });

    test('the questions for the address end with the run, which then reports nothing about it', async () => {
        // given
        const run = runOf('search.ol');
        let signal: AbortSignal | undefined;
        const debuggerAddress = (ended: AbortSignal): Promise<string | undefined> => {
            signal = ended;
            return new Promise(resolve => ended.addEventListener('abort', () => resolve(undefined)));
        };
        const launch: RunLaunch = { ...run.launch, debuggerAddress };

        // when
        const output = await outputOf({ ...run, launch });
        await Promise.resolve();

        // then
        expect(signal?.aborted).toBe(true);
        expect(output).not.toContain('Java debugger');
    });
});
