import * as vscode from 'vscode';
import { Run } from '../model/run.js';
import { ChartBuilder } from '../visualisation/charts/chart-builder.js';
import { ChartConfig } from './charts/chart-config.js';
import { Space } from '../model/space.js';
import { ChartTemplate } from './charts/chart-template.js';

export class Dashboard {

    /**
	 * Track the currently panel. Only allow a single panel to exist at a time.
	 */
	public static currentPanel: Dashboard | undefined;
	private readonly _panel: vscode.WebviewPanel;
	private readonly _extensionUri: vscode.Uri;
	private _disposables: vscode.Disposable[] = [];
    public static readonly viewType = 'dash';
    public run:Run | undefined;

    public configuredCharts:ChartConfig[] = [];
    public currentId:number = 0;


    private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri, run?:Run) {
		this._panel = panel;
		this._extensionUri = extensionUri;
        this.run = run ?? undefined;

		// Set the webview's initial html content
		this._update(run);

		// Listen for when the panel is disposed
		// This happens when the user closes the panel or when the panel is closed programmatically
		this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

		// Update the content based on view changes
		this._panel.onDidChangeViewState(
			() => {
				if (this._panel.visible) {
					this._update(run);
				}
			},
			null,
			this._disposables
		);

        this._panel.webview.onDidReceiveMessage((message) => {
            switch (message.type) {
                case 'dom-ready':
                    console.log("DOM READY EVENT!");
                    this.initialiseCharts(run);
                    break;
                case 'add-chart':
                    console.log("ADD MESSAGE RECEIVED:", message);
                    if (message.chartType === "GENBOX" || message.chartType === "HEATMAPCOR" || message.chartType === "HEATMAPCOV" || this.validateDimensions([message.x, message.y], run)) {
                        const chartConfig = new ChartConfig(message.chartType, message.x, message.y);
                        const chartBuilder = new ChartBuilder();
                        console.log("creating chart with id: ", this.currentId);
                        const chartTemplate:ChartTemplate = chartBuilder.getTemplate(chartConfig, run, this.currentId);
                        this._panel.webview.postMessage({ type: 'add-chart',  data: chartTemplate});
                        chartConfig.id = this.currentId;
                        this.configuredCharts.push(chartConfig);
                        this.updateChartConfigurations();
                        this.currentId++;
                        break;
                    } else {
                        vscode.window.showErrorMessage(`Invalid dimension names!`);
                        break;
                    }
                case 'remove-chart':
                    if (message.id !== undefined) {
                        console.log("removing chart ", message.id);
                        this.configuredCharts = this.configuredCharts.filter((config) => config.id !== message.id);
                        this.updateChartConfigurations();
                    }
                    break;
            }
        });
    }

    public getChartConfigurations():void {
        console.log("loading charts from settings");
        const workspaceConfigurations = vscode.workspace.getConfiguration('evoal');
        this.configuredCharts = workspaceConfigurations.get('chartConfigs', []); 
        this.updateChartIds();
    }

    public updateChartConfigurations():void {
        const workspaceConfigurations = vscode.workspace.getConfiguration('evoal');
        workspaceConfigurations.update('chartConfigs', this.configuredCharts, vscode.ConfigurationTarget.Workspace)
            .then(() => {
                console.log('Chart configurations saved.');
            }, (error) => {
                console.error('Failed to save chart configurations:', error);
            });
    }

    public updateChartIds():void {
        let i:number = 0;
        for (; i<this.configuredCharts.length; i++) {
            this.configuredCharts[i].id = i;
        }
        this.currentId = i; 
        this.updateChartConfigurations();
    }

    public validateDimensions(dims:string[], run:Run|undefined):boolean {
        if (run === undefined) {return false;}
        for (let dim of dims) {
            if (!this.validateDimension(dim, run.searchSpace) && !this.validateDimension(dim, run.objectiveSpace)) {
                return false;
            }
        }
        return true;
    }

    public validateDimension(dim:string, space:Space) {
        for (let el of space.dims) {
            if (dim === el.name) {return true;}
        }
        return false;
    }

    public static createOrShow(extensionUri: vscode.Uri, run:Run) {
		const column = vscode.window.activeTextEditor
			? vscode.window.activeTextEditor.viewColumn
			: undefined;

		// If we already have a panel, show it.
		if (Dashboard.currentPanel) {
            console.log("REVEALING panel");
			Dashboard.currentPanel._panel.reveal(column);
			return;
		}

		// Otherwise, create a new panel.
        console.log("CREATING panel");
		const panel = vscode.window.createWebviewPanel(
			Dashboard.viewType,
			'Optimisation Dashboard',
			column || vscode.ViewColumn.One,
			{
                enableScripts: true,
                retainContextWhenHidden: true
              }
		);
		Dashboard.currentPanel = new Dashboard(panel, extensionUri, run);
	}

    public static getWebviewOptions(extensionUri: vscode.Uri): vscode.WebviewOptions {
        return {
            // Enable javascript in the webview
            enableScripts: true
        };
    }

	public static revive(panel: vscode.WebviewPanel, extensionUri: vscode.Uri) {
        console.log("REVIVING panel");
		Dashboard.currentPanel = new Dashboard(panel, extensionUri);
	}

    public dispose() {
        console.log("DISPOSING panel");
		Dashboard.currentPanel = undefined;

		// Clean up our resources
		this._panel.dispose();

		while (this._disposables.length) {
			const x = this._disposables.pop();
			if (x) {
				x.dispose();
			}
		}
	}

    private initialiseCharts(run:Run|undefined) {
        console.log("INITIALISING CHARTS");
        this.getChartConfigurations();

        // Add pre-configured charts to webview AFTER the delay
        for (let config of this.configuredCharts) {
            console.log(config);
            console.log("Building chart and posting add message...");
            const chartBuilder = new ChartBuilder();
            const chartTemplate: ChartTemplate = chartBuilder.getTemplate(config, run, config.id);
            this._panel.webview.postMessage({ type: 'add-chart', data: chartTemplate });
        }
    }

	private _update(run:Run|undefined) {
        console.log("updating panel...");
		const webview = this._panel.webview;
        this._updateDash(webview, run)
            .catch(err => console.log("[EvoalDashboard] Failed to update dash", err));
	}

	private async _updateDash(webview: vscode.Webview, run:Run|undefined) {
		this._panel.title = 'Run Dashboard';
		this._panel.webview.html = await this._getHtmlForWebview(webview, run);
	}

    private makeTable(run:Run|undefined) {
        if (run === undefined) {return "";}
        let searchSpaceCols:string = run.searchSpace.dims.flatMap((dim) => {
            return `<th>${dim.name}</th>`;
        }).join('');
    
        let objectiveSpaceCols:string = run.objectiveSpace.dims.flatMap((dim) => {
            return `<th>${dim.name}</th>`;
        }).join('');
    
        const tableRows:string = run.generations.flatMap((generation) => {
            // Add a row for each History entry in the Generation
            return generation.entries.map((entry) => {
                // Generate <td> cells for searchSpace
                const searchSpaceCells = entry.searchSpace
                    .map(item => `<td>${item}</td>`)
                    .join('');
        
                // Generate <td> cells for objectiveSpace
                const objectiveSpaceCells = entry.objectiveSpace
                    .map(item => `<td>${item}</td>`)
                    .join('');
        
                // Create the row with all cells
                return `
                    <tr>
                        <td>${generation.generationNumber}</td>
                        ${searchSpaceCells}
                        ${objectiveSpaceCells}
                        <td>${entry.individual.id}</td>
                    </tr>
                `;
            });
        }).join(''); 


        return `<table>
                    <thead>
                        <tr>
                            <th>Generation Number</th>
                        ${searchSpaceCols}
                        ${objectiveSpaceCols}
                            <th>Individual</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${tableRows}
                    </tbody>
                </table>`;
    }

    private dataDropDowns(run:Run | undefined):string {
        if (run === undefined) {return "";}
        let allDimNames:string[] = run.searchSpace.dims.concat(run.objectiveSpace.dims).map(dim => dim.name);
        console.log(allDimNames);
        return allDimNames.map((name:string) => {
            return `<option value=${name}>${name}</option>`;
        }).join('');
    }

	private async _getHtmlForWebview(webview: vscode.Webview, run:Run|undefined) {
		// Local path to main script run in the webview
		const scriptPathOnDisk = vscode.Uri.joinPath(this._extensionUri, 'src', 'visualisation', 'media', 'main.js');
        
		// And the uri we use to load this script in the webview
		const scriptUri = webview.asWebviewUri(scriptPathOnDisk);

		// Local path to css styles
		const stylePath = vscode.Uri.joinPath(this._extensionUri, 'src', 'visualisation', 'media', 'style.css');

		// Uri to load styles into webview
		const stylePathUri = webview.asWebviewUri(stylePath);

        const table = this.makeTable(run);
        const dataDropDown = this.dataDropDowns(run);
        console.log("dropdowns: ", dataDropDown);

		return `<!DOCTYPE html>
			<html lang="en">
			<head>
				<meta charset="UTF-8">

				<!--
					Use a content security policy to only allow loading images from https or from our extension directory,
					and only allow scripts that have a specific nonce.
				-->
				<!--<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; img-src ${webview.cspSource} https:; script-src ${webview.cspSource} https:;">
                -->
				<meta name="viewport" content="width=device-width, initial-scale=1.0">

				 <link href="${stylePathUri}" rel="stylesheet" type="text/css">
				<title>Dash</title>
			</head>
			<body>
				<h1>Run Data Viewer</h1>

				<div class="collapsible-container">
                    <button class="button collapsible">Hide Table</button>
                    <button class="button add-chart-button">+</button>
				</div>

                <div id="chartModal" class="modal">
                    <div class="modal-content">
                        <span class="close-btn">&times;</span>
                        <form id="chartForm">
                            <h2>Add a Chart</h2>
                            <label for="chartType">Chart Type:</label>
                            <select id="chartType" name="chartType">
                                <option value="GENBOX">Generations Boxplot</option>
                                <option value="2D-SCATTER">Scatter Plot</option>
                                <option value="HEATMAPCOR">Correlation Heatmap</option>
                                <option value="HEATMAPCOV">Covariance Heatmap</option>
                            </select>

                            <div id="scatterOptions" style="display: none; margin-top: 10px;">
                                <label for="xAxis">X-Axis Data:</label>
                                <select id="xAxis" name="xAxis">
                                    ${dataDropDown}
                                </select>
                                
                                <label for="yAxis">Y-Axis Data:</label>
                                <select id="yAxis" name="yAxis">
                                    ${dataDropDown}
                                </select>
                            </div>

                            <button type="submit">Add Chart</button>
                        </form>
                    </div>
                </div>

				<!-- Table Section -->
				<div class=content>
				    ${table}
				</div>

				<div id="chartContainer">
				</div>

                <script src="https://cdn.jsdelivr.net/npm/plotly.js-dist@2.18.2/plotly.min.js"></script>
                <script src=${scriptUri}></script>
			</body>
			</html>`;
	}
}