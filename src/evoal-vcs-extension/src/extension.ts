// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';
import { exec } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';


let evoalHome: string | undefined;
let logging_level: string | undefined;
let env:any= { ...process.env };
let evoal_args:any;

// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {

	// Use the console to output diagnostic information (console.log) and errors (console.error)
	// This line of code will only be executed once when your extension is activated
	console.log('Congratulations, your extension "evoal" is now active!');

	// load configuration and evoal args
	loadConfiguration();
	evoal_args=loadEvoAlArgs();
	console.log(evoal_args.OPT.MAIN);

	const outputChannel:vscode.OutputChannel = vscode.window.createOutputChannel("EvoAL Output");

	const run_opt:vscode.Disposable = vscode.commands.registerCommand('optlang.runAlg', (uri?: vscode.Uri) => {
		showEvoAlHomeError();
        const filePath:string|undefined = uri?.fsPath || vscode.window.activeTextEditor?.document.fileName;
		if (!filePath) {
            vscode.window.showErrorMessage("No file selected to run.");
            return;
        }
		var path = require('path');
		const fileDir:string = path.dirname(filePath); 
        // Execute a script to run the DSL file
        exec(`${evoalHome}/bin/evoal-search.sh "${fileDir}" "${filePath}" output "${evoal_args.CORE.LOGGING}""${logging_level}"`, 
			{env}, (error, stdout, stderr) => {
            if (error) {
				outputChannel.appendLine(`Output:\n${stderr}`);
                return; 
	        }
			outputChannel.appendLine(`Output:\n${stdout}`);
		});
	});

	const train_model:vscode.Disposable = vscode.commands.registerCommand('mllang.train', (uri?: vscode.Uri) => {
		showEvoAlHomeError();
        const filePath:string|undefined = uri?.fsPath || vscode.window.activeTextEditor?.document.fileName;
		if (!filePath) {
            vscode.window.showErrorMessage("No file selected to run.");
            return;
        }
		var path = require('path');
		const fileDir:string = path.dirname(filePath); 
        // Execute a script to run the DSL file
        exec(`${evoalHome}/bin/evoal-training.sh "${fileDir}" "${filePath}" "${evoal_args.CORE.LOGGING}""${logging_level}"`, {env}, (error, stdout, stderr) => {
            if (error) {
				outputChannel.appendLine(`Output:\n${stderr}`);
                return;
            }
			outputChannel.appendLine(`Output:\n${stdout}`);
        });
    });

	const generate_data:vscode.Disposable = vscode.commands.registerCommand('genlang.generate', (uri?: vscode.Uri) => {
		showEvoAlHomeError();
        const filePath:string|undefined = uri?.fsPath || vscode.window.activeTextEditor?.document.fileName;
		if (!filePath) {
            vscode.window.showErrorMessage("No file selected to run.");
            return;
        }
		var path = require('path');
		const fileDir:string = path.dirname(filePath); 
        // Execute a script to run the DSL file
        exec(`${evoalHome}/bin/evoal-generator.sh "${fileDir}" "${filePath}" "${evoal_args.CORE.LOGGING}""${logging_level}"`, {env}, (error, stdout, stderr) => {
            if (error) {
				outputChannel.appendLine(`Output:\n${stderr}`);
                return;
            }
			outputChannel.appendLine(`Output:\n${stdout}`);
        });
    });

	// Status Bar Run Option
    const runStatusBarItem:vscode.StatusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    runStatusBarItem.text = '$(play) Run';
	context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(() => {updateRunStatusBarItem(runStatusBarItem);}));
	updateRunStatusBarItem(runStatusBarItem);

	context.subscriptions.push(run_opt);
	context.subscriptions.push(train_model);
	context.subscriptions.push(generate_data);

	//re-fetch configuration if settings are changed
	vscode.workspace.onDidChangeConfiguration((event) => {
		if (event.affectsConfiguration('evoal.home') || event.affectsConfiguration('evoal.logging')||event.affectsConfiguration('evoal.debug')) {
			loadConfiguration();
		}
	});
}

// This method is called when your extension is deactivated
export function deactivate() {}

// Function to update the command and show/hide the status bar item
function updateRunStatusBarItem (runStatusBarItem:vscode.StatusBarItem): void {
	const editor:vscode.TextEditor|undefined = vscode.window.activeTextEditor;
	if (editor) {
		const fileName:string = editor.document.fileName;
		if (fileName.endsWith('.ol')) {
			console.log("recognised optimisation file")
			runStatusBarItem.command = 'optlang.runAlg';
			runStatusBarItem.tooltip = 'Run Optimisation Algorithm';
			runStatusBarItem.show();
		} else if (fileName.endsWith('.mll')) {
			console.log("recognised ml file")
			runStatusBarItem.command = 'mllang.train';  
			runStatusBarItem.tooltip = 'Train Model';
			runStatusBarItem.show();
		} else if (fileName.endsWith('.generator')) {
			console.log("recognised generator file")
			runStatusBarItem.command = 'genlang.generate';
			runStatusBarItem.tooltip = 'Generate Data';
			runStatusBarItem.show();
		} else {
			console.log("file type not recognised")
			runStatusBarItem.command = '';
			runStatusBarItem.hide();
			return; 
		}
	} else {
		runStatusBarItem.hide(); 
	}
}

function loadConfiguration() {
	const config:vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration('evoal');
	evoalHome = config.get<string>('home');
	logging_level = config.get<string>('logging');
	//log_command = "-Bcore:logging="+logging_level;
	const debug:boolean|undefined = config.get<boolean>('debug');

	if (debug) {
		env.EVOAL_DEBUG = 'true';
	} else {
		delete env.EVOAL_DEBUG; 
	}
}

function showEvoAlHomeError() {
	if (!evoalHome || evoalHome == "") {
		vscode.window.showErrorMessage('Path to EvoAl Home is not set. Please configure the EvoAl Home path in your settings.');
	}
}

function loadEvoAlArgs():any  {
	if (!evoalHome || evoalHome=="") {
		return;
	} 
	const jsonPath = path.resolve(evoalHome, 'evoal_args.json');
	const fileContents = fs.readFileSync(jsonPath, 'utf-8');
	return JSON.parse(fileContents);
}
