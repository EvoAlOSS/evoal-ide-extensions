import { describe, expect, test } from 'vitest';

import type {
    LauncherDescription,
    LauncherRequest,
    RunInstallation,
    RunLaunch,
    RunSettings,
    RunSettingsProblem
} from '@evoal/languages-api';

import { LAUNCHER_CONTRACT, LAUNCHER_OPTIONS } from '../src/runs/launcher-options.generated.ts';
import { planRun, STOPPED_BEFORE_START, type RunServices } from '../src/runs/run-plan.ts';

/** The workspace folder of the tasks. */
const WORKSPACE = '/ws/project';

/** The installation of the runs. */
const INSTALLATION: RunInstallation = { kind: 'local', home: '/opt/evoal' };

/** The launcher of the installation, with every option of the Workbench. */
const LAUNCHER: LauncherDescription = {
    contract: LAUNCHER_CONTRACT,
    commands: [],
    options: [...LAUNCHER_OPTIONS.map(option => option.name), '--search-path', '--jdwp'].map(name => ({
        name, value: '<value>', valueRequired: true, repeatable: false, applications: [], help: ''
    }))
};

/**
 * Services that answer as given and record what the run did, in its order.
 */
class FakeServices implements RunServices {
    readonly steps: string[] = [];
    request?: LauncherRequest;

    /**
     * @param answers The answers of the services, and what happens while the launcher is asked, e.g. a stop.
     */
    constructor(private readonly answers: {
        settings?: RunSettings | RunSettingsProblem,
        launcher?: LauncherDescription | RunSettingsProblem,
        whileLauncherIsAsked?: () => void,
        unsaved?: readonly string[],
        folderError?: Error,
        launch?: RunLaunch | RunSettingsProblem
    } = {}) {
    }

    runSettingsOf(file: string): RunSettings | RunSettingsProblem {
        this.steps.push(`settings ${file}`);
        const settings = { installation: INSTALLATION, searchPath: [WORKSPACE], startFolder: WORKSPACE };
        return this.answers.settings ?? settings;
    }

    launcherOf(): Promise<LauncherDescription | RunSettingsProblem> {
        this.steps.push('launcher');
        this.answers.whileLauncherIsAsked?.();
        return Promise.resolve(this.answers.launcher ?? LAUNCHER);
    }

    runLaunchOf(_: RunInstallation, request: LauncherRequest): Promise<RunLaunch | RunSettingsProblem> {
        this.steps.push('launch');
        this.request = request;
        return Promise.resolve(this.answers.launch ?? {
            command: '/opt/evoal/bin/evoal',
            args: [],
            environment: {},
            folder: request.folder,
            description: '/opt/evoal'
        });
    }

    saveChangedFiles(): Promise<readonly string[]> {
        this.steps.push('save');
        return Promise.resolve(this.answers.unsaved ?? []);
    }

    createFolder(path: string): Promise<void> {
        this.steps.push(`create ${path}`);
        const { folderError } = this.answers;
        return folderError === undefined ? Promise.resolve() : Promise.reject(folderError);
    }

    freePort(): Promise<number> {
        this.steps.push('port');
        return Promise.resolve(53817);
    }
}

describe('given a task that can run', () => {
    test('the run settings, the launcher, saving, the output folder and the launch come in this order', async () => {
        // given
        const services = new FakeServices();

        // when
        const plan = await planRun({ type: 'evoal', file: 'search.ol', output: 'output' }, WORKSPACE, services);

        // then
        expect(plan).toHaveProperty('launch');
        expect(services.steps).toEqual([
            'settings /ws/project/search.ol', 'launcher', 'save', 'create /ws/project/output', 'launch'
        ]);
        expect(services.request).toEqual({
            command: 'run',
            arguments: ['/ws/project/search.ol', '--output=output', '--search-path=/ws/project'],
            applicationArguments: [],
            folder: WORKSPACE,
            environment: {},
            folders: [
                { path: '/ws/project' },
                { path: '/ws/project/output', source: 'the property output of the task' }
            ]
        });
    });

    test('a debug run gets a free port', async () => {
        // given
        const services = new FakeServices();

        // when
        await planRun({ type: 'evoal', file: '/ws/project/model.mll', debug: true }, WORKSPACE, services);

        // then
        expect(services.request?.debugPort).toBe(53817);
        expect(services.steps.filter(step => step.startsWith('create'))).toEqual([]);
    });
});

describe('given a task that is stopped during the checks', () => {
    test('nothing is saved or created, and nothing is started', async () => {
        // given
        const stopped = new AbortController();
        const services = new FakeServices({ whileLauncherIsAsked: () => stopped.abort() });

        // when
        const definition = { type: 'evoal', file: 'search.ol', output: 'output' };
        const plan = await planRun(definition, WORKSPACE, services, stopped.signal);

        // then
        expect(plan).toEqual({ problem: STOPPED_BEFORE_START });
        expect(services.steps).toEqual(['settings /ws/project/search.ol', 'launcher']);
    });
});

describe('given a task that cannot run', () => {
    test.each([
        [{}, 'The task has no file. Set file to an .ol, .mll or .generator file.'],
        [{ file: 'types.dl' }, 'A task of EvoAl runs an .ol, .mll or .generator file, not types.dl. Set file to one.']
    ])('%j says why before anything is asked', async (definition, problem) => {
        // given
        const services = new FakeServices();

        // when
        const plan = await planRun({ type: 'evoal', ...definition }, WORKSPACE, services);

        // then
        expect(plan).toEqual({ problem });
        expect(services.steps).toEqual([]);
    });

    test('a wrong value of a property says why before the installation is asked', async () => {
        // given
        const services = new FakeServices();

        // when
        const plan = await planRun({ type: 'evoal', file: 'search.ol', runs: 0 }, WORKSPACE, services);

        // then
        expect(plan).toEqual({ problem: 'The property runs of the task needs an integer from 1 on, not 0.' });
        expect(services.steps).toEqual(['settings /ws/project/search.ol']);
    });

    test('a wrong value that a command took from a setting names the setting', async () => {
        // given
        const settings = new Map([['runs', 'evoal.evaluations']]);
        const definition = { type: 'evoal', file: 'search.ol', runs: 0 };

        // when
        const plan = await planRun(definition, WORKSPACE, new FakeServices(), undefined, settings);

        // then
        expect(plan).toEqual({ problem: 'The setting evoal.evaluations needs an integer from 1 on, not 0.' });
    });

    test.each([
        ['EEXIST', 'The output folder /ws/project/output of the run is a file. Set output of the task to a folder,'
                   + ' or move the file away, then run again.'],
        ['ENOTDIR', 'A part of the output folder /ws/project/output of the run is a file. Set output of the task to'
                    + ' a folder, or move the file away, then run again.']
    ])('an output folder that cannot be created since a file is in the way (%s) says so', async (code, problem) => {
        // given
        const folderError = Object.assign(new Error(`${code}: mkdir /ws/project/output`), { code });
        const services = new FakeServices({ folderError });

        // when
        const plan = await planRun({ type: 'evoal', file: 'search.ol', output: 'output' }, WORKSPACE, services);

        // then
        expect(plan).toEqual({ problem });
        expect(services.steps).not.toContain('launch');
    });

    test('a relative file of a task without a workspace folder says to give its whole path', async () => {
        // when
        const plan = await planRun({ type: 'evoal', file: 'search.ol' }, undefined, new FakeServices());

        // then
        expect(plan).toEqual({ problem: 'The file search.ol of the task is relative, and the task belongs to no'
                                        + ' workspace folder. Give the file with its whole path, or with'
                                        + ' ${workspaceFolder}.' });
    });

    test('a problem of the run settings keeps the launcher from being asked', async () => {
        // given
        const services = new FakeServices({ settings: { problem: 'evoal.home is not set.' } });

        // when
        const plan = await planRun({ type: 'evoal', file: 'search.ol' }, WORKSPACE, services);

        // then
        expect(plan).toEqual({ problem: 'evoal.home is not set.' });
        expect(services.steps).toEqual(['settings /ws/project/search.ol']);
    });

    test('an installation of a kind that the Workbench does not know is refused', async () => {
        // given
        const settings = { installation: { kind: 'remote' } as unknown as RunInstallation, searchPath: [],
                           startFolder: WORKSPACE };
        const services = new FakeServices({ settings });

        // when
        const plan = await planRun({ type: 'evoal', file: 'search.ol' }, WORKSPACE, services);

        // then
        expect('problem' in plan && plan.problem).toContain("an installation of the kind 'remote'");
    });

    test('a launcher of another major version keeps the files unsaved', async () => {
        // given
        const services = new FakeServices({ launcher: { ...LAUNCHER, contract: '2.0' } });

        // when
        const plan = await planRun({ type: 'evoal', file: 'search.ol' }, WORKSPACE, services);

        // then
        expect('problem' in plan && plan.problem).toContain('has the contract 2.0');
        expect(services.steps).not.toContain('save');
    });

    test('a file that could not be saved keeps the run from starting', async () => {
        // given
        const services = new FakeServices({ unsaved: ['/ws/project/a.ol', '/ws/project/b.ddl'] });

        // when
        const plan = await planRun({ type: 'evoal', file: 'search.ol', output: 'output' }, WORKSPACE, services);

        // then
        expect(plan).toEqual({ problem: 'The run did not start, because these files could not be saved:'
                                        + ' /ws/project/a.ol, /ws/project/b.ddl. Save them in the editor, then run'
                                        + ' again.' });
        expect(services.steps).not.toContain('launch');
    });

    test('a problem of the installation at the launch is said', async () => {
        // given
        const services = new FakeServices({ launch: { problem: 'Docker does not run.' } });

        // when
        const plan = await planRun({ type: 'evoal', file: 'search.ol' }, WORKSPACE, services);

        // then
        expect(plan).toEqual({ problem: 'Docker does not run.' });
    });
});
