import { promises as fsPromises } from 'fs';
import { Run } from '../model/run';

export class ReadRun {
    // Define the file path
    private filePath:string = '/home/lolo/Documents/dfki/evoal-ide-extensions/src/evoal-vcs-extension/src/visualisation/test_run.json';
    
    // Read the JSON file and parse it
    public async readRun(): Promise<Run> {
        console.log('Reading file from:', this.filePath);

        const data = await fsPromises.readFile(this.filePath, 'utf-8');
        const test_run: Run = JSON.parse(data);

        console.log(`# Generations: ${test_run.generations.length}`);
        test_run.individuals = test_run.generations.flatMap(gen => 
            gen.entries.map(entry => entry.individual)
        );

        console.log(`# Individuals: ${test_run.individuals.length}`);

        return test_run;
    }
}