import { Individual } from "./individual.js";

export class Relation {
    individual:Individual;
    relationType:string;

    constructor(individual:Individual, relationType:string) {
        this.individual = individual;
        this.relationType = relationType;
    }
}