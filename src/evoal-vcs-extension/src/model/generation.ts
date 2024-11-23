import { History } from "./history";

export class Generation {
    generationNumber:Number;
    entries:History[]=[];

    constructor( generationNumber:Number) {
        this.generationNumber = generationNumber;
    }

    public addEntry(entry:History):void {
        this.entries.push(entry);
    }
}