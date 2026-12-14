import { searchPathOf, type SearchPathSettings } from '@evoal/language-node';
import { URI } from 'langium';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * The settings of a run, as they are for the file that runs.
 */
export interface RunSettings {
    /** The installation of EvoAl, `evoal.home`. */
    readonly home: string;
    /** The settings of the search path, as the language server reads them. */
    readonly searchPath: SearchPathSettings;
    /** The paths of the workspace folders. */
    readonly workspaceFolders: string[];
    /** The logging level, `evoal.logging`. */
    readonly logging?: string;
    /** Whether EvoAl waits for a debugger, `evoal.debug`. */
    readonly debug?: boolean;
    /** The number of repetitions of an evaluation, `evoal.evaluations`. */
    readonly evaluations?: number;
}

/**
 * The files that "Set Surrogate Folder" chose.
 */
export interface SurrogateFiles {
    readonly dataFile?: string;
    readonly mllFile?: string;
    readonly psonFile?: string;
}

/**
 * A call of the run script. Its arguments go to the script as they are, without a shell.
 */
export interface RunCommand {
    readonly script: string;
    /** The folder in which EvoAl starts, then the arguments of EvoAl. */
    readonly arguments: string[];
    readonly environment: NodeJS.ProcessEnv;
}

/**
 * Builds the calls that start EvoAl for the run commands. It does not use VS Code, so that its
 *   tests run without it.
 */
export class ScriptBuilder {
    private readonly evoal_args: any;

    /**
     * @param extensionFolder The folder of the extension, with the run script and the names of the
     *   arguments.
     * @param settings The settings of the run.
     * @param surrogate The files of the surrogate.
     */
    constructor(private readonly extensionFolder: string,
                private readonly settings: RunSettings,
                private readonly surrogate: SurrogateFiles = {}) {
        this.evoal_args = JSON.parse(fs.readFileSync(path.join(extensionFolder, 'evoal_args.json'), 'utf-8'));
    }

    /**
     * @returns The run of an optimisation, machine learning or generator file, or `undefined` for
     *   another file.
     */
    public buildRunScript(filePath: string): RunCommand | undefined {
        const args = this.evoal_args;

        switch (path.extname(filePath)) {
            case '.ol':
                return this.toCommand(filePath, [
                    args.CORE.MAIN + args.OPT.MAIN,
                    args.OPT.CONFIG + filePath,
                    this.optional(args.MLL.DATA, this.surrogate.dataFile),
                    args.OPT.OUTPUT + 'output',
                ]);
            case '.mll':
                return this.toCommand(filePath, [
                    args.CORE.MAIN + args.MLL.MAIN,
                    args.MLL.CONFIG + filePath,
                ]);
            case '.generator':
                return this.toCommand(filePath, [
                    args.CORE.MAIN + args.GENERATOR.MAIN,
                    args.GENERATOR.CONFIG + filePath,
                ]);
            default:
                return undefined;
        }
    }

    /**
     * @returns The evaluation of an optimisation file, which repeats its search.
     */
    public buildEvalScript(filePath: string): RunCommand {
        const args = this.evoal_args;
        //TODO: target points file (args.OPT.EVAL['TARGET-FILE'])
        return this.toCommand(filePath, [
            args.CORE.MAIN + args.OPT.EVAL.MAIN,
            args.OPT.CONFIG + filePath,
            this.optional(args.MLL.DATA, this.surrogate.dataFile),
            args.OPT.EVAL.ITERATIONS + (this.settings.evaluations ?? 10),
            args.OPT.OUTPUT + 'output',
        ]);
    }

    /**
     * @returns The run of an optimisation file with the files of the surrogate.
     */
    public buildSurrogateScript(filePath: string): RunCommand {
        const args = this.evoal_args;
        return this.toCommand(filePath, [
            args.CORE.MAIN + args.OPT.MAIN,
            args.OPT.CONFIG + filePath,
            this.optional(args.MLL.DATA, this.surrogate.dataFile),
            this.optional(args.MLL.PRETRAINED, this.surrogate.psonFile),
            this.optional(args.MLL.CONFIG, this.surrogate.mllFile),
            args.OPT.OUTPUT + 'output',
        ]);
    }

    /**
     * Assembles the call: the run script, the execution folder, the arguments of the kind of run,
     *   then the common logging and search path arguments. Undefined arguments are skipped.
     */
    private toCommand(filePath: string, specific: (string | undefined)[]): RunCommand {
        const args = this.evoal_args;
        const { searchPath, workspaceFolders } = this.settings;
        const folders = searchPathOf({ ...searchPath, workspaceFolders }, URI.file(filePath));
        const all: (string | undefined)[] = [
            ...specific,
            this.optional(args.CORE.LOGGING, this.settings.logging),
            this.optional(args.CORE.SEARCH_PATH, folders.join(path.delimiter)),
        ];

        return {
            script: path.join(this.extensionFolder, 'bland_script.sh'),
            arguments: [this.executionFolderOf(filePath), ...all.filter(argument => argument !== undefined)],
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
        const fileFolder = path.dirname(filePath);
        if (this.settings.searchPath.mainFileDirectory) {
            return fileFolder;
        }

        // without other settings, the search path is only the workspace folder of the file
        const [workspaceFolder] = searchPathOf({ workspaceFolders: this.settings.workspaceFolders }, URI.file(filePath));

        return workspaceFolder ?? fileFolder;
    }

    private environment(): NodeJS.ProcessEnv {
        const environment: NodeJS.ProcessEnv = { ...process.env, EVOAL_HOME: this.settings.home };
        // the run script starts the debugger if the variable exists
        delete environment.EVOAL_DEBUG;

        return this.settings.debug ? { ...environment, EVOAL_DEBUG: 'true' } : environment;
    }

    /** Returns `prefix + value`, or undefined if the value is not set. */
    private optional(prefix: string, value: string | undefined): string | undefined {
        return value ? prefix + value : undefined;
    }
}
