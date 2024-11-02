// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';
import { exec } from 'child_process';

// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {

	// Use the console to output diagnostic information (console.log) and errors (console.error)
	// This line of code will only be executed once when your extension is activated
	console.log('Congratulations, your extension "evoal" is now active!');

	// Get EvoAl home path
	const config:vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration('evoal');
	const evoalHome:string|undefined = config.get<string>('home');
	const outputChannel:vscode.OutputChannel = vscode.window.createOutputChannel("EvoAL Output");

	if (!evoalHome) {
		vscode.window.showErrorMessage('EvoAl Home is not set. Please configure the EvoAl Home path in your settings.');
		return;
	}

	const run_opt:vscode.Disposable = vscode.commands.registerCommand('optlang.runAlg', (uri?: vscode.Uri) => {
        const filePath:string|undefined = uri?.fsPath || vscode.window.activeTextEditor?.document.fileName;
		if (!filePath) {
            vscode.window.showErrorMessage("No file selected to run.");
            return;
        }
		var path = require('path');
		const fileDir:string = path.dirname(filePath); 
        // Execute a script to run the DSL file
        exec(`${evoalHome}/bin/evoal-search.sh "${fileDir}" "${filePath}" output`, (error, stdout, stderr) => {
            if (error) {
				outputChannel.appendLine(`Output:\n${stdout}`);
                return; // Use the mllang command
	        }
			outputChannel.appendLine(`Output:\n${stdout}`);
		});
	});

	const train_model:vscode.Disposable = vscode.commands.registerCommand('mllang.train', (uri?: vscode.Uri) => {
        const filePath:string|undefined = uri?.fsPath || vscode.window.activeTextEditor?.document.fileName;
		if (!filePath) {
            vscode.window.showErrorMessage("No file selected to run.");
            return;
        }
		var path = require('path');
		const fileDir:string = path.dirname(filePath); 
        // Execute a script to run the DSL file
        exec(`${evoalHome}/bin/evoal-training.sh "${fileDir}" "${filePath}"`, (error, stdout, stderr) => {
            if (error) {
				outputChannel.appendLine(`Output:\n${stdout}`);
                return;
            }
			outputChannel.appendLine(`Output:\n${stdout}`);
        });
    });

	const generate_data:vscode.Disposable = vscode.commands.registerCommand('genlang.generate', (uri?: vscode.Uri) => {
        const filePath:string|undefined = uri?.fsPath || vscode.window.activeTextEditor?.document.fileName;
		if (!filePath) {
            vscode.window.showErrorMessage("No file selected to run.");
            return;
        }
		var path = require('path');
		const fileDir:string = path.dirname(filePath); 
        // Execute a script to run the DSL file
        exec(`${evoalHome}/bin/evoal-generator.sh "${fileDir}" "${filePath}"`, (error, stdout, stderr) => {
            if (error) {
				outputChannel.appendLine(`Output:\n${stdout}`);
                return;
            }
			outputChannel.appendLine(`Output:\n${stdout}`);
        });
    });

	// Play in status bar
    const runStatusBarItem:vscode.StatusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    runStatusBarItem.text = '$(play) Run';
	context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(() => {updateRunStatusBarItem(runStatusBarItem);}));
	updateRunStatusBarItem(runStatusBarItem);

	context.subscriptions.push(run_opt);
	context.subscriptions.push(train_model);
	context.subscriptions.push(generate_data);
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
