import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

export class ScriptBuilder {
    private evoalHome: string | undefined;
    private logging_level: string | undefined;
    private num_iterations:Number|undefined;
    private env:any= { ...process.env };
    private evoal_args:any;
  
    constructor() {
        this.loadConfiguration();
        this.evoal_args = this.loadEvoAlArgs();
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
        const opt_file:string = this.evoal_args.OPT.CONFIG + filePath;
        const output_folder:string = this.evoal_args.OPT.OUTPUT + "output";
        //TODO with surrogate? + SEARCH PATH + ADD EVAL #s! + TARGET!
        return `"${script_path}" "${fileDir}" "${eval_main}" "${opt_file}" "${iterations}" "${output_folder}" "${logging}"`;
    }

    private generateRunScript(filePath:string, fileDir:string, fileEnding:string):string {
        const logging = this.evoal_args.CORE.LOGGING + this.logging_level;
        const script_path = path.resolve(__dirname, '../bland_script.sh');
        switch (fileEnding) {
            case "ol":
                const opt_main:string = this.evoal_args.CORE.MAIN + this.evoal_args.OPT.MAIN;
                const opt_file:string = this.evoal_args.OPT.CONFIG + filePath;
                const output_folder:string = this.evoal_args.OPT.OUTPUT + "output";
                //TODO with surrogate? + SEARCH PATH
                return `"${script_path}" "${fileDir}" "${opt_main}" "${opt_file}" "${output_folder}" "${logging}"`;
            case "mll":
                const mll_main:string = this.evoal_args.CORE.MAIN + this.evoal_args.MLL.MAIN;
                const mll_file:string = this.evoal_args.MLL.CONFIG + filePath;
                return `"${script_path}" "${fileDir}" "${mll_main}" "${mll_file}" "${logging}"`;
            case "generator":
                const gen_main:string = this.evoal_args.CORE.MAIN + this.evoal_args.GENERATOR.MAIN;
                const gen_file:string = this.evoal_args.GENERATOR.CONFIG + filePath;
                return `"${script_path}" "${fileDir}" "${gen_main}" "${gen_file}" "${logging}"`;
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
        //const jsonPath = path.resolve(this.evoalHome, 'evoal_args.json');
        const jsonPath = path.resolve(__dirname, '../evoal_args.json');
        const fileContents = fs.readFileSync(jsonPath, 'utf-8');
        return JSON.parse(fileContents);
    }

    public showEvoAlHomeError() {
        if (!this.evoalHome || this.evoalHome == "") {
            vscode.window.showErrorMessage('Path to EvoAl Home is not set. Please configure the EvoAl Home path in your settings.');
        }
    }
}