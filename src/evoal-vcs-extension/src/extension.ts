import * as vscode from 'vscode';
import { exec } from 'child_process';
import { ScriptBuilder } from './script-builder';
import * as fs from 'fs';
import * as path from 'path';
import { ReadRun } from './visualisation/read-run';
import { Run } from './model/run';
import { Dashboard } from './visualisation/dashboard';

// This method is called when your extension is activated
export function activate(context: vscode.ExtensionContext) {

	console.log('Congratulations, your extension "evoal" is now active!');

	const scriptBuilder:ScriptBuilder = new ScriptBuilder(context);

	const outputChannel:vscode.OutputChannel = vscode.window.createOutputChannel("EvoAL Output");

	const run:vscode.Disposable = vscode.commands.registerCommand('evoal.runAlg', async (uri?: vscode.Uri) => {
		scriptBuilder.showEvoAlHomeError();
        const filePath:string = (uri?.fsPath || vscode.window.activeTextEditor?.document.fileName) ?? '';
		const extension:string = filePath.split('.').pop() ?? '';
		console.log("extension IN RUN SCRIPT: ", extension);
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

		//TODO switch for generator files?
		const readRun:ReadRun = new ReadRun();
		let r:Run = await readRun.readRun(extension);
		Dashboard.createOrShow(context.extensionUri, r);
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

	const runWithSurrogate:vscode.Disposable = vscode.commands.registerCommand('evoal.runWithSurrogate', (uri?: vscode.Uri) => {
		scriptBuilder.showEvoAlHomeError();
        const filePath:string|undefined = uri?.fsPath || vscode.window.activeTextEditor?.document.fileName;
		if(!context.workspaceState.get('surrogateFolder')) {
			setSurrogateFolder(context, uri);
		}
		const script:string = scriptBuilder.buildSurrogateScript(filePath);
		const env:any = scriptBuilder.getEnv();
        exec(script, {env}, (error, stdout, stderr) => {
            if (error) {
				outputChannel.appendLine(`Output:\n${stderr}`);
                return; 
	        }
			outputChannel.appendLine(`Output:\n${stdout}`);
		});
	});

	let setSurrogateFolderCommand = vscode.commands.registerCommand('evoal.setSurrogateFolder', (resource?: vscode.Uri) => {
		setSurrogateFolder(context, resource);
	});

	// Status Bar Run Option
    const runStatusBarItem:vscode.StatusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    runStatusBarItem.text = '$(play) Run';
	context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(() => {updateRunStatusBarItem(runStatusBarItem);}));
	updateRunStatusBarItem(runStatusBarItem);

	context.subscriptions.push(run);
	context.subscriptions.push(runEvaluation);
	context.subscriptions.push(runWithSurrogate);
	context.subscriptions.push(setSurrogateFolderCommand);

	//re-fetch configuration if settings are changed
	vscode.workspace.onDidChangeConfiguration((event) => {
		if (event.affectsConfiguration('evoal.home') || event.affectsConfiguration('evoal.logging')||event.affectsConfiguration('evoal.debug')
		|| event.affectsConfiguration('evoal.evaluations')) {
			scriptBuilder.loadConfiguration();
		}
	});

	if (vscode.window.registerWebviewPanelSerializer) {
		// Make sure we register a serializer in activation event
		vscode.window.registerWebviewPanelSerializer(Dashboard.viewType, {
			async deserializeWebviewPanel(webviewPanel: vscode.WebviewPanel, state: unknown) {
				console.log(`Got state: ${state}`);
				// Reset the webview options so we use latest uri for `localResourceRoots`.
				webviewPanel.webview.options = Dashboard.getWebviewOptions(context.extensionUri);
				Dashboard.revive(webviewPanel, context.extensionUri);
			}
		});
	}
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

async function setSurrogateFolder(context: vscode.ExtensionContext, resource?: vscode.Uri) {
	// Prompt user to select a folder
	const folderUri = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true });
	
	if (folderUri && folderUri.length > 0) {
	  const folderPath = folderUri[0].fsPath;
	  
	  // Find .mll and .pson files in the folder
	  const mllFiles = findFilesWithExtension(folderPath, '.mll');
	  const psonFiles = findFilesWithExtension(folderPath, '.pson');
	  const dataFiles = findFilesWithExtension(folderPath, '');
  
	  // Handle multiple .mll files
	  const selectedMllFile = await selectFileFromList(mllFiles, '.mll');
	  if (selectedMllFile) {
		await context.workspaceState.update('mllFile', selectedMllFile);
		vscode.window.showInformationMessage(`Associated .mll file: ${selectedMllFile}`);
	  } else {
		return;
	  }
  
	  // Handle multiple .pson files
	  const selectedPsonFile = await selectFileFromList(psonFiles, '.pson');
	  if (selectedPsonFile) {
		await context.workspaceState.update('psonFile', selectedPsonFile);
		vscode.window.showInformationMessage(`Associated .pson file: ${selectedPsonFile}`);
	  } else {
		return;
	  }

	  // Handle multiple potential data sources
	  const selectedDataFile = await selectFileFromList(dataFiles, '');
	  if (selectedDataFile) {
		await context.workspaceState.update('dataFile', selectedDataFile);
		vscode.window.showInformationMessage(`Associated data file: ${selectedDataFile}`);
	  } else {
		return;
	  }

	  // Update workspace state with the selected folder path
	  await context.workspaceState.update('surrogateFolder', folderPath);
	  vscode.window.showInformationMessage(`Folder associated: ${folderPath}`);
	}
  }
  
// Helper function to find files with a specific extension in a folder
function findFilesWithExtension(folderPath: string, extension: string): string[] {
	try {
	  return fs.readdirSync(folderPath)
		.filter(file => file.endsWith(extension))
		.map(file => path.join(folderPath, file));
	} catch (error) {
	  vscode.window.showErrorMessage(`Error reading folder: ${error}`);
	  return [];
	}
  }
  
  // Helper function to select a file from a list (or auto-select if only one file)
  async function selectFileFromList(files: string[], extension: string): Promise<string | undefined> {
	if (files.length === 1) {
	  return files[0]; 
	} else if (files.length > 1) {
	  // Prompt user to select from multiple files
	  const selectedFile = await vscode.window.showQuickPick(files, {
		placeHolder: `Select a ${extension} file`,
	  });
	  return selectedFile;
	}
	// If no files found, return undefined
	vscode.window.showWarningMessage(`No ${extension} files found in the selected folder.`);
	return undefined;
  }