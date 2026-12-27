import { delimiter, dirname, extname, join } from 'node:path';

import { URI } from 'langium';

import { searchPathOf, type SearchPathSettings } from '@evoal/language-node';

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
 * The settings of a run, as they are for the file that runs.
 */
export interface RunSettings {
    /** The installation of EvoAl, `evoal.home`. */
    readonly home: string;
    /** The settings of the search path, as the language server reads them. */
    readonly searchPath: SearchPathSettings;
    /** The paths of the workspace folders. */
    readonly workspaceFolders: readonly string[];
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
 * A call of the run script. Its arguments go to the script as they are, without a shell.
 */
export interface RunCommand {
    readonly script: string;
    /** The folder in which EvoAl starts, then the arguments of EvoAl. */
    readonly arguments: readonly string[];
    readonly environment: NodeJS.ProcessEnv;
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
                return this.toCommand(filePath, [
                    OPTIONS.main + MAINS.search,
                    OPTIONS.optimisationFile + filePath,
                    this.optional(OPTIONS.trainingDataFile, this.surrogate.dataFile),
                    OPTIONS.outputFolder + OUTPUT_FOLDER
                ]);
            case '.mll':
                return this.toCommand(filePath, [
                    OPTIONS.main + MAINS.training,
                    OPTIONS.surrogateFile + filePath
                ]);
            case '.generator':
                return this.toCommand(filePath, [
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

        return this.toCommand(filePath, [
            OPTIONS.main + MAINS.evaluation,
            OPTIONS.optimisationFile + filePath,
            this.optional(OPTIONS.trainingDataFile, this.surrogate.dataFile),
            OPTIONS.iterations + evaluations,
            OPTIONS.outputFolder + OUTPUT_FOLDER
        ]);
    }

    /**
     * Assembles the call: the run script, the execution folder, the arguments of the kind of run,
     *   then the common logging and search path arguments. Undefined arguments are skipped.
     */
    private toCommand(filePath: string, specific: readonly (string | undefined)[]): RunCommand {
        const { searchPath, workspaceFolders } = this.settings;
        const file = URI.file(filePath);
        const folders = searchPathOf({ ...searchPath, workspaceFolders: [...workspaceFolders] }, file);
        const joinedFolders = folders.join(delimiter);
        const all: readonly (string | undefined)[] = [
            ...specific,
            this.optional(OPTIONS.logging, this.settings.logging),
            this.optional(OPTIONS.searchPath, joinedFolders)
        ];
        const executionFolder = this.executionFolderOf(filePath);
        const evoalArguments = all.filter(argument => argument !== undefined);

        return {
            script: join(this.extensionFolder, 'bland_script.sh'),
            arguments: [executionFolder, ...evoalArguments],
            environment: this.environment()
        };
    }

    /**
     * EvoAl always searches imported files first in the folder where it starts. This is the first
     *   folder of the search path of the editor, with two exceptions without
     *   `evoal.search-path.main-file-directory`, in which the editor does not search it: the
     *   workspace folder with `evoal.search-path.ignore-root`, and the folder of a file that no
     *   workspace folder contains.
     *
     * @returns The workspace folder of the file, or the folder of the file if
     *   `evoal.search-path.main-file-directory` is on or if no workspace folder contains the file.
     */
    private executionFolderOf(filePath: string): string {
        const fileFolder = dirname(filePath);
        if(this.settings.searchPath.mainFileDirectory) {
            return fileFolder;
        }

        // without other settings, the search path is only the workspace folder of the file
        const file = URI.file(filePath);
        const workspaceFolders = [...this.settings.workspaceFolders];
        const [workspaceFolder] = searchPathOf({ workspaceFolders }, file);

        return workspaceFolder ?? fileFolder;
    }

    /**
     * @returns The environment of the run script: the one of VS Code with the installation, and
     *   `EVOAL_DEBUG` only with `evoal.debug`.
     */
    private environment(): NodeJS.ProcessEnv {
        const environment: NodeJS.ProcessEnv = { ...process.env, EVOAL_HOME: this.settings.home };
        // the run script starts the debugger if the variable exists
        delete environment.EVOAL_DEBUG;

        return this.settings.debug ? { ...environment, EVOAL_DEBUG: 'true' } : environment;
    }

    /**
     * @returns `prefix + value`, or `undefined` if the value is not set.
     */
    private optional(prefix: string, value: string | undefined): string | undefined {
        return value ? prefix + value : undefined;
    }
}
