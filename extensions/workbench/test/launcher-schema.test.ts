import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, test } from 'vitest';

import type { LauncherDescription } from '@evoal/languages-api';

import {
    camelCaseOf,
    launcherOptionsOf,
    OPTIONS_MODULE,
    optionsModuleOf,
    taskDefinitionOf,
    type Additions
} from '../launcher/generator.ts';

/** The folder of the Workbench. */
const WORKBENCH = resolve(import.meta.dirname, '..');

/**
 * @returns The content of a file of the Workbench, as JSON or as text.
 */
function read(path: string): string {
    return readFileSync(join(WORKBENCH, path), 'utf-8');
}

const description = JSON.parse(read('launcher/describe.json')) as LauncherDescription;
const additions = JSON.parse(read('launcher/additions.json')) as Additions;

describe('given describe.json and additions.json', () => {
    test('package.json has the task type that they generate (npm run generate)', () => {
        // given
        const manifest = JSON.parse(read('package.json')) as { contributes: { taskDefinitions: unknown } };

        // when
        const generated = taskDefinitionOf(description, additions);

        // then
        expect(manifest.contributes.taskDefinitions).toEqual([generated]);
    });

    test('the table of options is the one that they generate (npm run generate)', () => {
        // when
        const generated = optionsModuleOf(description, additions);

        // then
        expect(read(OPTIONS_MODULE)).toBe(generated);
    });

    test('the task sets every option of evoal run but those that the Workbench sets itself', () => {
        // when
        const options = launcherOptionsOf(description, additions).map(option => option.name);

        // then
        const run = description.commands.find(command => command.name === 'run');
        const ofRun = description.options.filter(option => option.applications.some(application =>
            run?.applications.some(candidate => candidate.name === application)));
        const expected = ofRun.map(option => option.name).filter(name => !(name in additions.leftOut));
        expect(options).toEqual(expected);
    });
});

describe('given a launcher with an option that additions.json does not know', () => {
    test('the option takes text under its name in camel case', () => {
        // given
        const newer: LauncherDescription = {
            ...description,
            contract: '1.1',
            options: [...description.options, {
                name: '--checkpoint-folder', value: '<folder>', valueRequired: true, repeatable: false,
                applications: ['heuristic-search'], help: 'Writes checkpoints.'
            }]
        };

        // when
        const options = launcherOptionsOf(newer, additions);

        // then
        expect(options.at(-1)).toEqual({ name: '--checkpoint-folder', property: 'checkpointFolder', kind: 'text',
                                         repeatable: false });
    });

    test('an option of additions.json that the launcher does not have is an error', () => {
        // given
        const older: LauncherDescription = {
            ...description,
            options: description.options.filter(option => option.name !== '--seed')
        };

        // when, then
        expect(() => launcherOptionsOf(older, additions)).toThrow('additions.json names options that the launcher'
                                                                  + ' does not have: --seed.');
    });

    test('an option without a value is an error, since it cannot take text', () => {
        // given
        const newer: LauncherDescription = {
            ...description,
            options: [...description.options, {
                name: '--quiet', value: '', valueRequired: false, repeatable: false,
                applications: ['heuristic-search'], help: 'Prints less.'
            }]
        };

        // when, then
        expect(() => launcherOptionsOf(newer, additions)).toThrow('The option --quiet of the launcher takes no value,'
                                                                  + ' so it cannot become a property of text.');
    });

    test.each([['--file'], ['--debug'], ['--arguments']])('an option %s whose property is one of the task is an error',
                                                          name => {
        // given
        const newer: LauncherDescription = {
            ...description,
            options: [...description.options, {
                name, value: '<value>', valueRequired: true, repeatable: false,
                applications: ['heuristic-search'], help: ''
            }]
        };

        // when, then
        expect(() => launcherOptionsOf(newer, additions)).toThrow(`The property ${name.substring(2)} of the option`
                                                                  + ` ${name} of the launcher is taken already.`);
    });

    test('two options with the same property are an error', () => {
        // given
        const twice: Additions = {
            ...additions,
            options: { ...additions.options, '--threads': { property: 'runs', kind: 'positive-integer' } }
        };

        // when, then
        expect(() => launcherOptionsOf(description, twice)).toThrow('The property runs of the option --threads of'
                                                                    + ' the launcher is taken already.');
    });

    test('the description of additions.json replaces the help of the launcher', () => {
        // when
        const definition = taskDefinitionOf(description, additions);

        // then
        const { description: jvm } = definition.properties.jvm;
        expect(jvm).toMatch(/^The options of the Java virtual machine, one per entry/);
    });

    test.each([['--target-points', 'targetPoints'], ['--seed', 'seed'], ['--a-b-c', 'aBC']])(
        '%s is %s in camel case', (name, property) => {
            // when
            const found = camelCaseOf(name);

            // then
            expect(found).toBe(property);
        });
});
