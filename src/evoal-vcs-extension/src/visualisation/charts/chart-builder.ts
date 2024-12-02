import { Generation } from "../../model/generation";
import { Run } from "../../model/run";
import { Space } from "../../model/space";
import { ChartConfig } from "./chart-config";
import { ChartTemplate } from "./chart-template";
import { ChartType } from "./chart-type";

export class ChartBuilder {
    public getTemplate(config:ChartConfig, r:Run|undefined, id:number):ChartTemplate {
        const run = r ?? new Run(new Space([]), new Space([]));
        switch (config.chartType) {
            case ChartType.GENBOX: return this.generationBox(run, id);
            case ChartType.TWODSCATTER: return this.scatter2D(config.x, config.y, run, id);
            default: return this.generationBox(run, id);
        }
    }

    public generationBox(run:Run, id:number):ChartTemplate {
        const traces = this.createBoxplotTraces(run.generations);
        return new ChartTemplate(id, 'Objective Value per Generation', 'Generation', 'Objective Value', traces, 2, ChartType.GENBOX);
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

    private scatter2D(x:string, y:string, run:Run, id:number):ChartTemplate {
        const index_x:number|undefined = this.findIndex(x, run);
        const index_y:number|undefined = this.findIndex(y, run);
        if (index_x == undefined || index_y == undefined) {
            throw new Error("Specified name not in search or objective space of run!");
        }

        const traces = this.createScatter2DTraces(run.generations, index_x, index_y);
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