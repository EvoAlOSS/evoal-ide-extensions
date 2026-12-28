import { delimiter, join, resolve } from 'node:path';

import { describe, expect, test } from 'vitest';

import {
    runRequestOf,
    ScriptBuilder,
    wrongFileMessageOf,
    type RunCommand,
    type RunCommandId,
    type RunSettings,
    type SurrogateFiles
} from '../src/runs/script-builder.ts';

/** The folder of the extension, with the run script. */
const EXTENSION = resolve(import.meta.dirname, '..');

/** The installation of EvoAl, with a space in its path. */
const HOME = '/opt/evoal 2027';

/** The data file that "Set Surrogate Folder" chose. */
const SURROGATE: SurrogateFiles = { dataFile: '/s/points.json' };

/** The arguments of every run in the workspace folder `/ws/one`, after the arguments of its kind. */
const COMMON = ['-Bcore:logging=ERROR', searchPath('/ws/one')];

/**
 * @param settings The settings that differ from those of a file in the workspace folder `/ws/one`.
 * @returns A builder for the file.
 */
function builderOf(settings: Partial<RunSettings> = {}, surrogate: SurrogateFiles = {}): ScriptBuilder {
    return new ScriptBuilder(EXTENSION, {
        installation: { kind: 'local', home: HOME },
        searchPath: ['/ws/one'],
        startFolder: '/ws/one',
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
        const builder = builderOf({}, SURROGATE);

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
        const builder = builderOf({ evaluations: undefined });

        // when
        const command = commandOf('evoal.runEval', file, builder);

        // then
        expect(command.arguments).toContain('-Boptimisation:evaluation-iterations=10');
    });

    test('the debugger waits on its port only with evoal.debug, and a debugger variable of VS Code is removed', () => {
        // given
        const debuggingBuilder = builderOf({ debug: true });

        // when
        const normal = commandOf('evoal.runEval', file);
        const debugged = commandOf('evoal.runEval', file, debuggingBuilder);

        // then
        expect(normal.environment).toEqual({ EVOAL_DEBUG: undefined });
        expect(normal.debugPort).toBeUndefined();
        expect(debugged.environment).toEqual({ EVOAL_DEBUG: 'true' });
        expect(debugged.debugPort).toBe(1044);
    });

    test('the run uses the search path, the folder of the data file and the folder of the run script', () => {
        // given
        const builder = builderOf({}, SURROGATE);

        // when
        const command = commandOf('evoal.runAlg', file, builder);

        // then
        expect(command.folders).toEqual(['/ws/one', '/s', EXTENSION]);
    });

    test('the request starts the run script in the start folder', () => {
        // given
        const command = commandOf('evoal.runAlg', file, builderOf({ debug: true }));

        // when
        const request = runRequestOf(command);

        // then
        expect(request).toEqual({
            program: join(EXTENSION, 'bland_script.sh'),
            arguments: command.arguments,
            folder: '/ws/one',
            environment: { EVOAL_DEBUG: 'true' },
            folders: ['/ws/one', EXTENSION],
            debugPort: 1044
        });
    });
});

describe('given an .mll file', () => {
    const file = '/ws/one/model.mll';

    test('Run trains the surrogate without the chosen data file', () => {
        // given
        const builder = builderOf({}, SURROGATE);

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

describe('given the run settings of EvoAl Languages', () => {
    const file = '/ws/two/problems/search.ol';

    test('a run starts in their start folder with their search path', () => {
        // given
        const builder = builderOf({ searchPath: ['/ws/two/problems', '/ws/two'], startFolder: '/ws/two/problems' });

        // when
        const command = commandOf('evoal.runEval', file, builder);

        // then
        const [folder, ...others] = command.arguments;
        expect(folder).toBe('/ws/two/problems');
        expect(others).toContain(searchPath('/ws/two/problems', '/ws/two'));
    });

    test('a run without folders in the search path has no argument for it', () => {
        // given
        const builder = builderOf({ searchPath: [], startFolder: '/elsewhere' });

        // when
        const command = commandOf('evoal.runEval', '/elsewhere/search.ol', builder);

        // then
        const searchPaths = command.arguments.filter(argument => argument.startsWith('-Bcore:search-path='));
        expect(command.arguments[0]).toBe('/elsewhere');
        expect(searchPaths).toEqual([]);
    });
});
