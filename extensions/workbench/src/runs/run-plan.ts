import { basename, extname, isAbsolute, resolve } from 'node:path';

import type {
    LauncherDescription,
    LauncherRequest,
    RunInstallation,
    RunLaunch,
    RunSettings,
    RunSettingsProblem
} from '@evoal/languages-api';

import { installationKindProblemOf } from '../languages-api.js';
import type { RunWatch, WatchedRun } from '../views/run-watch.js';
import { launcherCallOf, launcherProblemOf, type TaskProblem } from './launcher-arguments.js';
import { RUN_COMMANDS } from './run-commands.js';

/** What the terminal says when a run is stopped during the checks before its start. */
export const STOPPED_BEFORE_START = 'The run was stopped before it started.';

/**
 * What a run needs from VS Code and EvoAl Languages, so that its order of checks is tested without them.
 */
export interface RunServices {
    /** The installation, the search path and the start folder of the file, as the editor resolves them. */
    runSettingsOf(file: string): RunSettings | RunSettingsProblem;
    launcherOf(installation: RunInstallation): Promise<LauncherDescription | RunSettingsProblem>;
    runLaunchOf(installation: RunInstallation, run: LauncherRequest): Promise<RunLaunch | RunSettingsProblem>;
    /** Saves the changed files of EvoAl's languages, and gives those that could not be saved. */
    saveChangedFiles(): Promise<readonly string[]>;
    /**
     * Creates a folder with the folders above it, if it does not exist.
     *
     * @throws Error With the code of the system, e.g. `EEXIST` if a file has the path.
     */
    createFolder(path: string): Promise<void>;
    /** A port on this machine that no process uses now. */
    freePort(): Promise<number>;
    /**
     * Watches the memory model of a run of an `.ol` file with an output folder, which starts once the
     *   promise ended.
     */
    watchRun?(run: WatchedRun): Promise<RunWatch>;
}

/**
 * A run that can start.
 */
export interface PlannedRun {
    readonly launch: RunLaunch;
    readonly request: LauncherRequest;
    /** The file that runs, with an absolute path. */
    readonly file: string;
    /** The output folder with an absolute path, if the task names one. */
    readonly output?: string;
}

/**
 * Prepares the run of a task, in this order: the file, its run settings, the call of the launcher, the
 *   installation and its launcher, saving the changed files, the output folder, the start in the
 *   installation. A stop ends it after the step that runs, so that nothing is saved or created after it.
 *
 * @param definition The task, with its variables resolved.
 * @param workspaceFolder The workspace folder of the task, against which a relative file is resolved.
 * @param services What the run needs from VS Code and EvoAl Languages.
 * @param stopped Stops the checks, after which the plan is {@link STOPPED_BEFORE_START}.
 * @param settings The settings from which a command took properties of its task, by property, for the
 *   messages.
 * @returns The run, or what keeps it from starting, as a message for the user.
 */
export async function planRun(definition: Readonly<Record<string, unknown>>,
                              workspaceFolder: string | undefined,
                              services: RunServices,
                              stopped: AbortSignal = new AbortController().signal,
                              settings: ReadonlyMap<string, string> = new Map()): Promise<PlannedRun | TaskProblem> {
    const stop: TaskProblem = { problem: STOPPED_BEFORE_START };
    const file = fileOf(definition, workspaceFolder);
    if(typeof file !== 'string') {
        return file;
    }

    const runSettings = services.runSettingsOf(file);
    if('problem' in runSettings) {
        return runSettings;
    }

    const kindProblem = installationKindProblemOf(runSettings.installation);
    if(kindProblem !== undefined) {
        return { problem: kindProblem };
    }

    const call = launcherCallOf(definition, file, runSettings.searchPath, runSettings.startFolder, settings);
    if('problem' in call) {
        return call;
    }

    // checks the installation for runs first
    const launcher = await services.launcherOf(runSettings.installation);
    if(stopped.aborted) {
        return stop;
    }

    if('problem' in launcher) {
        return launcher;
    }

    const launcherProblem = launcherProblemOf(launcher, call, runSettings.installation, settings);
    if(launcherProblem !== undefined) {
        return { problem: launcherProblem };
    }

    const unsaved = await services.saveChangedFiles();
    if(stopped.aborted) {
        return stop;
    }

    if(unsaved.length > 0) {
        const files = unsaved.join(', ');
        return { problem: `The run did not start, because these files could not be saved: ${files}. Save them in`
                          + ' the editor, then run again.' };
    }

    if(call.output !== undefined) {
        // a container mounts only folders that exist, and would keep the results otherwise
        const folderProblem = await createdFolderProblemOf(call.output, services);
        if(folderProblem !== undefined) {
            return { problem: folderProblem };
        }
    }

    const debugPort = call.debug ? { debugPort: await services.freePort() } : {};
    const request: LauncherRequest = {
        command: 'run',
        arguments: call.arguments,
        applicationArguments: call.applicationArguments,
        folder: runSettings.startFolder,
        environment: {},
        folders: call.folders,
        ...debugPort
    };
    const launch = await services.runLaunchOf(runSettings.installation, request);
    if(stopped.aborted) {
        return stop;
    }

    if('problem' in launch) {
        return launch;
    }

    return { launch, request, file, ...(call.output === undefined ? {} : { output: call.output }) };
}

/**
 * Creates the output folder of a run.
 *
 * @param path The output folder, absolute.
 * @param services What creates it.
 * @returns Why the folder cannot be created, or `undefined` if it exists now.
 */
async function createdFolderProblemOf(path: string, services: RunServices): Promise<string | undefined> {
    try {
        await services.createFolder(path);
        return undefined;
    } catch(error) {
        const code = error instanceof Error && 'code' in error ? error.code : undefined;
        if(code === 'EEXIST') {
            return `The output folder ${path} of the run is a file. Set output of the task to a folder, or move`
                   + ' the file away, then run again.';
        }

        if(code === 'ENOTDIR') {
            return `A part of the output folder ${path} of the run is a file. Set output of the task to a folder,`
                   + ' or move the file away, then run again.';
        }

        const reason = error instanceof Error ? error.message : String(error);
        return `The output folder ${path} of the run cannot be created: ${reason}`;
    }
}

/**
 * @returns The file of the task with an absolute path, or what is wrong with it.
 */
function fileOf(definition: Readonly<Record<string, unknown>>,
                workspaceFolder: string | undefined): string | TaskProblem {
    const { file } = definition;
    const files = RUN_COMMANDS['evoal.runAlg'].files;
    if(typeof file !== 'string' || file === '') {
        return { problem: `The task has no file. Set file to ${files}.` };
    }

    if(!RUN_COMMANDS['evoal.runAlg'].extensions.includes(extname(file))) {
        return { problem: `A task of EvoAl runs ${files}, not ${basename(file)}. Set file to one.` };
    }

    if(isAbsolute(file)) {
        return file;
    }

    if(workspaceFolder === undefined) {
        return { problem: `The file ${file} of the task is relative, and the task belongs to no workspace folder.`
                          + ' Give the file with its whole path, or with ${workspaceFolder}.' };
    }

    return resolve(workspaceFolder, file);
}
