import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, test } from 'vitest';

import { COMMANDS, missingCommandsOf } from '../src/runs/commands.ts';
import { RUN_COMMANDS, runs, type RunCommandId } from '../src/runs/script-builder.ts';

/** The contributions of the extension in `package.json` that the run commands need. */
interface Contributions {
    readonly commands: readonly { readonly command: string; readonly title: string }[];
    readonly menus: Readonly<Record<string, readonly { readonly command: string; readonly when?: string }[]>>;
}

/** The menus that offer a run command only for the files that it runs. */
const MENUS = ['commandPalette', 'explorer/context'];

/**
 * @returns The contributions of `package.json`.
 */
function contributionsOf(): Contributions {
    const path = join(resolve(import.meta.dirname, '..'), 'package.json');
    const text = readFileSync(path, 'utf8');
    const manifest = JSON.parse(text) as { readonly contributes?: Contributions };
    if(manifest.contributes === undefined) {
        throw new Error(`${path} has no contributes.`);
    }

    return manifest.contributes;
}

const commandIds = Object.keys(RUN_COMMANDS) as RunCommandId[];

describe('given the run commands and package.json', () => {
    test('package.json contributes the commands that the Workbench registers, also without the API', () => {
        // given
        const contributions = contributionsOf();

        // when
        const contributed = contributions.commands.map(command => command.command);

        // then
        expect(contributed).toEqual(COMMANDS);
    });

    test.each(commandIds)('the title of %s is the same', command => {
        // given
        const contributions = contributionsOf();

        // when
        const contributed = contributions.commands.find(candidate => candidate.command === command);

        // then
        expect(contributed?.title).toBe(RUN_COMMANDS[command].title);
    });

    test.each(commandIds.flatMap(command => MENUS.map(menu => [command, menu])))(
        'the condition of %s in %s lists its extensions', (command, menu) => {
            // given
            const contributions = contributionsOf();
            const extensions = RUN_COMMANDS[command as RunCommandId].extensions;
            const alternatives = extensions.map(extension => `resourceExtname == ${extension}`);

            // when
            const item = contributions.menus[menu].find(candidate => candidate.command === command);

            // then
            expect(item?.when).toBe(`resourceScheme == file && (${alternatives.join(' || ')})`);
        });
});

describe('given the commands that VS Code knows', () => {
    test('the Workbench registers its commands if no other extension has them', () => {
        // given
        const registered = ['workbench.action.files.save'];

        // when
        const missing = missingCommandsOf(registered);

        // then
        expect(missing).toEqual(COMMANDS);
    });

    test('the Workbench registers none of them beside EvoAl Languages 0.9.56, which still has them', () => {
        // given
        const registered = ['workbench.action.files.save', ...COMMANDS];

        // when
        const missing = missingCommandsOf(registered);

        // then
        expect(missing).toEqual([]);
    });
});

describe('given a file name', () => {
    test.each([
        ['evoal.runAlg', 'search.ol', true],
        ['evoal.runAlg', 'model.mll', true],
        ['evoal.runAlg', 'data.generator', true],
        ['evoal.runAlg', 'types.dl', false],
        ['evoal.runAlg', 'Search.OL', false],
        ['evoal.runAlg', 'search.opt', false],
        ['evoal.runEval', 'search.ol', true],
        ['evoal.runEval', 'model.mll', false]
    ] as const)('%s runs %s: %s', (command, fileName, expected) => {
        // given
        const filePath = join('/ws', fileName);

        // when
        const isRun = runs(command, filePath);

        // then
        expect(isRun).toBe(expected);
    });
});
