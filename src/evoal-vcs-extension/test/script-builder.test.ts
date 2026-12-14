import { searchPathSettingsOf } from '@evoal/language-node';
import { homedir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

import { ScriptBuilder, type RunSettings, type SurrogateFiles } from '../src/script-builder.js';

/** The folder of the extension, with the run script and the names of the arguments. */
const EXTENSION = resolve(import.meta.dirname, '..');

const HOME = '/opt/evoal 2027';

/**
 * @param values The values of `evoal.search-path.folders`, `.ignore-root` and `.main-file-directory`.
 * @returns A builder for a workspace of the two folders `/ws/one` and `/ws/two`.
 */
function builderOf(values: unknown[] = [], settings: Partial<RunSettings> = {}, surrogate: SurrogateFiles = {}): ScriptBuilder {
    const searchPath = searchPathSettingsOf([HOME, ...values]);

    return new ScriptBuilder(EXTENSION, {
        home: HOME,
        searchPath,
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
function searchPath(...folders: string[]): string {
    return `-Bcore:search-path=${folders.join(delimiter)}`;
}

describe('the command lines', () => {
    const surrogate = { dataFile: '/s/points.json', mllFile: '/s/model.mll', psonFile: '/s/model.pson' };
    const common = ['-Bcore:logging=ERROR', searchPath('/ws/one')];

    test('run a search', () => {
        const command = builderOf().buildRunScript('/ws/one/search.ol');

        expect(command?.script).toBe(join(EXTENSION, 'bland_script.sh'));
        expect(command?.arguments).toEqual([
            '/ws/one',
            '-Bcore:main=heuristic-search',
            '-Boptimisation:optimisation-configuration-file=/ws/one/search.ol',
            '-Boptimisation:evaluation-output-folder=output',
            ...common
        ]);
    });

    test('run a search with the chosen data file', () => {
        const command = builderOf([], {}, surrogate).buildRunScript('/ws/one/search.ol');

        expect(command?.arguments).toContain('-Bsurrogate:training-data-file=/s/points.json');
    });

    test('train a surrogate', () => {
        const command = builderOf([], {}, surrogate).buildRunScript('/ws/one/model.mll');

        expect(command?.arguments).toEqual([
            '/ws/one',
            '-Bcore:main=surrogate-training',
            '-Bsurrogate:configuration-file=/ws/one/model.mll',
            ...common
        ]);
    });

    test('run a generator', () => {
        const command = builderOf().buildRunScript('/ws/one/data.generator');

        expect(command?.arguments).toEqual([
            '/ws/one',
            '-Bcore:main=de.evoal.pipeline.pipeline-runner',
            '-Bpipeline:configuration-file=/ws/one/data.generator',
            ...common
        ]);
    });

    test('run no other file', () => {
        expect(builderOf().buildRunScript('/ws/one/search.ddl')).toBeUndefined();
    });

    test('run an evaluation', () => {
        const command = builderOf().buildEvalScript('/ws/one/search.ol');

        expect(command.arguments).toEqual([
            '/ws/one',
            '-Bcore:main=heuristic-search-evaluation',
            '-Boptimisation:optimisation-configuration-file=/ws/one/search.ol',
            '-Boptimisation:evaluation-iterations=3',
            '-Boptimisation:evaluation-output-folder=output',
            ...common
        ]);
    });

    test('run a search with a surrogate', () => {
        const command = builderOf([], {}, surrogate).buildSurrogateScript('/ws/one/search.ol');

        expect(command.arguments).toEqual([
            '/ws/one',
            '-Bcore:main=heuristic-search',
            '-Boptimisation:optimisation-configuration-file=/ws/one/search.ol',
            '-Bsurrogate:training-data-file=/s/points.json',
            '-Bsurrogate:pre-trained=/s/model.pson',
            '-Bsurrogate:configuration-file=/s/model.mll',
            '-Boptimisation:evaluation-output-folder=output',
            ...common
        ]);
    });

    test('name the installation and the debugger in the environment', () => {
        const normal = builderOf().buildEvalScript('/ws/one/search.ol');
        const debugged = builderOf([], { debug: true }).buildEvalScript('/ws/one/search.ol');

        expect(normal.environment.EVOAL_HOME).toBe(HOME);
        expect(normal.environment).not.toHaveProperty('EVOAL_DEBUG');
        expect(debugged.environment.EVOAL_DEBUG).toBe('true');
    });
});

describe('the folder of a run and its search path', () => {
    const file = '/ws/two/problems/search.ol';

    /**
     * @returns The folder in which the run of the file starts and its search path.
     */
    function foldersOf(builder: ScriptBuilder, path = file): string[] {
        const [folder, ...others] = builder.buildEvalScript(path).arguments;

        return [folder, ...others.filter(argument => argument.startsWith('-Bcore:search-path='))];
    }

    test('are the workspace folder that contains the file', () => {
        expect(foldersOf(builderOf())).toEqual(['/ws/two', searchPath('/ws/two')]);
    });

    test('start with the folder of the file if main-file-directory is on', () => {
        const folders = foldersOf(builderOf([[], false, true]));

        expect(folders).toEqual(['/ws/two/problems', searchPath('/ws/two/problems', '/ws/two')]);
    });

    test('contain the folders of the settings, also in the home folder', () => {
        const folders = foldersOf(builderOf([['shared', ' ~/dl ', '~name', '/opt/dl']]));

        expect(folders).toEqual(['/ws/two', searchPath('/ws/two', '/ws/two/shared', join(homedir(), 'dl'), '/ws/two/~name', '/opt/dl')]);
    });

    test('start in the workspace folder also if ignore-root is on, only the search path argument leaves it out', () => {
        const folders = foldersOf(builderOf([['shared'], true]));

        expect(folders).toEqual(['/ws/two', searchPath('/ws/two/shared')]);
    });

    test('start in the folder of the file without a workspace folder, the search path argument has only absolute folders', () => {
        const withoutFolders = builderOf([['shared', '/opt/dl']], { workspaceFolders: [] });

        expect(foldersOf(withoutFolders)).toEqual(['/ws/two/problems', searchPath('/opt/dl')]);
        expect(foldersOf(builderOf(), '/elsewhere/search.ol')).toEqual(['/elsewhere']);
    });
});
