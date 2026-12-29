import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, test } from 'vitest';

import { COMMANDS, missingCommandsOf } from '../src/runs/commands.ts';
import { OPEN_RUN } from '../src/views/view-ids.ts';
import {
    outsideWorkspaceMessageOf,
    RUN_COMMANDS,
    runs,
    settingsOfTask,
    taskFileOf,
    wrongFileMessageOf,
    type RunCommandId
} from '../src/runs/run-commands.ts';

/** The contributions of the extension in `package.json` that the run commands need. */
interface Contributions {
    readonly commands: readonly { readonly command: string; readonly title: string }[];
    readonly menus: Readonly<Record<string, readonly { readonly command: string; readonly when?: string }[]>>;
}

/** The menus that offer a run command only for the files that it runs: the palette and the run button. */
const MENUS = ['commandPalette', 'editor/title/run'];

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
    test('package.json contributes the run commands, which work also without the API, and Open Run', () => {
        // given
        const contributions = contributionsOf();

        // when
        const contributed = contributions.commands.map(command => command.command);

        // then
        expect(contributed).toEqual([...COMMANDS, OPEN_RUN]);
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

describe('given the menus of package.json', () => {
    test('the explorer offers no run command, since the run button of the editor runs its file, only Open Run', () => {
        // given
        const contributions = contributionsOf();

        // when
        const explorer = contributions.menus['explorer/context'].map(item => item.command);

        // then
        expect(explorer).toEqual([OPEN_RUN]);
    });
});

describe('given a file that a command does not run', () => {
    test.each([
        ['evoal.runAlg', undefined, 'Run needs an .ol, .mll or .generator file on the disk. Open one.'],
        ['evoal.runEval', 'model.mll', 'Run Evaluations needs an .ol file, not model.mll. Open one.']
    ] as const)('%s for %s says which files it runs', (command, fileName, message) => {
        // when
        const found = wrongFileMessageOf(command, fileName);

        // then
        expect(found).toBe(message);
    });
});

describe('given a file that no workspace folder contains', () => {
    test('a command says to open the folder of the file', () => {
        // when
        const message = outsideWorkspaceMessageOf('evoal.runAlg', 'search.ol');

        // then
        expect(message).toBe('Run runs only files of a workspace folder, and no workspace folder contains'
                             + ' search.ol. Open the folder of the file, e.g. with File > Open Folder, then run it'
                             + ' again.');
    });
});

describe('given a file of a workspace folder', () => {
    test('the task names it relative to the workspace folder, with / between its parts', () => {
        // given
        const workspaceFolder = join('/ws', 'project');
        const file = join(workspaceFolder, 'problems', 'search.ol');

        // when
        const taskFile = taskFileOf(workspaceFolder, file);

        // then
        expect(taskFile).toBe('problems/search.ol');
    });
});

describe('given the settings of a command', () => {
    test('the task of Run Evaluations names the settings of its properties', () => {
        // when
        const settings = settingsOfTask('evoal.runEval', { logging: 'ERROR', debug: true });

        // then
        expect([...settings]).toEqual([['runs', 'evoal.evaluations'], ['logging', 'evoal.logging'],
                                       ['debug', 'evoal.debug']]);
    });

    test('an offered task of Run takes no property from a setting', () => {
        // when
        const settings = settingsOfTask('evoal.runAlg');

        // then
        expect(settings.size).toBe(0);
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
