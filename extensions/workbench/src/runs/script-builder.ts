import { delimiter, dirname, extname, join } from 'node:path';

import type { RunSettings as LanguagesRunSettings, RunRequest } from '@evoal/languages-api';

/**
 * The options of EvoAl that the runs set, each followed by its value. W6 replaces them with the
 *   launcher of the installation.
 */
const OPTIONS = {
    main: '-Bcore:main=',
    logging: '-Bcore:logging=',
    searchPath: '-Bcore:search-path=',
    optimisationFile: '-Boptimisation:optimisation-configuration-file=',
    outputFolder: '-Boptimisation:evaluation-output-folder=',
    iterations: '-Boptimisation:evaluation-iterations=',
    surrogateFile: '-Bsurrogate:configuration-file=',
    trainingDataFile: '-Bsurrogate:training-data-file=',
    pipelineFile: '-Bpipeline:configuration-file='
} as const;

/** The main components of EvoAl that the runs start, the values of {@link OPTIONS}`.main`. */
const MAINS = {
    search: 'heuristic-search',
    evaluation: 'heuristic-search-evaluation',
    training: 'surrogate-training',
    generator: 'de.evoal.pipeline.pipeline-runner'
} as const;

/** The folder of the results of a search, relative to the folder in which the run starts. */
const OUTPUT_FOLDER = 'output';

/** How often an evaluation repeats the search without `evoal.evaluations`. */
const DEFAULT_EVALUATIONS = 10;

/** The port on which the Java debugger of a run with `evoal.debug` listens, as the run script sets it. */
export const DEBUG_PORT = 1044;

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
        return `${title} needs ${files} on the disk. Open one or choose it in the explorer.`;
    }

    return `${title} needs ${files}, not ${fileName}. Open one or choose it in the explorer.`;
}

/**
 * The settings of a run, as they are for the file that runs: the installation, the search path and the
 *   folder in which EvoAl starts from EvoAl Languages, which resolves them as the editor does, and the
 *   settings of the Workbench.
 */
export interface RunSettings extends LanguagesRunSettings {
    /** The logging level, `evoal.logging`. */
    readonly logging?: string;
    /** Whether EvoAl waits for a debugger, `evoal.debug`. */
    readonly debug?: boolean;
    /** The number of repetitions of an evaluation, `evoal.evaluations`. */
    readonly evaluations?: number;
}

/**
 * The file that "Set Surrogate Folder" chose.
 */
export interface SurrogateFiles {
    readonly dataFile?: string;
}

/**
 * A call of the run script, which the installation starts. Its arguments go to the script as they are,
 *   without a shell.
 */
export interface RunCommand {
    readonly script: string;
    /** The folder in which EvoAl starts, then the arguments of EvoAl. */
    readonly arguments: readonly string[];
    /** The variables that the run adds to the environment of the installation, `undefined` for one it must not have. */
    readonly environment: Readonly<Record<string, string | undefined>>;
    /**
     * The folders that the run reads besides its start folder: the search path, the folder of the data
     *   file and the folder of the run script, which an installation in a container mounts.
     */
    readonly folders: readonly string[];
    /** The port of the Java debugger with `evoal.debug`. */
    readonly debugPort?: number;
}

/**
 * Builds the calls that start EvoAl for the run commands. It does not use VS Code, so that its
 *   tests run without it.
 */
export class ScriptBuilder {
    /**
     * @param extensionFolder The folder of the extension, with the run script.
     * @param settings The settings of the run.
     * @param surrogate The data file of the surrogate.
     */
    constructor(private readonly extensionFolder: string,
                private readonly settings: RunSettings,
                private readonly surrogate: SurrogateFiles = {}) {
    }

    /**
     * @returns The call of the command for the file, or `undefined` if the command does not run it.
     */
    public build(command: RunCommandId, filePath: string): RunCommand | undefined {
        if(command === 'evoal.runEval') {
            return this.buildEvalScript(filePath);
        }

        return this.buildRunScript(filePath);
    }

    /**
     * @returns The run of an optimisation, machine learning or generator file, or `undefined` for
     *   another file.
     */
    public buildRunScript(filePath: string): RunCommand | undefined {
        switch(extname(filePath)) {
            case '.ol':
                return this.toCommand([
                    OPTIONS.main + MAINS.search,
                    OPTIONS.optimisationFile + filePath,
                    this.optional(OPTIONS.trainingDataFile, this.surrogate.dataFile),
                    OPTIONS.outputFolder + OUTPUT_FOLDER
                ]);
            case '.mll':
                return this.toCommand([
                    OPTIONS.main + MAINS.training,
                    OPTIONS.surrogateFile + filePath
                ]);
            case '.generator':
                return this.toCommand([
                    OPTIONS.main + MAINS.generator,
                    OPTIONS.pipelineFile + filePath
                ]);
            default:
                return undefined;
        }
    }

    /**
     * @returns The evaluation of an optimisation file, which repeats its search, or `undefined` for
     *   another file.
     */
    public buildEvalScript(filePath: string): RunCommand | undefined {
        if(!runs('evoal.runEval', filePath)) {
            return undefined;
        }

        const evaluations = this.settings.evaluations ?? DEFAULT_EVALUATIONS;

        return this.toCommand([
            OPTIONS.main + MAINS.evaluation,
            OPTIONS.optimisationFile + filePath,
            this.optional(OPTIONS.trainingDataFile, this.surrogate.dataFile),
            OPTIONS.iterations + evaluations,
            OPTIONS.outputFolder + OUTPUT_FOLDER
        ]);
    }

    /**
     * Assembles the call: the run script, the folder in which EvoAl starts, the arguments of the kind of
     *   run, then the common logging and search path arguments. Undefined arguments are skipped.
     */
    private toCommand(specific: readonly (string | undefined)[]): RunCommand {
        const { searchPath, startFolder } = this.settings;
        const joinedFolders = searchPath.join(delimiter);
        const all: readonly (string | undefined)[] = [
            ...specific,
            this.optional(OPTIONS.logging, this.settings.logging),
            this.optional(OPTIONS.searchPath, joinedFolders)
        ];
        const evoalArguments = all.filter(argument => argument !== undefined);
        const dataFolder = this.surrogate.dataFile === undefined ? [] : [dirname(this.surrogate.dataFile)];
        const command: RunCommand = {
            script: join(this.extensionFolder, 'bland_script.sh'),
            arguments: [startFolder, ...evoalArguments],
            // the run script starts the debugger if the variable exists, also one of VS Code
            environment: { EVOAL_DEBUG: this.settings.debug ? 'true' : undefined },
            folders: [...searchPath, ...dataFolder, this.extensionFolder]
        };

        return this.settings.debug ? { ...command, debugPort: DEBUG_PORT } : command;
    }

    /**
     * @returns `prefix + value`, or `undefined` if the value is not set.
     */
    private optional(prefix: string, value: string | undefined): string | undefined {
        return value ? prefix + value : undefined;
    }
}

/**
 * @returns The call of the run script as a program for the installation, which starts in the start
 *   folder of the run.
 */
export function runRequestOf(command: RunCommand): RunRequest {
    const [startFolder] = command.arguments;
    const request: RunRequest = {
        program: command.script,
        arguments: command.arguments,
        folder: startFolder,
        environment: command.environment,
        folders: command.folders
    };

    return command.debugPort === undefined ? request : { ...request, debugPort: command.debugPort };
}
