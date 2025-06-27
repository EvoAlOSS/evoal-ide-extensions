import { promises as fsPromises } from 'fs';
import path from 'path';
import { Run } from '../model/run.js';

export class ReadRun {

    // Read the JSON file and parse it
    public async readRun(extension:string): Promise<Run> {
        const filePath = (extension == "ol") ? 
        path.resolve(__dirname, '..', '..', 'src', 'visualisation', 'test_run_opt.json')
        : path.resolve(__dirname, '..', '..', 'src', 'visualisation', 'test_run_gen.json');
        console.log('Reading: ', filePath);
        try {
            const data = await fsPromises.readFile(filePath, 'utf-8');
            const test_run: Run = JSON.parse(data);

            console.log(`# Generations: ${test_run.generations.length}`);
            test_run.individuals = test_run.generations.flatMap(gen => 
                gen.entries.map(entry => entry.individual)
            );

            console.log(`# Individuals: ${test_run.individuals.length}`);

            return test_run;
        } catch(error: any) {
            console.log(error);
            throw error;
        }
    }
}