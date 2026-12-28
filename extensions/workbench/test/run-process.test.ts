import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { startRun } from '../src/runs/run-process.ts';
import { ScriptBuilder, type RunCommand } from '../src/runs/script-builder.ts';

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
 * @returns The evaluation of the file in the workspace, with the java of the temporary folder first
 *   on the PATH.
 */
function commandOf(file: string, home: string = 'my evoal'): RunCommand {
    const workspace = join(root, 'my workspace');
    const builder = new ScriptBuilder(EXTENSION, {
        installation: { kind: 'local', home: join(root, home) },
        searchPath: [workspace],
        startFolder: workspace
    });
    const filePath = join(workspace, file);
    const command = builder.buildEvalScript(filePath);
    expect(command).toBeDefined();
    const javaFolder = join(root, 'bin');
    const path = [javaFolder, process.env.PATH].join(delimiter);

    return { ...command!, environment: { ...command!.environment, PATH: path } };
}

/**
 * @returns What the run reports.
 */
async function outputOf(command: RunCommand): Promise<string> {
    const texts: string[] = [];
    await startRun(command, text => texts.push(text));

    return texts.join('');
}

describe('given an installation whose java prints its folder and its arguments', () => {
    test('a run reports its command, its output and its exit code, also for paths with spaces', async () => {
        // given
        const command = commandOf('search.ol');

        // when
        const output = await outputOf(command);

        // then
        const [line] = output.split('\n');
        const script = join(EXTENSION, 'bland_script.sh');
        expect(line).toBe(`${script} '${root}/my workspace'`
                          + ' -Bcore:main=heuristic-search-evaluation'
                          + ` '-Boptimisation:optimisation-configuration-file=${root}/my workspace/search.ol'`
                          + ' -Boptimisation:evaluation-iterations=10 -Boptimisation:evaluation-output-folder=output'
                          + ` '-Bcore:search-path=${root}/my workspace'`);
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
        const command = commandOf(name);

        // when
        const output = await outputOf(command);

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
        const command = commandOf('search.ol');
        const script = join(root, extension, 'bland_script.sh');

        // when
        const output = await outputOf({ ...command, script });

        // then
        const failure = new RegExp(`\\nThe run cannot be started: .*${code}\\n$`);
        expect(output).toMatch(failure);
    });
});

describe('given an installation without bin/paths.env', () => {
    test('the run script stops with exit code 1 and names the file, and java does not start', async () => {
        // given
        const command = commandOf('search.ol', 'empty evoal');

        // when
        const output = await outputOf(command);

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
        const command = commandOf('search.ol');
        const environment = { ...command.environment };
        delete environment.EVOAL_HOME;

        // when
        const output = await outputOf({ ...command, environment });

        // then
        expect(output).toContain('EVOAL_HOME is not set. Set evoal.home to the folder of the EvoAl installation.');
        expect(output).toMatch(/\nExit code: 1\n$/);
        const javaStarted = existsSync(javaMarker);
        expect(javaStarted).toBe(false);
    });
});
