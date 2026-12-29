//@ts-check
/**
 * Bundles both entry points of the package for the browser, so that the build fails if one imports Node.
 *   The Workbench bundles them itself, the host entry into its extension and the webview entry into the
 *   script of its webview.
 */
import * as esbuild from 'esbuild';

await esbuild.build({
    entryPoints: { 'run-views': 'src/index.ts', webview: 'src/webview/index.ts' },
    outdir: 'out',
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    logLevel: 'warning'
});
