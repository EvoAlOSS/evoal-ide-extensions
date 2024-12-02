import { ChartType } from "./chart-type";

export class ChartConfig {
    chartType:ChartType;
    x:string;
    y:string;
    id:number = 0;

    constructor(c:ChartType, x:string, y:string) {
        this.chartType = c;
        this.x = x;
        this.y = y;
    }
}