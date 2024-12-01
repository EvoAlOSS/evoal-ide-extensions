export class ChartData {
    public body:string = "";
    public script:string = "";
    public ids:number[] = [];

    constructor(body:string, script:string) {
        this.body = body;
        this.script = script;
    }

    public addChart(chart:ChartData) {
        this.body = this.body.concat(chart.body);
        this.script = this.script.concat(chart.script);
        this.ids = this.ids.concat(chart.ids);
    }
}