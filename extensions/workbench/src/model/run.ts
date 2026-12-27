import { Generation } from "./generation.js";
import { Individual } from "./individual.js";
import { Space } from "./space.js";

export class Run {
    searchSpace:Space;
    objectiveSpace:Space;
    generations: Generation[] = [];
    individuals:Individual[] = [];

    constructor(searchSpace:Space, objectiveSpace:Space) {
        this.searchSpace = searchSpace;
        this.objectiveSpace = objectiveSpace;
    }

    public addGeneration(generation:Generation):void {
        this.generations.push(generation);
    }

    public addIndividual(individual:Individual):void {
        console.log("adding individual!");
        this.individuals.push(individual);
    }
}