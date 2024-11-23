import { Individual } from "./individual";

export class Relation {
    individual:Individual;
    relationType:string;

    constructor(individual:Individual, relationType:string) {
        this.individual = individual;
        this.relationType = relationType;
    }
}