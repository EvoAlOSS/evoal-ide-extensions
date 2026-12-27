//@ts-check
/**
 * Bundles the package for the browser, so that the build fails if it imports Node. The bundle is not
 *   used yet: W8 builds the views on it.
 */
import * as esbuild from 'esbuild';

await esbuild.build({
    entryPoints: ['src/index.ts'],
    outfile: 'out/run-views.js',
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    logLevel: 'warning'
});
