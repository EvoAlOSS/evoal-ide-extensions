import { basename, extname, posix, relative, sep } from 'node:path';

import { TASK_TYPE } from './task-type.js';

/** The folder of the results of a search, relative to the folder in which the run starts. */
const OUTPUT_FOLDER = 'output';

/** How often an evaluation repeats the search without `evoal.evaluations`. */
const DEFAULT_EVALUATIONS = 10;

/** The ids of the commands that run a file. */
export type RunCommandId = 'evoal.runAlg' | 'evoal.runEval';

/**
 * A command that runs a file, as the user sees it.
 */
export interface RunCommandKind {
    /** The title of the command. */
    readonly title: string;
    /** The extensions of the files that the command runs, which also the conditions in `package.json` list. */
    readonly extensions: readonly string[];
    /** The files that the command runs, as a phrase: "an .ol file". */
    readonly files: string;
}

/** The commands that run a file. */
export const RUN_COMMANDS: Readonly<Record<RunCommandId, RunCommandKind>> = {
    'evoal.runAlg': {
        title: 'Run',
        extensions: ['.ol', '.mll', '.generator'],
        files: 'an .ol, .mll or .generator file'
    },
    'evoal.runEval': { title: 'Run Evaluations', extensions: ['.ol'], files: 'an .ol file' }
};

/**
 * Decides by the extension, as EvoAl finds imported files, so that neither the language mode of the
 *   editor nor `files.associations` change it.
 *
 * @returns Whether the command runs the file.
 */
export function runs(command: RunCommandId, filePath: string): boolean {
    const extension = extname(filePath);
    return RUN_COMMANDS[command].extensions.includes(extension);
}

/**
 * @param fileName The name of the file that the command cannot run, or `undefined` if there is no
 *   file on the disk.
 * @returns The message that says which files the command runs and what to do.
 */
export function wrongFileMessageOf(command: RunCommandId, fileName: string | undefined): string {
    const { title, files } = RUN_COMMANDS[command];
    if(fileName === undefined) {
        return `${title} needs ${files} on the disk. Open one.`;
    }

    return `${title} needs ${files}, not ${fileName}. Open one.`;
}

/**
 * A task needs a workspace folder, against which its file is resolved and in which VS Code keeps it.
 *
 * @param command The command that does not run the file.
 * @param fileName The name of the file that no workspace folder contains.
 * @returns The message that says to open the folder of the file.
 */
export function outsideWorkspaceMessageOf(command: RunCommandId, fileName: string): string {
    const { title } = RUN_COMMANDS[command];
    return `${title} runs only files of a workspace folder, and no workspace folder contains ${fileName}. Open the`
           + ' folder of the file, e.g. with File > Open Folder, then run it again.';
}

/**
 * The settings of the Workbench that a command passes to its run, `evoal.logging`, `evoal.debug` and
 *   `evoal.evaluations`.
 */
export interface CommandSettings {
    readonly logging?: string;
    readonly debug?: boolean;
    readonly evaluations?: number;
}

/**
 * A task of the type `evoal`, as `tasks.json` holds it: the file that runs and the options of the run.
 */
export interface RunDefinition {
    readonly type: string;
    readonly file: string;
    readonly [property: string]: unknown;
}

/**
 * @param command The command whose task it is.
 * @param file The file that the command runs, relative to the workspace folder of the task, see
 *   {@link taskFileOf}.
 * @param evaluations How often "Run Evaluations" repeats the search, `evoal.evaluations`, without it
 *   {@link DEFAULT_EVALUATIONS}.
 * @param settings The settings of the Workbench for a run of the command itself. Without them, the task
 *   is one that "Configure Task" may copy into `tasks.json`, so it carries only the file, the output and
 *   the number of runs, and nothing that ties it to one machine or waits for a debugger.
 * @returns The task of the command for the file.
 */
export function runDefinitionOf(command: RunCommandId, file: string, evaluations: number | undefined,
                                settings?: CommandSettings): RunDefinition {
    const output = extname(file) === '.ol' ? { output: OUTPUT_FOLDER } : {};
    const runCount = command === 'evoal.runEval' ? { runs: evaluations ?? DEFAULT_EVALUATIONS } : {};
    const logging = settings?.logging === undefined ? {} : { logging: settings.logging };
    const debug = settings?.debug === true ? { debug: true } : {};

    return { type: TASK_TYPE, file, ...output, ...runCount, ...logging, ...debug };
}

/**
 * @param command The command whose task it is.
 * @param settings The settings of the Workbench for a run of the command itself, as for
 *   {@link runDefinitionOf}.
 * @returns The settings from which the task of the command took its properties, by property, e.g.
 *   `evoal.evaluations` for `runs`, so that a message about a wrong value names the setting.
 */
export function settingsOfTask(command: RunCommandId, settings?: CommandSettings): ReadonlyMap<string, string> {
    const runs: [string, string][] = command === 'evoal.runEval' ? [['runs', 'evoal.evaluations']] : [];
    const logging: [string, string][] = settings?.logging === undefined ? [] : [['logging', 'evoal.logging']];
    const debug: [string, string][] = settings?.debug === true ? [['debug', 'evoal.debug']] : [];

    return new Map([...runs, ...logging, ...debug]);
}

/**
 * @param workspaceFolder The workspace folder of the task.
 * @param file The file that runs, in the workspace folder.
 * @returns The file relative to the workspace folder with `/` between its parts, so that "Configure Task"
 *   copies a path into `tasks.json` that works on every computer.
 */
export function taskFileOf(workspaceFolder: string, file: string): string {
    const path = relative(workspaceFolder, file);
    return path.split(sep).join(posix.sep);
}

/**
 * @returns The name of the task of the command for the file, e.g. "Run coffee.ol".
 */
export function taskNameOf(command: RunCommandId, file: string): string {
    return `${RUN_COMMANDS[command].title} ${basename(file)}`;
}
