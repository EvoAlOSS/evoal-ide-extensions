//@ts-check
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

// the grammars for the syntax highlighting
const languagePackage = dirname(fileURLToPath(import.meta.resolve('@evoal/language/package.json')));
cpSync(join(languagePackage, 'syntaxes'), 'syntaxes', { recursive: true });

const ctx = await esbuild.context({
    // Entry points for the vscode extension and the language server
    entryPoints: ['src/extension/main.ts', 'src/language/main.ts'],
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

if (watch) {
    await ctx.watch();
} else {
    const { metafile } = await ctx.rebuild();
    ctx.dispose();
    writeLicences(Object.keys(metafile.inputs));
}

/**
 * Writes the licence and notice texts of each npm package in the bundles to `out/licenses`, as core
 * does for its language server. EvoAl's own packages have the licence of the extension.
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
