import { DataScale } from "./data-scale.js";
import { DataType } from "./data-type.js";

export class Dimension {
    name:string;
    scale:DataScale;
    type:DataType;

    constructor(name:string, scale:DataScale, type:DataType) {
        this.name = name;
        this.scale = scale;
        this.type = type;
    }
}