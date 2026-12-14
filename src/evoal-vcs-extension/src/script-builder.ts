import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Builds the shell command lines that start EvoAl for the run commands.
 *
 * The extension is bundled by esbuild into `out/extension/main.cjs`, so all
 * package-relative files (run script, argument definitions) are resolved from
 * `__dirname/../..`, the extension's root folder.
 */
const EXTENSION_ROOT: string = path.resolve(__dirname, '..', '..');
const SCRIPT_PATH: string = path.join(EXTENSION_ROOT, 'bland_script.sh');
const ARGS_PATH: string = path.join(EXTENSION_ROOT, 'evoal_args.json');

export class ScriptBuilder {
    private evoalHome: string | undefined;
    private logging_level: string | undefined;
    private num_iterations: number | undefined;
    private search_path_setting: string[] = [];
    private env: any = { ...process.env };
    private evoal_args: any;
    private context: vscode.ExtensionContext;

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
        this.evoal_args = this.loadEvoAlArgs();
        this.loadConfiguration();
    }

    public getEnv(): any {
        return this.env;
    }

    public buildRunScript(filePath: string | undefined): string {
        if (!this.checkPreconditions(filePath)) {
            return "";
        }

        const fileDir: string = path.dirname(filePath!);
        const fileEnding: string = path.extname(filePath!).slice(1);
        const args = this.evoal_args;

        switch (fileEnding) {
            case "ol":
                return this.toCommandLine(fileDir, [
                    args.CORE.MAIN + args.OPT.MAIN,
                    args.OPT.CONFIG + filePath,
                    this.optional(args.MLL.DATA, this.workspaceValue('dataFile')),
                    args.OPT.OUTPUT + "output",
                ]);
            case "mll":
                return this.toCommandLine(fileDir, [
                    args.CORE.MAIN + args.MLL.MAIN,
                    args.MLL.CONFIG + filePath,
                ]);
            case "generator":
                return this.toCommandLine(fileDir, [
                    args.CORE.MAIN + args.GENERATOR.MAIN,
                    args.GENERATOR.CONFIG + filePath,
                ]);
            default:
                vscode.window.showErrorMessage(`EvoAl cannot run files of type '.${fileEnding}'.`);
                return "";
        }
    }

    public buildEvalScript(filePath: string | undefined): string {
        if (!this.checkPreconditions(filePath)) {
            return "";
        }

        const fileDir: string = path.dirname(filePath!);
        const args = this.evoal_args;
        //TODO: target points file (args.OPT.EVAL['TARGET-FILE'])
        return this.toCommandLine(fileDir, [
            args.CORE.MAIN + args.OPT.EVAL.MAIN,
            args.OPT.CONFIG + filePath,
            this.optional(args.MLL.DATA, this.workspaceValue('dataFile')),
            args.OPT.EVAL.ITERATIONS + (this.num_iterations ?? 10),
            args.OPT.OUTPUT + "output",
        ]);
    }

    public buildSurrogateScript(filePath: string | undefined): string {
        if (!this.checkPreconditions(filePath)) {
            return "";
        }

        const fileDir: string = path.dirname(filePath!);
        const args = this.evoal_args;
        return this.toCommandLine(fileDir, [
            args.CORE.MAIN + args.OPT.MAIN,
            args.OPT.CONFIG + filePath,
            this.optional(args.MLL.DATA, this.workspaceValue('dataFile')),
            this.optional(args.MLL.PRETRAINED, this.workspaceValue('psonFile')),
            this.optional(args.MLL.CONFIG, this.workspaceValue('mllFile')),
            args.OPT.OUTPUT + "output",
        ]);
    }

    public loadConfiguration() {
        const config: vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration('evoal');
        this.evoalHome = config.get<string>('home');
        if (this.evoalHome) {
            this.env.EVOAL_HOME = this.evoalHome;
        } else {
            delete this.env.EVOAL_HOME;
        }
        this.logging_level = config.get<string>('logging');
        this.num_iterations = config.get<number>('evaluations');
        this.search_path_setting = config.get<string[]>('search-path.folders') ?? [];
        if (config.get<boolean>('debug')) {
            this.env.EVOAL_DEBUG = 'true';
        } else {
            delete this.env.EVOAL_DEBUG;
        }
    }

    public showEvoAlHomeError() {
        if (!this.evoalHome || this.evoalHome == "") {
            vscode.window.showErrorMessage('Path to EvoAl Home is not set. Please configure the EvoAl Home path in your settings.');
        }
    }

    private checkPreconditions(filePath: string | undefined): boolean {
        if (!filePath) {
            vscode.window.showErrorMessage("No file selected to run.");
            return false;
        }
        if (!this.evoalHome) {
            // the caller already reports the missing home via showEvoAlHomeError
            return false;
        }
        return true;
    }

    /**
     * Assembles the command line: the run script, the execution folder, the
     * application-specific arguments, then the common logging and search-path arguments.
     * Undefined arguments are skipped.
     */
    private toCommandLine(fileDir: string, specific: (string | undefined)[]): string {
        const args = this.evoal_args;
        const all: (string | undefined)[] = [
            ...specific,
            this.optional(args.CORE.LOGGING, this.logging_level),
            args.CORE.SEARCH_PATH + this.searchPath(fileDir),
        ];

        return [SCRIPT_PATH, fileDir, ...all.filter((a): a is string => !!a)]
            .map(a => this.quote(a))
            .join(' ');
    }

    /** The folder of the executed file followed by the user's configured search path. */
    private searchPath(fileDir: string): string {
        const folders = [fileDir, ...this.search_path_setting]
            .filter(f => f && f.trim() !== '')
            .map(f => f.startsWith('~') ? path.join(process.env.HOME ?? '', f.slice(1)) : f);
        return [...new Set(folders)].join(path.delimiter);
    }

    /** Returns `prefix + value`, or undefined if the value is not set. */
    private optional(prefix: string, value: string | undefined): string | undefined {
        return value ? prefix + value : undefined;
    }

    private workspaceValue(key: string): string | undefined {
        return this.context.workspaceState.get<string>(key);
    }

    private quote(arg: string): string {
        return `"${arg.replace(/(["\\$`])/g, '\\$1')}"`;
    }

    private loadEvoAlArgs(): any {
        return JSON.parse(fs.readFileSync(ARGS_PATH, 'utf-8'));
    }
}
