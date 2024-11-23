import { DataScale } from "./data-scale";
import { DataType } from "./data-type";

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