/**
 * Turns the description of a chart into an option of ECharts. The tooltip is drawn on the canvas
 *   (`renderMode: 'richText'`), since the HTML tooltip of ECharts writes `style` attributes, which the
 *   content security policy of the webview forbids.
 */
import type { EChartsCoreOption } from 'echarts/core';

import type { BandSeries, ChartDescription, HeatmapSeries, LineSeries, Point, ScatterSeries } from '../chart.js';
import type { ChartColours } from './theme.js';

/** How strongly a band is filled, by its emphasis. */
const BAND_OPACITY = { outer: 0.15, inner: 0.35 } as const;

/**
 * @returns The option of ECharts that draws the chart.
 */
export function echartsOptionOf(description: ChartDescription, colours: ChartColours): EChartsCoreOption {
    const lines = description.series.filter((series): series is LineSeries => series.kind === 'line');
    const bands = description.series.filter((series): series is BandSeries => series.kind === 'band');
    const scatter = description.series.find((series): series is ScatterSeries => series.kind === 'scatter');
    const heatmap = description.series.find((series): series is HeatmapSeries => series.kind === 'heatmap');
    const withVisualMap = scatter !== undefined || heatmap !== undefined;
    const bandColour = colours.palette[0];
    const series = [
        ...bands.flatMap(band => bandSeriesOf(band, bandColour)),
        ...lines.map((line, index) => lineSeriesOf(line, colours.palette[(index + 1) % colours.palette.length])),
        ...(scatter === undefined ? [] : [scatterSeriesOf(scatter)]),
        ...(heatmap === undefined ? [] : [heatmapSeriesOf(heatmap)])
    ];
    const legend = [...bands, ...lines].map(entry => entry.name);

    return {
        animation: false,
        grid: {
            left: 64,
            right: 24,
            top: 16,
            bottom: withVisualMap ? 96 : legend.length > 1 ? 72 : 48,
            containLabel: false
        },
        tooltip: {
            trigger: scatter === undefined && heatmap === undefined ? 'axis' : 'item',
            renderMode: 'richText',
            confine: true
        },
        ...(legend.length > 1 ? { legend: { data: legend, bottom: 0, type: 'plain' } } : {}),
        xAxis: axisOf(description.xAxis.name, description.xAxis.kind, description.xAxis.labels),
        yAxis: axisOf(description.yAxis.name, description.yAxis.kind, description.yAxis.labels),
        ...(scatter === undefined ? {} : { visualMap: rankMapOf(scatter, colours) }),
        ...(heatmap === undefined ? {} : { visualMap: heatmapMapOf(heatmap, colours) }),
        series
    };
}

/**
 * @returns An axis with its name below or beside it.
 */
function axisOf(name: string, kind: 'value' | 'category', labels: readonly string[] | undefined): object {
    return {
        type: kind,
        name,
        nameLocation: 'middle',
        nameGap: 32,
        ...(kind === 'value' ? { scale: true } : { data: labels ?? [] })
    };
}

/**
 * @returns Two stacked series: the lower line without colour and the distance to the upper line as an
 *   area, which the tooltip leaves out. They stack with the strategy `all`, since the default of ECharts
 *   stacks only values of the same sign, which would draw a band whose lower line is not positive from 0.
 */
function bandSeriesOf(band: BandSeries, colour: string): object[] {
    const stack = `band-${band.name}`;
    const width = band.lower.map(([x, lower], index): Point => {
        const upper = band.upper[index]?.[1] ?? null;
        return [x, lower === null || upper === null ? null : upper - lower];
    });
    const common = {
        type: 'line',
        stack,
        stackStrategy: 'all',
        symbol: 'none',
        lineStyle: { opacity: 0 },
        tooltip: { show: false },
        emphasis: { disabled: true },
        silent: true
    };

    return [
        { ...common, name: `${band.name} (lower line)`, data: band.lower },
        {
            ...common,
            name: band.name,
            data: width,
            color: colour,
            areaStyle: { color: colour, opacity: BAND_OPACITY[band.emphasis] }
        }
    ];
}

function lineSeriesOf(line: LineSeries, colour: string): object {
    return {
        type: 'line',
        name: line.name,
        data: line.points,
        color: colour,
        showSymbol: line.points.length < 2,
        lineStyle: { type: line.style, width: 2 },
        ...(line.step === true ? { step: 'end' } : {})
    };
}

function scatterSeriesOf(scatter: ScatterSeries): object {
    return {
        type: 'scatter',
        name: scatter.name,
        data: scatter.points,
        symbolSize: 8,
        encode: { x: 0, y: 1, tooltip: [3, 0, 1, 2] },
        dimensions: ['x', 'y', scatter.groupName, 'Individual']
    };
}

function heatmapSeriesOf(heatmap: HeatmapSeries): object {
    return {
        type: 'heatmap',
        name: heatmap.name,
        data: heatmap.cells,
        label: {
            show: heatmap.cells.length <= 100,
            formatter: (parameters: { value: readonly (number | null)[] }) => {
                const value = parameters.value[2];
                return value === null || value === undefined ? '' : Number(value.toPrecision(2)).toString();
            }
        }
    };
}

/**
 * @returns The colours of the ranks, from the best rank to the worst one.
 */
function rankMapOf(scatter: ScatterSeries, colours: ChartColours): object {
    const [min, max] = scatter.groups;

    return {
        type: 'continuous',
        dimension: 2,
        min,
        max: Math.max(max, min + 1),
        inRange: { color: colours.ranks },
        text: [`${scatter.groupName} ${max}`, `${scatter.groupName} ${min}`],
        orient: 'horizontal',
        left: 'center',
        bottom: 0,
        calculable: false,
        itemHeight: 120
    };
}

function heatmapMapOf(heatmap: HeatmapSeries, colours: ChartColours): object {
    const [min, max] = heatmap.range;

    return {
        type: 'continuous',
        min,
        max,
        inRange: { color: colours.diverging },
        orient: 'horizontal',
        left: 'center',
        bottom: 0,
        calculable: true,
        precision: 2,
        itemHeight: 160
    };
}
