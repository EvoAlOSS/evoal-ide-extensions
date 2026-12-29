/**
 * Charts as data: a view model describes each chart by its axes and series, and the renderer of the webview
 *   draws such a description. The fixed charts of the views are built from these descriptions, so that views
 *   that users configure later can reuse the renderer and the view models.
 */

/** A point of a line or scatter series: x and y, `null` for a gap. */
export type Point = readonly [x: number, y: number | null];

/**
 * An axis of a chart.
 */
export interface AxisDescription {
    /** The name of the axis, e.g. a component, a metric or "Iteration". */
    readonly name: string;
    /** `value` for numbers, `category` for the labels of a heatmap. */
    readonly kind: 'value' | 'category';
    /** The labels of a category axis, in their order. */
    readonly labels?: readonly string[];
}

/**
 * A line through the points, e.g. the median of the population or a metric.
 */
export interface LineSeries {
    readonly kind: 'line';
    readonly name: string;
    readonly points: readonly Point[];
    /** `dashed` for a reference such as the best so far. */
    readonly style: 'solid' | 'dashed';
    /** Whether the points are drawn as steps, e.g. for the best so far. */
    readonly step?: boolean;
}

/**
 * The area between two lines with the same x values, e.g. from the minimum to the maximum of a population.
 */
export interface BandSeries {
    readonly kind: 'band';
    readonly name: string;
    readonly lower: readonly Point[];
    readonly upper: readonly Point[];
    /** `outer` is drawn lighter than `inner`, e.g. the whole range around the quartiles. */
    readonly emphasis: 'outer' | 'inner';
}

/**
 * Points of two values, each with a group that colours it, e.g. the rank of an individual.
 */
export interface ScatterSeries {
    readonly kind: 'scatter';
    readonly name: string;
    /** x, y, the group and the id of the individual. */
    readonly points: readonly (readonly [x: number, y: number, group: number, id: number])[];
    /** The name of the group, e.g. "Rank". */
    readonly groupName: string;
    /** The smallest and the largest group. */
    readonly groups: readonly [min: number, max: number];
}

/**
 * Cells of a matrix, coloured by their values.
 */
export interface HeatmapSeries {
    readonly kind: 'heatmap';
    readonly name: string;
    /** Column (x), row (y) and value, `null` for a cell without value. */
    readonly cells: readonly (readonly [x: number, y: number, value: number | null])[];
    /** The range of the colours. */
    readonly range: readonly [min: number, max: number];
}

export type SeriesDescription = LineSeries | BandSeries | ScatterSeries | HeatmapSeries;

/**
 * A chart: its axes and its series.
 */
export interface ChartDescription {
    /** Unique in its view, so that the renderer keeps the chart when it changes. */
    readonly id: string;
    readonly title: string;
    readonly xAxis: AxisDescription;
    readonly yAxis: AxisDescription;
    readonly series: readonly SeriesDescription[];
    /** A sentence below the chart, e.g. how many values were left out. */
    readonly note?: string;
}
