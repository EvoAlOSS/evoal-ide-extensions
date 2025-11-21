import { ChartType } from "./chart-type.js";

export class ChartTemplate {
    public id:number
    public title:string;
    public x_axis_label:string;
    public y_axis_label:string;
    public z_axis_label:string = "";
    public traces:any[] = [];
    public dimensions:number;
    public type:ChartType;

    constructor(id:number, title:string, x_axis_label:string, y_axis_label:string, traces:any[], dimensions:number, type:ChartType) {
        this.id = id;
        this.title = title;
        this.x_axis_label = x_axis_label;
        this.y_axis_label = y_axis_label;
        this.traces = traces;
        this.dimensions = dimensions;
        this.type = type;
    }
}