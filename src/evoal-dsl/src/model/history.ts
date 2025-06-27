import { Individual } from "./individual.js";
import { Relation } from "./relation.js";

export class History {
    searchSpace:object[];
    objectiveSpace:object[];
    relationships:Relation[]=[];
    individual:Individual;

    constructor(searchSpace:object[], objectiveSpace:object[], individual:Individual) {
        this.searchSpace = searchSpace;
        this.objectiveSpace = objectiveSpace;
        this.individual = individual;
    }

    public addRelation(relation:Relation):void {
        this.relationships.push(relation);
    }
}