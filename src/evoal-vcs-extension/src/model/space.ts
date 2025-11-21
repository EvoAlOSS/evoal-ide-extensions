import { Dimension } from "./dimension.js";

export class Space {
    dims:Dimension[] = [];

    constructor(dims:Dimension[]) {
        this.dims = dims;
    }
}