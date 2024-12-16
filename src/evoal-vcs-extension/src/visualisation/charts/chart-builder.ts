import { Generation } from "../../model/generation";
import { Run } from "../../model/run";
import { Space } from "../../model/space";
import { ChartConfig } from "./chart-config";
import { ChartTemplate } from "./chart-template";
import { ChartType } from "./chart-type";
import {sampleCorrelation, sampleCovariance} from 'simple-statistics';

export class ChartBuilder {
    public colorscale:string = "YlGnBu"
    public getTemplate(config:ChartConfig, r:Run|undefined, id:number):ChartTemplate {
        const run = r ?? new Run(new Space([]), new Space([]));
        switch (config.chartType) {
            case ChartType.GENBOX: return this.generationBox(run, id);
            case ChartType.TWODSCATTER: return this.scatter2D(config.x, config.y, run, id);
            case ChartType.HEATMAPCOR: return this.heatmap(true, run, id, config.chartType);
            case ChartType.HEATMAPCOV: return this.heatmap(false, run, id, config.chartType);
            default: return this.generationBox(run, id);
        }
    }

    public heatmap(cor: boolean, run: Run, id: number, chartType:ChartType): ChartTemplate {
        console.log("generating heatmap...");
        const chart_title:string = (cor) ? 'Correlation' : 'Covariance';
        const traces = this.calculateHeatmapData(run, cor);
        const dim_count:number = run.objectiveSpace.dims.length + run.searchSpace.dims.length;
        return new ChartTemplate(id, chart_title, '', '', traces, dim_count, chartType);
    }

    private calculateHeatmapData(run:Run, cor:boolean) {
        let search_space_names:string[] = run.searchSpace.dims.map((dim) => dim.name);
        let objective_space_names:string[] = run.objectiveSpace.dims.map((dim) => dim.name);

        //add data in proper order to data array
        const data:number[][] = [];
        for (let i:number = 0; i<search_space_names.length; i++) {
            const dim_data:any[] = run.generations.flatMap(gen => gen.entries.map(entry => {
                return entry.searchSpace[i]}));
            data.push(dim_data);
        }

        for (let i:number = 0; i<objective_space_names.length; i++) {
            const dim_data:any[] = run.generations.flatMap(gen => gen.entries.map(entry => {
                return entry.objectiveSpace[i]}));
            data.push(dim_data);
        }

        //all dimension names in proper order
        const dim_names:string[] = search_space_names.concat(objective_space_names);

        const correlation_matrix:number[][] = this.calculateMatrix(data, cor);

        
        return [{
            x: dim_names,
            y: dim_names,
            z: correlation_matrix,
            mode: 'markers',
            type: 'heatmap',
            colorscale: this.colorscale
        }];

    }

    private calculateMatrix(data: number[][], cor:boolean): number[][] {
        const numDimensions = data.length;
        const matrix: number[][] = Array.from({ length: numDimensions }, () => Array(numDimensions).fill(0));
    
        for (let i = 0; i < numDimensions; i++) {
            for (let j = 0; j < numDimensions; j++) {
                matrix[i][j] = (cor) ? sampleCorrelation(data[i], data[j]) : sampleCovariance(data[i], data[j]);
            }
        }
        console.log("matrix: ", matrix);
        return matrix;
    }

    public generationBox(run:Run, id:number):ChartTemplate {
        const traces = this.createBoxplotTraces(run.generations);
        console.log(traces);
        return new ChartTemplate(id, 'Objective Value per Generation', 'Generation', 'Objective Value', traces, 2, ChartType.GENBOX);
    }

    private createBoxplotTraces(generations: Generation[]): any[] {
        const numGens = generations.length;
        return generations.map((generation) => {
            // Extract objectiveSpace value from the entries of the generation
            const objectiveSpaceValues = generation.entries.flatMap((entry:any) => 
                entry.objectiveSpace[0]
            );
    
            return {
                y: objectiveSpaceValues, 
                type: 'box',            
                name: `${generation.generationNumber}`, 
                marker: {
                    colorscale: 'Blues'
                }
            };
        });
    }

    private scatter2D(x:string, y:string, run:Run, id:number):ChartTemplate {
        const index_x:number|undefined = this.findIndex(x, run);
        const index_y:number|undefined = this.findIndex(y, run);
        if (index_x == undefined || index_y == undefined) {
            throw new Error("Specified name not in search or objective space of run!");
        }

        const traces = this.createScatter2DTraces(run.generations, index_x, index_y);
        console.log(traces);
        return new ChartTemplate(id, 'Individuals Scatter Plot', x, y, traces, 2, ChartType.TWODSCATTER);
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

            // Generate a color for each generation using the color scale
            // Color will be based on the generation index, mapped to the color scale
            const colorScale = 'YlGnBu';  // Set your desired color scale
    
            return {
                x: x_vals,
                y: y_vals,
                mode: 'markers',
                type: 'scatter',         
                name: `${generation.generationNumber}`,
                marker: {
                    colorscale: this.colorscale,                 
                    color: new Array(x_vals.length).fill(generation.generationNumber) 
                  }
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