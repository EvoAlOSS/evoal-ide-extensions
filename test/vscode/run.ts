/**
 * Tests the built extensions EvoAl Languages and EvoAl Workbench together in VS Code: creates a
 *   workspace of two folders with the memory model of a finished run, an installation of EvoAl with one
 *   small jar, a language server and a memory model that its launcher writes, and an
 *   installation without a language server, one whose server does not start and a folder that is no
 *   installation in a temporary folder, and a fake Docker whose images are these installations
 *   (`fake-docker.ts`), downloads VS Code into `.vscode-test/` if it is not there, and runs `suite.ts`
 *   in it.
 *
 * Usage: node test/vscode/run.ts   (at the root, after `npm run build`, needs a screen, e.g. the one of
 *   `xvfb-run`)
 */
import {
    chmodSync,
    copyFileSync,
    cpSync,
    createWriteStream,
    mkdirSync,
    mkdtempSync,
    realpathSync,
    rmSync,
    writeFileSync
} from 'node:fs';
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

/** A `paths.env`, which every release has, also those before the launcher. */
const PATHS_ENV = '# the paths of the installation\n';

/**
 * The name of an OL file with characters that URIs encode and that glob patterns use, as a user may name a
 *   file, which `suite.ts` also knows.
 */
const ODD_NAME = 'odd [1]{a,b} #2 50%';

/**
 * The launcher `bin/evoal`: `run --describe` prints the description of the Workbench's launcher, a run
 *   writes the DL files of its folder into one file and its folder and its arguments into another one, and
 *   a run with `-Bsleep` waits, as a long run does, until it is stopped. A run with `-Bmemory-model` writes
 *   the memory model of `home/memory-model` file by file into `<output>/<name of the file>/memory-model`, as
 *   the writer does through `.incomplete`, and one with `-Bmemory-model-sleep` writes its description and
 *   waits. `exec` hands the process over, as the launcher does to Java.
 */
const LAUNCHER = `#!/bin/sh
home="$(cd "$(dirname "$0")/.." && pwd)"
if [ "$1" = run ] && [ "$2" = --describe ]; then
  exec cat "$home/describe.json"
fi
cat *.dl > "$home/read.txt" 2> /dev/null
printf "%s\\n" "$PWD" "$@" > "$home/run.txt"
output=
for argument in "$@"; do
  case "$argument" in --output=*) output="\${argument#--output=}" ;; esac
done
publish() {
  cp "$home/memory-model/$1" "$folder/.incomplete/$1" && mv "$folder/.incomplete/$1" "$folder/$1"
}
for argument in "$@"; do
  [ "$argument" = -Bsleep ] && exec sleep 60
  if [ "$argument" = -Bmemory-model ] || [ "$argument" = -Bmemory-model-sleep ]; then
    folder="$output/$(basename "$2" .ol)/memory-model"
    rm -rf "$folder"
    mkdir -p "$folder/.incomplete"
    publish execution-information.json
    [ "$argument" = -Bmemory-model-sleep ] && exec sleep 60
    n=0
    while [ -f "$home/memory-model/iteration-$n.json" ]; do
      sleep 0.1
      publish "iteration-$n.json"
      n=$((n + 1))
    done
    publish execution-finished.json
    rmdir "$folder/.incomplete"
  fi
done
exit 0
`;

/** A task of `tasks.json` with a variable and options. */
const TASKS = {
    version: '2.0.0',
    tasks: [{ type: 'evoal', label: 'search with a seed', file: '${workspaceFolder}/search.ol', output: 'output',
              seed: '8964123456789012345', threads: 2 },
            { type: 'evoal', label: 'long search', file: 'search.ol', output: 'output', arguments: ['-Bsleep'] },
            { type: 'evoal', label: 'search with a memory model', file: 'search.ol', output: 'output',
              arguments: ['-Bmemory-model'] },
            { type: 'evoal', label: 'long search with a memory model', file: 'search.ol', output: 'output',
              arguments: ['-Bmemory-model-sleep'] },
            { type: 'evoal', label: 'search with an odd name', file: `${ODD_NAME}.ol`, output: 'output',
              arguments: ['-Bmemory-model'] }]
};

/**
 * The Node.js of the installation: a script that notes each start of the language server and runs it
 *   with the Node.js of the tests. `exec` keeps Node's ipc channel to the language client.
 */
const NODE_SCRIPT = `#!/bin/sh
echo "$@" >> "$(dirname "$0")/../../server-started.txt"
exec "${process.execPath}" "$@"
`;

const repository = resolve(import.meta.dirname, '../..');
const extensions = ['extensions/languages', 'extensions/workbench'].map(folder => join(repository, folder));
const root = realpathSync(mkdtempSync(join(tmpdir(), 'evoal-')));
try {
    write('one/circle.dl', CIRCLE);
    write('one/wrong.dl', WRONG);
    write('one/search.ol', '');
    write(`one/${ODD_NAME}.ol`, '');
    write('one/model.mll', '');
    write('two/runs/search.ol', '');
    write('outside/search.ol', '');
    write('two/.vscode/settings.json', JSON.stringify({ 'evoal.search-path.main-file-directory': true }));
    write('three/wrong.dl', WRONG);
    write('one/.vscode/tasks.json', JSON.stringify(TASKS));
    write('home/bin/paths.env', PATHS_ENV);
    write('home/bin/evoal', LAUNCHER);
    chmodSync(join(root, 'home/bin/evoal'), 0o755);
    copyFileSync(join(repository, 'extensions/workbench/launcher/describe.json'), join(root, 'home/describe.json'));
    write('home/node/bin/node', NODE_SCRIPT);
    chmodSync(join(root, 'home/node/bin/node'), 0o755);
    mkdirSync(join(root, 'home/language-server'));
    const bundledServer = join(repository, 'extensions/languages/out/language/main.cjs');
    copyFileSync(bundledServer, join(root, 'home/language-server/main.cjs'));
    write('no server/bin/paths.env', PATHS_ENV);
    // an installation whose Node.js gives its version but does not start the server
    write('broken node/bin/paths.env', PATHS_ENV);
    write('broken node/node/bin/node', '#!/bin/sh\n[ "$1" = --version ] && echo v26.15.0\n');
    mkdirSync(join(root, 'not evoal'));
    chmodSync(join(root, 'broken node/node/bin/node'), 0o755);
    mkdirSync(join(root, 'broken node/language-server'));
    copyFileSync(bundledServer, join(root, 'broken node/language-server/main.cjs'));
    write('test.code-workspace', JSON.stringify({
        folders: [{ path: 'one' }, { path: 'two' }],
        settings: { 'evoal.home': join(root, 'home') }
    }));
    await writeJar('home/modules/shapes.jar', 'de/x/shapes.dl', SHAPES);
    await writeJar('no server/modules/shapes.jar', 'de/x/shapes.dl', SHAPES);
    mkdirSync(join(root, 'shared'));
    // a finished run for "Open Run" and the memory model that the fake launcher writes
    const memoryModel = join(repository, 'packages/run-views/test/fixtures/statistics-output/memory-model');
    cpSync(memoryModel, join(root, 'one/results/fixture/memory-model'), { recursive: true });
    cpSync(memoryModel, join(root, `one/odd results/${ODD_NAME}/memory-model`), { recursive: true });
    cpSync(memoryModel, join(root, 'home/memory-model'), { recursive: true });
    await writeFakeDocker();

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
 * Writes the fake Docker `fake-docker` and its images below the temporary folder: `evoal-fake:nightly` is
 *   the installation `home`, `evoal-fake:old` the same as EvoAl 2026.4.0.
 */
async function writeFakeDocker(): Promise<void> {
    const script = join(root, 'fake-docker.cjs');
    await build({
        bundle: true,
        entryPoints: [join(import.meta.dirname, 'fake-docker.ts')],
        format: 'cjs',
        outfile: script,
        platform: 'node'
    });
    const home = join(root, 'home');
    write('docker/images.json', JSON.stringify({
        'evoal-fake:nightly': { home, version: 'nightly' },
        'evoal-fake:old': { home, version: '2026.4.0' }
    }));
    write('fake-docker', `#!/bin/sh\nexec "${process.execPath}" "${script}" "${join(root, 'docker')}" "$@"\n`);
    chmodSync(join(root, 'fake-docker'), 0o755);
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
