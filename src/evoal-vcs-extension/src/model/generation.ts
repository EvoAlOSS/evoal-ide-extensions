import { History } from "./history";

export class Generation {
    generationNumber:number;
    entries:History[]=[];

    constructor( generationNumber:number) {
        this.generationNumber = generationNumber;
    }

    public addEntry(entry:History):void {
        this.entries.push(entry);
    }
}