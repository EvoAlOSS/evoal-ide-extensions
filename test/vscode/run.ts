/**
 * Tests the built extensions EvoAl Languages and EvoAl Workbench together in VS Code: creates a
 *   workspace of two folders and an installation of EvoAl with one small jar in a temporary folder,
 *   downloads VS Code into `.vscode-test/` if it is not there, and runs `suite.ts` in it.
 *
 * Usage: node test/vscode/run.ts   (at the root, after `npm run build`, needs a screen, e.g. the one of
 *   `xvfb-run`)
 */
import { createWriteStream, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';

import { runTests } from '@vscode/test-electron';
import { build } from 'esbuild';
import yazl from 'yazl';

/** The oldest version of VS Code that the extensions support, see `engines` in their `package.json`. */
const VSCODE_VERSION = '1.116.0';

/** The module in the jar. */
const SHAPES = `module 'de.x.shapes' {
    type 'shape' {}
}
`;

/** A module that extends the type of the jar. */
const CIRCLE = `import "definitions" from 'de.x.shapes';

module 'circle' {
    type 'circle' extends 'shape' {}
}
`;

/** A module that extends a type that does not exist. */
const WRONG = `module 'wrong' {
    type 'circle' extends 'spiral' {}
}
`;

/**
 * A `paths.env` whose `java` writes the DL files of its folder into one file, and its folder and its
 *   arguments into another one.
 */
const PATHS_ENV = 'java() { cat *.dl > "$EVOAL_HOME/read.txt" 2> /dev/null;'
                  + ' printf "%s\\n" "$PWD" "$@" > "$EVOAL_HOME/run.txt"; }\n';

const repository = resolve(import.meta.dirname, '../..');
const extensions = ['extensions/languages', 'extensions/workbench'].map(folder => join(repository, folder));
const root = realpathSync(mkdtempSync(join(tmpdir(), 'evoal-')));
try {
    write('one/circle.dl', CIRCLE);
    write('one/wrong.dl', WRONG);
    write('one/search.ol', '');
    write('one/model.mll', '');
    write('two/runs/search.ol', '');
    write('two/.vscode/settings.json', JSON.stringify({ 'evoal.search-path.main-file-directory': true }));
    write('three/wrong.dl', WRONG);
    write('home/bin/paths.env', PATHS_ENV);
    write('test.code-workspace', JSON.stringify({
        folders: [{ path: 'one' }, { path: 'two' }],
        settings: { 'evoal.home': join(root, 'home') }
    }));
    await writeJar('home/modules/shapes.jar', 'de/x/shapes.dl', SHAPES);

    const suite = join(root, 'suite.cjs');
    await build({
        bundle: true,
        entryPoints: [join(import.meta.dirname, 'suite.ts')],
        external: ['vscode'],
        format: 'cjs',
        outfile: suite,
        platform: 'node'
    });
    await runTests({
        version: VSCODE_VERSION,
        extensionDevelopmentPath: extensions,
        extensionTestsPath: suite,
        launchArgs: [join(root, 'test.code-workspace'), '--disable-extensions', `--user-data-dir=${join(root, 'user')}`]
    });
} finally {
    rmSync(root, { recursive: true, force: true });
}

/**
 * Writes a file below the temporary folder.
 */
function write(path: string, text: string): void {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
}

/**
 * Writes a jar with one file below the temporary folder.
 */
async function writeJar(path: string, entry: string, text: string): Promise<void> {
    const jar = new yazl.ZipFile();
    jar.addBuffer(Buffer.from(text), entry);
    jar.end();

    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    await pipeline(jar.outputStream, createWriteStream(file));
}
