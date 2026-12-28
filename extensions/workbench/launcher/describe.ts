/**
 * Writes what the launcher of an installation says about its options into `describe.json`:
 *   `npm run describe -- <folder of the installation>`. Then `npm run generate` updates the task type. A
 *   relative folder is relative to the folder in which npm was started, not to the one of the Workbench in
 *   which npm runs the script.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const folder = process.argv[2];
if(folder === undefined) {
    console.error('Usage: npm run describe -- <folder of an EvoAl installation>');
    process.exit(1);
}

// npm names the folder in which it was started
const startFolder = process.env.INIT_CWD ?? process.cwd();
const home = resolve(startFolder, folder);
const launcher = join(home, 'bin', 'evoal');
const description = execFileSync(launcher, ['run', '--describe'], {
    encoding: 'utf-8',
    env: { ...process.env, EVOAL_HOME: home }
});
const target = join(resolve(import.meta.dirname), 'describe.json');
writeFileSync(target, description);
console.log(`${target} has the options of ${launcher}.`);
