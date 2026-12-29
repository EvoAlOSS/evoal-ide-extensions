//@ts-check
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as esbuild from 'esbuild';

const watch = process.argv.includes('--watch');
const minify = process.argv.includes('--minify');

const success = watch ? 'Watch build succeeded' : 'Build succeeded';

function getTime() {
    const date = new Date();
    return `[${`${padZeroes(date.getHours())}:${padZeroes(date.getMinutes())}:${padZeroes(date.getSeconds())}`}] `;
}

function padZeroes(i) {
    return i.toString().padStart(2, '0');
}

const plugins = [{
    name: 'watch-plugin',
    setup(build) {
        build.onEnd(result => {
            if (result.errors.length === 0) {
                console.log(getTime() + success);
            }
        });
    },
}];

const ctx = await esbuild.context({
    // the entry point of the extension
    entryPoints: ['src/extension/main.ts'],
    // keeps the folder of the entry point, as in `main` of `package.json`
    outbase: 'src',
    outdir: 'out',
    bundle: true,
    // the version of Node in VS Code 1.116
    target: 'node22',
    // VSCode's extension host is still using cjs, so we need to transform the code
    format: 'cjs',
    // To prevent confusing node, we explicitly use the `.cjs` extension
    outExtension: {
        '.js': '.cjs'
    },
    loader: { '.ts': 'ts' },
    external: ['vscode'],
    platform: 'node',
    sourcemap: !minify,
    minify,
    metafile: true,
    plugins
});

// the script of the webview of a run, for the browser, so that the build fails if it imports Node. It is
// always minified, since ECharts would be several times larger, and has no source map, which the package
// would carry.
const webviewCtx = await esbuild.context({
    entryPoints: ['src/views/webview/main.ts'],
    outfile: 'out/webview/main.js',
    bundle: true,
    // the Chromium of VS Code 1.116
    target: 'es2022',
    format: 'iife',
    platform: 'browser',
    minify: true,
    legalComments: 'none',
    metafile: true,
    plugins
});

if (watch) {
    await Promise.all([ctx.watch(), webviewCtx.watch()]);
} else {
    const [extension, webview] = await Promise.all([ctx.rebuild(), webviewCtx.rebuild()]);
    await Promise.all([ctx.dispose(), webviewCtx.dispose()]);
    writeLicences([...Object.keys(extension.metafile.inputs), ...Object.keys(webview.metafile.inputs)]);
}

/**
 * Writes the licence and notice texts of each npm package in the bundles of the extension and of the webview
 * to `out/licenses`, as core does for its language server, e.g. those of ECharts and its zrender. EvoAl's own
 * packages have the licence of the extension.
 *
 * @param {string[]} inputs The paths of the bundled files.
 * @throws Error If a package has no licence file.
 */
function writeLicences(inputs) {
    const packageFolder = /^.*node_modules\/(@[^/]+\/)?[^/]+/;
    const folders = new Set(inputs.flatMap(input => packageFolder.exec(input)?.[0] ?? []));
    rmSync('out/licenses', { recursive: true, force: true });
    for (const folder of folders) {
        const { name, version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf-8'));
        if (name.startsWith('@evoal/')) {
            continue;
        }

        const files = readdirSync(folder).filter(file => /^(licen[cs]e|copying|notice|thirdpartynotices)([.-].*)?$/i.test(file));
        if (files.length === 0) {
            throw new Error(`The package ${name} ${version} has no licence file.`);
        }

        const texts = files.map(file => readFileSync(join(folder, file), 'utf-8').trim());
        const target = join('out/licenses', `${name}-${version}.txt`);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, [`Package: ${name}\nVersion: ${version}\nLicence: ${license}`, ...texts].join('\n\n') + '\n');
    }
}
