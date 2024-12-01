import { Generation } from "../model/generation";
import { Run } from "../model/run";
import { Space } from "../model/space";
import { ChartConfig } from "./chart-config";
import { ChartData } from "./chart-data";

export class ChartBuilder {

    public getHtml(config:ChartConfig, r:Run|undefined, id:number):ChartData {
        const run = r ?? new Run(new Space([]), new Space([]));
        switch (config.chartType) {
            case "GENBOX": return this.generationBox(run, id);
            case "2D-SCATTER": return this.scatter2D(config.x, config.y, run, id);
            default: return this.generationBox(run, id);
        }
    }

    public getCharts(chartConfigs:ChartConfig[], run:Run|undefined):ChartData {
        let allCharts:ChartData = new ChartData("", "");
        let id:number = 0;
        for (let config of chartConfigs) {
            let chartData:ChartData = this.getHtml(config, run, id);
            allCharts.addChart(chartData);
            id= id + 1;
        }
        return allCharts;
    }

    public generationBox(run:Run, id:number):ChartData {
        const traces = this.createBoxplotTraces(run.generations);
        const body:string = `<div class="single-chart-container" id=${id}>
                                <button class="close-chart-btn">&times;</button>
                                <div id="chart${id}"></div>
                            </div>`;
        const script:string = `const data${id} = ${JSON.stringify(traces)};
					
					const layout${id} = {
						title: 'Boxplot of Objective Space per Generation',
						xaxis: {
							title: 'Generation',
						},
						yaxis: {
							title: 'Objective Space Value',
						},
					};

					Plotly.newPlot('chart${id}', data${id}, layout${id});`
        const data = new ChartData(body, script);
        data.ids.push(id);
        return data;
    }

    private createBoxplotTraces(generations: Generation[]): any[] {
        return generations.map((generation) => {
            // Extract objectiveSpace value from the entries of the generation
            const objectiveSpaceValues = generation.entries.flatMap((entry:any) => 
                entry.objectiveSpace[0]
            );
    
            return {
                y: objectiveSpaceValues, 
                type: 'box',            
                name: `${generation.generationNumber}`, 
            };
        });
    }

    private scatter2D(x:string, y:string, run:Run, id:number):ChartData {
        const index_x:number|undefined = this.findIndex(x, run);
        const index_y:number|undefined = this.findIndex(y, run);
        if (index_x == undefined || index_y == undefined) {
            throw new Error("Specified name not in search or objective space of run!");
        }

        const traces = this.createScatter2DTraces(run.generations, index_x, index_y);
        const body:string = `<div class="single-chart-container" id=${id}>
                                <button class="close-chart-btn">&times;</button>
                                <div id="chart${id}"></div>
                            </div>`;
        const script:string =  `const data${id} = ${JSON.stringify(traces)};
					
					const layout${id} = {
						title: 'Scatter Plot of Search Space per Generation',
						xaxis: {
							title: '${x}',
						},
						yaxis: {
							title: '${y}',
						},
					};

					Plotly.newPlot('chart${id}', data${id}, layout${id});`
        const data = new ChartData(body, script);
        data.ids.push(id);
        return data;
    }

    private createScatter2DTraces(generations: Generation[], x:number, y:number): any[] {
        return generations.map((generation) => {
            const x_vals = generation.entries.flatMap((entry:any) => {
                    if (x>= entry.searchSpace.length) {
                        let new_idx = x % entry.searchSpace.length;                        
                        return entry.objectiveSpace[new_idx]
                    }
                    else {                   
                        return entry.searchSpace[x]
                    }
                }
            );

            const y_vals = generation.entries.flatMap((entry:any) => {
                    if (y>= entry.searchSpace.length) {
                        let new_idx = y % entry.searchSpace.length;
                        return entry.objectiveSpace[new_idx]
                    }
                    else {
                        return entry.searchSpace[y]
                    }
                }
            );
    
            return {
                x: x_vals,
                y: y_vals,
                mode: 'markers',
                type: 'scatter',         
                name: `${generation.generationNumber}`,
            };
        });
    }

    private findIndex(name:string, run:Run):number|undefined {
        const searchSpaceDims = run.searchSpace.dims;
        const objectiveSpaceDims = run.objectiveSpace.dims;
        const allDims = searchSpaceDims.concat(objectiveSpaceDims);
        for (let i:number=0; i<allDims.length;i++) {
            if (allDims[i].name == name) {
                return i;
            }
        }
        return undefined;
    }
}