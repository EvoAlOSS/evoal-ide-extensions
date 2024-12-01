export class ChartConfig {
    chartType:string;
    x:string;
    y:string;
    id:number = 0;

    constructor(c:string, x:string, y:string) {
        this.chartType = c;
        this.x = x;
        this.y = y;
    }
}