import { homedir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

import { describe, expect, test } from 'vitest';

import { searchPathSettingsOf } from '@evoal/language-node';

import {
    ScriptBuilder,
    wrongFileMessageOf,
    type RunCommand,
    type RunCommandId,
    type RunSettings,
    type SurrogateFiles
} from '../src/script-builder.ts';

/** The folder of the extension, with the run script. */
const EXTENSION = resolve(import.meta.dirname, '..');

/** The installation of EvoAl, with a space in its path. */
const HOME = '/opt/evoal 2027';

/** The data file that "Set Surrogate Folder" chose. */
const SURROGATE: SurrogateFiles = { dataFile: '/s/points.json' };

/** The arguments of every run in the workspace folder `/ws/one`, after the arguments of its kind. */
const COMMON = ['-Bcore:logging=ERROR', searchPath('/ws/one')];

/**
 * @param values The values of `evoal.search-path.folders`, `.ignore-root` and `.main-file-directory`.
 * @returns A builder for a workspace of the two folders `/ws/one` and `/ws/two`.
 */
function builderOf(values: readonly unknown[] = [],
                   settings: Partial<RunSettings> = {},
                   surrogate: SurrogateFiles = {}): ScriptBuilder {
    const searchPathSettings = searchPathSettingsOf([HOME, ...values]);

    return new ScriptBuilder(EXTENSION, {
        home: HOME,
        searchPath: searchPathSettings,
        workspaceFolders: ['/ws/one', '/ws/two'],
        logging: 'ERROR',
        debug: false,
        evaluations: 3,
        ...settings
    }, surrogate);
}

/**
 * @returns The argument for the search path of these folders.
 */
function searchPath(...folders: readonly string[]): string {
    const joinedFolders = folders.join(delimiter);

    return `-Bcore:search-path=${joinedFolders}`;
}

/**
 * @returns The call of the command for the file, which the test expects to exist.
 */
function commandOf(command: RunCommandId, file: string, builder: ScriptBuilder = builderOf()): RunCommand {
    const built = builder.build(command, file);
    expect(built).toBeDefined();

    return built!;
}

describe('given an .ol file', () => {
    const file = '/ws/one/search.ol';

    test('Run starts a search in the workspace folder', () => {
        // when
        const command = commandOf('evoal.runAlg', file);

        // then
        const script = join(EXTENSION, 'bland_script.sh');
        expect(command.script).toBe(script);
        expect(command.arguments).toEqual([
            '/ws/one',
            '-Bcore:main=heuristic-search',
            '-Boptimisation:optimisation-configuration-file=/ws/one/search.ol',
            '-Boptimisation:evaluation-output-folder=output',
            ...COMMON
        ]);
    });

    test('Run passes the chosen data file', () => {
        // given
        const builder = builderOf([], {}, SURROGATE);

        // when
        const command = commandOf('evoal.runAlg', file, builder);

        // then
        expect(command.arguments).toContain('-Bsurrogate:training-data-file=/s/points.json');
    });

    test('Run Evaluations repeats the search as often as evoal.evaluations says', () => {
        // when
        const command = commandOf('evoal.runEval', file);

        // then
        expect(command.arguments).toEqual([
            '/ws/one',
            '-Bcore:main=heuristic-search-evaluation',
            '-Boptimisation:optimisation-configuration-file=/ws/one/search.ol',
            '-Boptimisation:evaluation-iterations=3',
            '-Boptimisation:evaluation-output-folder=output',
            ...COMMON
        ]);
    });

    test('Run Evaluations repeats the search ten times without evoal.evaluations', () => {
        // given
        const builder = builderOf([], { evaluations: undefined });

        // when
        const command = commandOf('evoal.runEval', file, builder);

        // then
        expect(command.arguments).toContain('-Boptimisation:evaluation-iterations=10');
    });

    test('the environment names the installation, and the debugger only with evoal.debug', () => {
        // given
        const debuggingBuilder = builderOf([], { debug: true });

        // when
        const normal = commandOf('evoal.runEval', file);
        const debugged = commandOf('evoal.runEval', file, debuggingBuilder);

        // then
        expect(normal.environment.EVOAL_HOME).toBe(HOME);
        expect(normal.environment).not.toHaveProperty('EVOAL_DEBUG');
        expect(debugged.environment.EVOAL_DEBUG).toBe('true');
    });
});

describe('given an .mll file', () => {
    const file = '/ws/one/model.mll';

    test('Run trains the surrogate without the chosen data file', () => {
        // given
        const builder = builderOf([], {}, SURROGATE);

        // when
        const command = commandOf('evoal.runAlg', file, builder);

        // then
        expect(command.arguments).toEqual([
            '/ws/one',
            '-Bcore:main=surrogate-training',
            '-Bsurrogate:configuration-file=/ws/one/model.mll',
            ...COMMON
        ]);
    });

    test('Run Evaluations does not run it', () => {
        // when
        const command = builderOf().build('evoal.runEval', file);

        // then
        expect(command).toBeUndefined();
    });
});

describe('given a .generator file', () => {
    const file = '/ws/one/data.generator';

    test('Run starts the pipeline', () => {
        // when
        const command = commandOf('evoal.runAlg', file);

        // then
        expect(command.arguments).toEqual([
            '/ws/one',
            '-Bcore:main=de.evoal.pipeline.pipeline-runner',
            '-Bpipeline:configuration-file=/ws/one/data.generator',
            ...COMMON
        ]);
    });

    test('Run Evaluations does not run it', () => {
        // when
        const command = builderOf().build('evoal.runEval', file);

        // then
        expect(command).toBeUndefined();
    });
});

describe('given a .ddl file', () => {
    test.each([['evoal.runAlg' as const], ['evoal.runEval' as const]])('%s does not run it', id => {
        // when
        const command = builderOf().build(id, '/ws/one/search.ddl');

        // then
        expect(command).toBeUndefined();
    });
});

describe('given a file that a command does not run', () => {
    test('the message names the files of the command and the file', () => {
        // when
        const message = wrongFileMessageOf('evoal.runEval', 'model.mll');

        // then
        expect(message).toBe('Run Evaluations needs an .ol file, not model.mll.'
                             + ' Open one or choose it in the explorer.');
    });

    test('the message without a file on the disk says what to do', () => {
        // when
        const message = wrongFileMessageOf('evoal.runAlg', undefined);

        // then
        expect(message).toBe('Run needs an .ol, .mll or .generator file on the disk.'
                             + ' Open one or choose it in the explorer.');
    });
});

describe('given the settings of the search path', () => {
    const file = '/ws/two/problems/search.ol';

    /**
     * @returns The folder in which the run of the file starts and its search path.
     */
    function foldersOf(builder: ScriptBuilder, path: string = file): readonly string[] {
        const command = commandOf('evoal.runEval', path, builder);
        const [folder, ...others] = command.arguments;
        const searchPaths = others.filter(argument => argument.startsWith('-Bcore:search-path='));

        return [folder, ...searchPaths];
    }

    test('a run starts in the workspace folder that contains the file, which is its search path', () => {
        // given
        const builder = builderOf();

        // when
        const folders = foldersOf(builder);

        // then
        const expected = ['/ws/two', searchPath('/ws/two')];
        expect(folders).toEqual(expected);
    });

    test('a run starts in the folder of the file if main-file-directory is on', () => {
        // given
        const builder = builderOf([[], false, true]);

        // when
        const folders = foldersOf(builder);

        // then
        const expected = ['/ws/two/problems', searchPath('/ws/two/problems', '/ws/two')];
        expect(folders).toEqual(expected);
    });

    test('the search path contains the folders of the settings, also in the home folder', () => {
        // given
        const builder = builderOf([['shared', ' ~/dl ', '~name', '/opt/dl']]);

        // when
        const folders = foldersOf(builder);

        // then
        const home = homedir();
        const dl = join(home, 'dl');
        const expected = ['/ws/two', searchPath('/ws/two', '/ws/two/shared', dl, '/ws/two/~name', '/opt/dl')];
        expect(folders).toEqual(expected);
    });

    test('a run starts in the workspace folder also if ignore-root is on, only the search path leaves it out', () => {
        // given
        const builder = builderOf([['shared'], true]);

        // when
        const folders = foldersOf(builder);

        // then
        const expected = ['/ws/two', searchPath('/ws/two/shared')];
        expect(folders).toEqual(expected);
    });

    test('a run starts in the folder of the file without a workspace folder, with only absolute folders', () => {
        // given
        const withoutFolders = builderOf([['shared', '/opt/dl']], { workspaceFolders: [] });

        // when
        const folders = foldersOf(withoutFolders);
        const builder = builderOf();
        const elsewhere = foldersOf(builder, '/elsewhere/search.ol');

        // then
        const expected = ['/ws/two/problems', searchPath('/opt/dl')];
        expect(folders).toEqual(expected);
        expect(elsewhere).toEqual(['/elsewhere']);
    });
});
