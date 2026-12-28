/**
 * Writes the task type `evoal` into `package.json` and the table of the options of the launcher, from
 *   `describe.json` and `additions.json`: `npm run generate`. Run it after `npm run describe`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { LauncherDescription } from '@evoal/languages-api';

import { OPTIONS_MODULE, optionsModuleOf, taskDefinitionOf, type Additions } from './generator.ts';

const workbench = resolve(import.meta.dirname, '..');

/**
 * @returns The JSON of a file of the Workbench.
 */
function read(path: string): unknown {
    const file = join(workbench, path);
    const text = readFileSync(file, 'utf-8');
    return JSON.parse(text);
}

const description = read('launcher/describe.json') as LauncherDescription;
const additions = read('launcher/additions.json') as Additions;

const manifest = read('package.json') as { contributes: Record<string, unknown> };
const taskDefinition = taskDefinitionOf(description, additions);
manifest.contributes.taskDefinitions = [taskDefinition];
const manifestText = JSON.stringify(manifest, null, 4);
writeFileSync(join(workbench, 'package.json'), `${manifestText}\n`);
const optionsModule = optionsModuleOf(description, additions);
writeFileSync(join(workbench, OPTIONS_MODULE), optionsModule);
console.log(`The task type and ${OPTIONS_MODULE} follow the launcher of contract ${description.contract}.`);
