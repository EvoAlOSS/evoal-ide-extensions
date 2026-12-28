import { describe, expect, test } from 'vitest';

import type { LauncherDescription, RunInstallation } from '@evoal/languages-api';

import { launcherCallOf, launcherProblemOf, type LauncherCall } from '../src/runs/launcher-arguments.ts';
import { LAUNCHER_OPTIONS } from '../src/runs/launcher-options.generated.ts';
import { runDefinitionOf } from '../src/runs/run-commands.ts';

/** The folder in which the runs start, with a space. */
const START = '/ws/my project';

/** The file that runs. */
const FILE = '/ws/my project/problems/search.ol';

/** The search path of the runs, from EvoAl Languages. */
const SEARCH_PATH = ['/ws/my project', '/ws/shared'];

/** The installation of the runs. */
const LOCAL: RunInstallation = { kind: 'local', home: '/opt/evoal' };

/** The settings from which the commands take properties of their tasks. */
const SETTINGS = new Map([['runs', 'evoal.evaluations'], ['logging', 'evoal.logging'], ['debug', 'evoal.debug']]);

/**
 * @returns The call of the task, which the test expects to have no problem.
 */
function callOf(definition: Record<string, unknown>, searchPath: readonly string[] = SEARCH_PATH): LauncherCall {
    const call = launcherCallOf({ type: 'evoal', file: FILE, ...definition }, FILE, searchPath, START);
    expect(call).not.toHaveProperty('problem');

    return call as LauncherCall;
}

/**
 * @param settings The settings from which a command took properties of the task.
 * @returns The problem of the task.
 */
function problemOf(definition: Record<string, unknown>,
                   settings: ReadonlyMap<string, string> = new Map()): string | undefined {
    const call = launcherCallOf({ type: 'evoal', file: FILE, ...definition }, FILE, SEARCH_PATH, START, settings);
    return 'problem' in call ? call.problem : undefined;
}

/**
 * @returns A description of the launcher with the options of the Workbench, `--search-path` and `--jdwp`.
 */
function descriptionOf(contract: string, without: readonly string[] = []): LauncherDescription {
    const names = [...LAUNCHER_OPTIONS.map(option => option.name), '--search-path', '--jdwp'];
    const options = names.filter(name => !without.includes(name)).map(name => ({
        name, value: '<value>', valueRequired: true, repeatable: false, applications: [], help: ''
    }));

    return { contract, commands: [], options };
}

describe('given a task', () => {
    test('the file comes first, then the options in the order of the launcher and the search path', () => {
        // when
        const call = callOf({ threads: 4, output: 'output', seed: 42 });

        // then
        expect(call.arguments).toEqual([
            FILE, '--output=output', '--seed=42', '--threads=4',
            '--search-path=/ws/my project', '--search-path=/ws/shared'
        ]);
    });

    test('every option of the launcher has a property', () => {
        // when
        const call = callOf({
            output: 'out', runs: 30, targetPoints: 'targets.json', trainingData: '/data/train.csv', seed: '7',
            threads: 2, logging: 'TRACE', jvm: ['-Xmx4g', '-Dname=a b']
        }, []);

        // then
        expect(call.arguments).toEqual([
            FILE, '--output=out', '--runs=30', '--target-points=targets.json', '--training-data=/data/train.csv',
            '--seed=7', '--threads=2', '--logging=TRACE', '--jvm=-Xmx4g', '--jvm=-Dname=a b'
        ]);
        expect(call.options).toEqual(['--output', '--runs', '--target-points', '--training-data', '--seed',
                                      '--threads', '--logging', '--jvm']);
    });

    test('the -B arguments go after --, and debug only says that the run waits', () => {
        // when
        const call = callOf({ debug: true, arguments: ['-Bcore:override=a.b=1'] });

        // then
        expect(call.applicationArguments).toEqual(['-Bcore:override=a.b=1']);
        expect(call.debug).toBe(true);
        expect(call.arguments).not.toContain('--jdwp');
        expect(call.options).toContain('--jdwp');
    });

    test('the folders are the search path, the folders of the files and the output, against the start folder', () => {
        // when
        const call = callOf({ output: 'results/run 1', trainingData: '../data/train.csv', targetPoints: '/t/p.json' });

        // then
        expect(call.folders).toEqual([
            { path: '/ws/my project' },
            { path: '/ws/shared' },
            { path: '/ws/my project/problems', source: 'the property file of the task' },
            { path: '/ws/my project/results/run 1', source: 'the property output of the task' },
            { path: '/t', source: 'the property targetPoints of the task' },
            { path: '/ws/data', source: 'the property trainingData of the task' }
        ]);
        expect(call.output).toBe('/ws/my project/results/run 1');
    });

    test('runs and threads also take a string of digits, e.g. from ${input:…}', () => {
        // when
        const call = callOf({ runs: '30', threads: '4' });

        // then
        expect(call.arguments).toEqual(expect.arrayContaining(['--runs=30', '--threads=4']));
    });

    test('a seed above 2^53 in quotes stays exact', () => {
        // when
        const call = callOf({ seed: '8964123456789012345' });

        // then
        expect(call.arguments).toContain('--seed=8964123456789012345');
    });

    test.each([
        // 2^63 is a long that JSON rounds, as it does with every integer above 2^53
        [{ seed: 2 ** 63 }, 'The seed 9223372036854776000 of the task is too large for a number of JSON and was'
                            + ' rounded. Write it in quotes, e.g. "seed": "8964123456789012345".'],
        [{ seed: 1.5 }, 'The property seed of the task needs an integer, not 1.5.'],
        [{ runs: 0 }, 'The property runs of the task needs an integer from 1 on, not 0.'],
        [{ threads: 'four' }, 'The property threads of the task needs an integer from 1 on, not "four".'],
        [{ runs: '0' }, 'The property runs of the task needs an integer from 1 on, not "0".'],
        [{ logging: 'VERBOSE' }, 'The property logging of the task is one of TRACE, DEBUG, INFO, WARN, ERROR, OFF,'
                                 + ' not "VERBOSE".'],
        [{ output: '' }, 'The property output of the task needs a text, e.g. "output", not "".'],
        [{ jvm: '-Xmx4g' }, 'The property jvm of the task needs a list, e.g. ["-Xmx4g"].'],
        [{ debug: 'yes' }, 'The property debug of the task needs true or false, not "yes".'],
        [{ arguments: '-Ba=b' }, 'The property arguments of the task needs a list of texts, e.g.'
                                 + ' ["-Bcore:override=..."].']
    ])('%j is refused', (definition, problem) => {
        // when
        const found = problemOf(definition);

        // then
        expect(found).toBe(problem);
    });

    test.each([
        [{ runs: 0 }, 'The setting evoal.evaluations needs an integer from 1 on, not 0.'],
        [{ logging: 'debug' }, 'The setting evoal.logging is one of TRACE, DEBUG, INFO, WARN, ERROR, OFF, not'
                               + ' "debug".']
    ])('%j that a command took from a setting names the setting', (definition, problem) => {
        // when
        const found = problemOf(definition, SETTINGS);

        // then
        expect(found).toBe(problem);
    });

    test('a property that the launcher does not know is left to VS Code, which warns about it', () => {
        // when
        const call = callOf({ label: 'coffee', problemMatcher: [] });

        // then
        expect(call.arguments).toEqual([FILE, '--search-path=/ws/my project', '--search-path=/ws/shared']);
    });
});

describe('given the tasks of the commands', () => {
    test('Run of an .ol file writes to output, with the logging of the settings', () => {
        // when
        const definition = runDefinitionOf('evoal.runAlg', FILE, 10, { logging: 'ERROR', debug: false });

        // then
        expect(definition).toEqual({ type: 'evoal', file: FILE, output: 'output', logging: 'ERROR' });
    });

    test('Run Evaluations repeats the search as often as evoal.evaluations says', () => {
        // when
        const definition = runDefinitionOf('evoal.runEval', FILE, 30, { debug: true });

        // then
        expect(definition).toEqual({ type: 'evoal', file: FILE, output: 'output', runs: 30, debug: true });
    });

    test('Run of an .mll file has no output folder', () => {
        // when
        const definition = runDefinitionOf('evoal.runAlg', '/ws/model.mll', 10, { logging: 'INFO' });

        // then
        expect(definition).toEqual({ type: 'evoal', file: '/ws/model.mll', logging: 'INFO' });
    });

    test('an offered task carries no setting, so that a copy in tasks.json runs the same everywhere', () => {
        // when
        const definition = runDefinitionOf('evoal.runEval', FILE, undefined);

        // then
        expect(definition).toEqual({ type: 'evoal', file: FILE, output: 'output', runs: 10 });
    });
});

describe('given the launcher of an installation', () => {
    test('a launcher of the same major version fits, also with a higher minor version', () => {
        // when
        const problem = launcherProblemOf(descriptionOf('1.3'), callOf({ seed: 1 }), LOCAL, new Map(), '1.0');

        // then
        expect(problem).toBeUndefined();
    });

    test.each([
        ['2.0', '1.0', 'Update EvoAl Workbench.'],
        ['1.0', '2.0', 'Set evoal.home to an installation of a newer release of EvoAl.']
    ])('a launcher of contract %s and a Workbench for %s say what to update', (contract, needed, update) => {
        // when
        const problem = launcherProblemOf(descriptionOf(contract), callOf({}), LOCAL, new Map(), needed);

        // then
        expect(problem).toBe(`The launcher of the installation /opt/evoal has the contract ${contract}, and this EvoAl`
                             + ` Workbench needs ${needed.split('.')[0]}.x. ${update}`);
    });

    test('an option of the task that the launcher of a folder does not have is named, with the installation', () => {
        // given
        const call = callOf({ runs: 3, targetPoints: 'targets.json' });

        // when
        const problem = launcherProblemOf(descriptionOf('1.0', ['--target-points']), call, LOCAL, new Map(), '1.0');

        // then
        expect(problem).toBe('The launcher of the installation /opt/evoal has no option --target-points, which the run'
                             + ' uses. Set evoal.home to an installation of a newer release of EvoAl, or remove'
                             + ' targetPoints from the task.');
    });

    test('an option that the launcher of an image does not have names the release and the setting', () => {
        // given
        const image: RunInstallation = { kind: 'docker', image: 'ghcr.io/evoaloss/evoal', tag: '2027.4.0' };
        const call = callOf({ debug: true });

        // when
        const problem = launcherProblemOf(descriptionOf('1.0', ['--jdwp']), call, image, SETTINGS, '1.0');

        // then
        expect(problem).toBe('The launcher of the image ghcr.io/evoaloss/evoal:2027.4.0 has no option --jdwp, which'
                             + ' the run uses. Set evoal.docker.tag to a newer release or to nightly, or change'
                             + ' evoal.debug in the settings.');
    });
});
