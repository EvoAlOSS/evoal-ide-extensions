import { Dimension } from "./dimension";

export class Space {
    dims:Dimension[] = [];

    constructor(dims:Dimension[]) {
        this.dims = dims;
    }
}