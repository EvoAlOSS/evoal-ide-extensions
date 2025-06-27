import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

export class ScriptBuilder {
    private evoalHome: string | undefined;
    private logging_level: string | undefined;
    private num_iterations:Number|undefined;
    private env:any= { ...process.env };
    private evoal_args:any;
    private context:vscode.ExtensionContext;
  
    constructor(context:vscode.ExtensionContext) {
        this.loadConfiguration();
        this.evoal_args = this.loadEvoAlArgs();
        this.context = context;
    }

    public getEnv():any {
        return this.env;
    }
  
    public buildRunScript(filePath:string|undefined): string {
        if (!filePath) {
            vscode.window.showErrorMessage("No file selected to run.");
            return "";
        }
        var path = require('path');
		const fileDir:string = path.dirname(filePath); 
        const fileEnding:string = path.extname(filePath).slice(1);
        const script = this.generateRunScript(filePath, fileDir, fileEnding);
        return script;
    }

    public buildEvalScript(filePath:string|undefined): string {
        if (!filePath) {
            vscode.window.showErrorMessage("No file selected to run.");
            return "";
        }
        var path = require('path');
		const fileDir:string = path.dirname(filePath); 
        const logging = this.evoal_args.CORE.LOGGING + this.logging_level;
        const script_path = path.resolve(__dirname, '../bland_script.sh');
        const eval_main:string = this.evoal_args.CORE.MAIN + this.evoal_args.OPT.EVAL.MAIN;
        const iterations:string = this.evoal_args.OPT.EVAL.ITERATIONS+this.num_iterations;
        const data_file:string = this.evoal_args.MLL.DATA + (this.context.workspaceState.get<string>('dataFile')??"")
        const opt_file:string = this.evoal_args.OPT.CONFIG + filePath;
        const output_folder:string = this.evoal_args.OPT.OUTPUT + "output";
        //TODO with surrogate? + SEARCH PATH + ADD EVAL #s! + TARGET!
        return `"${script_path}" "${fileDir}" "${eval_main}" "${opt_file}" "${data_file}" "${iterations}" "${output_folder}" "${logging}"`;
    }

    public buildSurrogateScript(filePath:string|undefined): string {
        if (!filePath) {
            vscode.window.showErrorMessage("No file selected to run.");
            return "";
        }
        var path = require('path');
		const fileDir:string = path.dirname(filePath); 
        const logging = this.evoal_args.CORE.LOGGING + this.logging_level;
        const script_path = path.resolve(__dirname, '../bland_script.sh');
        const opt_main:string = this.evoal_args.CORE.MAIN + this.evoal_args.OPT.MAIN;
        const opt_file:string = this.evoal_args.OPT.CONFIG + filePath;
        const data_file:string = this.evoal_args.MLL.DATA + (this.context.workspaceState.get<string>('dataFile')??"")
        const output_folder:string = this.evoal_args.OPT.OUTPUT + "output";
        let search_paths : string[] = [];
        search_paths.push(fileDir+"/");
        const pretrained_model:string = this.evoal_args.MLL.PRETRAINED + (this.context.workspaceState.get<string>('psonFile')??"");
        const mll_config:string = this.evoal_args.MLL.CONFIG + (this.context.workspaceState.get<string>('mllFile')??"");
        const search_path = this.evoal_args.CORE.SEARCH_PATH + search_paths.join(path.delimiter);
        return `"${script_path}"  "${fileDir}" "${opt_main}" "${search_path}" "${opt_file}" "${data_file}" "${pretrained_model}" "${mll_config}" "${output_folder}" "${logging}"`;
    }

    private generateRunScript(filePath:string, fileDir:string, fileEnding:string):string {
        const logging = this.evoal_args.CORE.LOGGING + this.logging_level;
        const script_path = path.resolve(__dirname, '../bland_script.sh');
        //TODO SEARCH PATH
        let search_paths : string[] = [];
        let search_path:any;
        search_paths.push(fileDir+"/"); 
        switch (fileEnding) {
            case "ol":
                const opt_main:string = this.evoal_args.CORE.MAIN + this.evoal_args.OPT.MAIN;
                const opt_file:string = this.evoal_args.OPT.CONFIG + filePath;
                const output_folder:string = this.evoal_args.OPT.OUTPUT + "output";
                const data_file:string = this.evoal_args.MLL.DATA + (this.context.workspaceState.get<string>('dataFile')??"")
                search_path = this.evoal_args.CORE.SEARCH_PATH + search_paths.join(path.delimiter);
                return `"${script_path}" "${fileDir}" "${opt_main}" "${opt_file}" "${data_file}" "${output_folder}" "${logging}" "${search_path}"`;
            case "mll":
                const mll_main:string = this.evoal_args.CORE.MAIN + this.evoal_args.MLL.MAIN;
                const mll_file:string = this.evoal_args.MLL.CONFIG + filePath;
                search_path = this.evoal_args.CORE.SEARCH_PATH + search_paths.join(path.delimiter);
                return `"${script_path}" "${fileDir}" "${mll_main}" "${mll_file}" "${logging}" "${search_path}"`;
            case "generator":
                const gen_main:string = this.evoal_args.CORE.MAIN + this.evoal_args.GENERATOR.MAIN;
                const gen_file:string = this.evoal_args.GENERATOR.CONFIG + filePath;
                search_path = this.evoal_args.CORE.SEARCH_PATH + search_paths.join(path.delimiter);
                return `"${script_path}" "${fileDir}" "${gen_main}" "${gen_file}" "${logging}" "${search_path}"`;
            default:
                return "";
        }
    }

    public loadConfiguration() {
        const config:vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration('evoal');
        this.evoalHome = config.get<string>('home');
        this.env.EVOAL_HOME = this.evoalHome;
        this.logging_level = config.get<string>('logging');
        const debug:boolean|undefined = config.get<boolean>('debug');
        this.num_iterations = config.get<Number>('evaluations');
        if (debug) {
            this.env.EVOAL_DEBUG = 'true';
        } else {
            delete this.env.EVOAL_DEBUG; 
        }
    }

    private loadEvoAlArgs():any  {
        if (!this.evoalHome || this.evoalHome=="") {
            return;
        } 
        const jsonPath = path.resolve(__dirname, '../../evoal_args.json');
        const fileContents = fs.readFileSync(jsonPath, 'utf-8');
        return JSON.parse(fileContents);
    }

    Activating extension 'undefined_publisher.evoal-dsl' failed: ENOENT: no such file or directory, open '/Users/laurenpaul/Documents/dfki/evoal-ide-extensions/src/evoal-dsl/out/evoal_args.json'.

    public showEvoAlHomeError() {
        if (!this.evoalHome || this.evoalHome == "") {
            vscode.window.showErrorMessage('Path to EvoAl Home is not set. Please configure the EvoAl Home path in your settings.');
        }
    }
}