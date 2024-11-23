import { Generation } from "../model/generation";
import { Run } from "../model/run";

export class ChartBuilder {

    public getHtml(chartType:string, run:Run):string {
        switch (chartType) {
            case "GENBOX": return this.generationBox(run);
            case "2D-SCATTER": return this.scatter2D(run);
            default: return this.generationBox(run);
        }
    }

    public generationBox(run:Run):string {
        const traces = this.createBoxplotTraces(run.generations);
        return `const data = ${JSON.stringify(traces)};
					
					const layout = {
						title: 'Boxplot of Objective Space per Generation',
						xaxis: {
							title: 'Generation',
						},
						yaxis: {
							title: 'Objective Space Value',
						},
					};

					Plotly.newPlot('chart', data, layout);`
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

    private scatter2D(run:Run):string {
        const traces = this.createScatter2DTraces(run.generations);
        return `const data = ${JSON.stringify(traces)};
					
					const layout = {
						title: 'Scatter Plot of Search Space per Generation',
						xaxis: {
							title: 'x0',
						},
						yaxis: {
							title: 'x1',
						},
					};

					Plotly.newPlot('chart', data, layout);`
    }

    private createScatter2DTraces(generations: Generation[]): any[] {
        return generations.map((generation) => {
            const x0_vals = generation.entries.flatMap((entry:any) => 
                entry.searchSpace[0]
            );

            const x1_vals = generation.entries.flatMap((entry:any) => 
                entry.searchSpace[1]
            );
    
            return {
                x: x0_vals,
                y: x1_vals,
                mode: 'markers',
                type: 'scatter',         
                name: `${generation.generationNumber}`,
            };
        });
    }
}