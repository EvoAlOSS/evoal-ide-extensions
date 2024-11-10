// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';
import { exec } from 'child_process';
import { ScriptBuilder } from './script-builder';

// This method is called when your extension is activated
export function activate(context: vscode.ExtensionContext) {

	console.log('Congratulations, your extension "evoal" is now active!');

	const scriptBuilder:ScriptBuilder = new ScriptBuilder();

	const outputChannel:vscode.OutputChannel = vscode.window.createOutputChannel("EvoAL Output");

	const run:vscode.Disposable = vscode.commands.registerCommand('evoal.runAlg', (uri?: vscode.Uri) => {
		scriptBuilder.showEvoAlHomeError();
        const filePath:string|undefined = uri?.fsPath || vscode.window.activeTextEditor?.document.fileName;
		const script:string = scriptBuilder.buildRunScript(filePath);
		const env:any = scriptBuilder.getEnv();

        // Execute a script to run the DSL file
        exec(script, {env}, (error, stdout, stderr) => {
            if (error) {
				outputChannel.appendLine(`Output:\n${stderr}`);
                return; 
	        }
			outputChannel.appendLine(`Output:\n${stdout}`);
		});
	});

	const runEvaluation:vscode.Disposable = vscode.commands.registerCommand('evoal.runEval', (uri?: vscode.Uri) => {
		scriptBuilder.showEvoAlHomeError();
        const filePath:string|undefined = uri?.fsPath || vscode.window.activeTextEditor?.document.fileName;
		const script:string = scriptBuilder.buildEvalScript(filePath);
		const env:any = scriptBuilder.getEnv();
        // Execute a script to run the DSL file
        exec(script, {env}, (error, stdout, stderr) => {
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

	context.subscriptions.push(run);
	context.subscriptions.push(runEvaluation);

	//re-fetch configuration if settings are changed
	vscode.workspace.onDidChangeConfiguration((event) => {
		if (event.affectsConfiguration('evoal.home') || event.affectsConfiguration('evoal.logging')||event.affectsConfiguration('evoal.debug')
		|| event.affectsConfiguration('evoal.evaluations')) {
			scriptBuilder.loadConfiguration();
		}
	});
}

export function deactivate() {}

// Function to update the command and show/hide the status bar item
function updateRunStatusBarItem (runStatusBarItem:vscode.StatusBarItem): void {
	const editor:vscode.TextEditor|undefined = vscode.window.activeTextEditor;
	if (editor) {
		const fileName:string = editor.document.fileName;
		if (fileName.endsWith('.ol') || fileName.endsWith('.mll') || fileName.endsWith('.generator')) {
			console.log("recognised runnable file")
			runStatusBarItem.command = 'evoal.runAlg';
			runStatusBarItem.tooltip = 'Run';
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
