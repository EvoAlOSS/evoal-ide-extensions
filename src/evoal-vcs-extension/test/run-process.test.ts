import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';

import { startRun } from '../src/run-process.js';
import { ScriptBuilder } from '../src/script-builder.js';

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

beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'evoal run-')));
    mkdirSync(join(root, 'my evoal/bin'), { recursive: true });
    mkdirSync(join(root, 'my workspace'));
    writeFileSync(join(root, 'my evoal/bin/paths.env'), PATHS_ENV);
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

/**
 * @param extension The folder of the extension, whose run script is called.
 * @returns What a run of the file in the workspace reports.
 */
async function outputOf(file: string, extension = EXTENSION): Promise<string> {
    const workspace = join(root, 'my workspace');
    const builder = new ScriptBuilder(EXTENSION, {
        home: join(root, 'my evoal'),
        searchPath: {},
        workspaceFolders: [workspace]
    });
    const command = builder.buildEvalScript(join(workspace, file));
    const texts: string[] = [];
    await startRun({ ...command, script: join(extension, 'bland_script.sh') }, text => texts.push(text));

    return texts.join('');
}

test('a run reports its command, its output and its exit code, also for paths with spaces', async () => {
    const output = await outputOf('search.ol');

    const [command] = output.split('\n');
    expect(command).toBe(`${join(EXTENSION, 'bland_script.sh')} '${root}/my workspace' -Bcore:main=heuristic-search-evaluation`
                         + ` '-Boptimisation:optimisation-configuration-file=${root}/my workspace/search.ol'`
                         + ' -Boptimisation:evaluation-iterations=10 -Boptimisation:evaluation-output-folder=output'
                         + ` '-Bcore:search-path=${root}/my workspace'`);
    expect(output).toContain(`folder <${root}/my workspace>\n`);
    expect(output).toContain(`argument <${root}/my evoal/modules/>\n`);
    expect(output).toContain(`argument <-Boptimisation:optimisation-configuration-file=${root}/my workspace/search.ol>\n`);
    expect(output).toContain('to the standard error\n');
    expect(output).toMatch(/\nExit code: 3\n$/);
});

test('no shell reads the name of a file', async () => {
    const name = 'a $(echo b) `echo c` "d\' ;&.ol';

    const output = await outputOf(name);

    expect(output).toContain(`argument <-Boptimisation:optimisation-configuration-file=${root}/my workspace/${name}>\n`);
});

test.each([
    ['', 'ENOENT'],
    // no folder, for which spawn throws the error
    ['my evoal/bin/paths.env', 'ENOTDIR']
])('a run that cannot be started is reported, with the extension in "%s"', async (extension, code) => {
    const output = await outputOf('search.ol', join(root, extension));

    expect(output).toMatch(new RegExp(`\\nThe run cannot be started: .*${code}\\n$`));
});
