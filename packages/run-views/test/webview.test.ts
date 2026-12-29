import { join } from 'node:path';

import { build } from 'esbuild';
import { describe, expect, test } from 'vitest';

import type { ChartDescription } from '../src/chart.js';
import { echartsOptionOf } from '../src/webview/echarts-option.js';
import { chartColoursOf } from '../src/webview/theme.js';

/** The parts of an option of ECharts that the tests look at. */
interface Option {
    readonly tooltip: { readonly renderMode: string };
    readonly series: readonly {
        readonly data: unknown,
        readonly stack?: string,
        readonly stackStrategy?: string
    }[];
    readonly legend: { readonly data: readonly string[] };
    readonly visualMap: Record<string, unknown>;
    readonly xAxis: { readonly data: readonly string[] };
}

/** The folder of the package. */
const PACKAGE = join(import.meta.dirname, '..');

/**
 * @returns The inputs of a bundle of the entry point for the browser, which fails if it imports Node.
 */
async function inputsOf(entry: string): Promise<string[]> {
    const result = await build({
        entryPoints: [join(PACKAGE, entry)],
        bundle: true,
        write: false,
        format: 'esm',
        platform: 'browser',
        metafile: true,
        logLevel: 'silent'
    });

    return Object.keys(result.metafile.inputs);
}

/** Lit, ECharts and VSCode Elements, which only the webview bundles. */
const WEBVIEW_LIBRARIES = /node_modules\/(lit|lit-html|lit-element|echarts|zrender|@vscode-elements)\//;

describe('given the two entry points', () => {
    test('the host entry bundles for the browser without Lit and ECharts', async () => {
        // when
        const inputs = await inputsOf('src/index.ts');

        // then
        expect(inputs.filter(input => WEBVIEW_LIBRARIES.test(input))).toEqual([]);
    });

    test('the webview entry bundles for the browser with them', async () => {
        // when
        const inputs = await inputsOf('src/webview/index.ts');

        // then
        expect(inputs.some(input => input.includes('node_modules/echarts/'))).toBe(true);
        expect(inputs.some(input => input.includes('node_modules/lit-html/'))).toBe(true);
    }, 60_000);
});

describe('given the description of a chart', () => {
    const colours = chartColoursOf({ getPropertyValue: () => '' });

    test('the tooltip is drawn on the canvas, since the HTML tooltip breaks the content security policy', () => {
        // given
        const description: ChartDescription = {
            id: 'c',
            title: 'c',
            xAxis: { name: 'Iteration', kind: 'value' },
            yAxis: { name: 'y', kind: 'value' },
            series: [
                {
                    kind: 'band',
                    name: 'Quartiles',
                    lower: [[0, 1], [1, null]],
                    upper: [[0, 3], [1, 2]],
                    emphasis: 'inner'
                },
                { kind: 'line', name: 'Median', points: [[0, 2], [1, 1]], style: 'solid' }
            ]
        };

        // when
        const option = echartsOptionOf(description, colours) as unknown as Option;

        // then: the band is the lower line and the width above it, stacked, and a gap stays a gap
        expect(option.tooltip.renderMode).toBe('richText');
        expect(option.series[0].data).toEqual([[0, 1], [1, null]]);
        expect(option.series[1].data).toEqual([[0, 2], [1, null]]);
        expect(option.series[1].stack).toBe(option.series[0].stack);
        expect(option.legend.data).toEqual(['Quartiles', 'Median']);
    });

    test('a band below 0 stacks on its lower line, not on 0, as ECharts would for values of both signs', () => {
        // given
        const description: ChartDescription = {
            id: 'c',
            title: 'c',
            xAxis: { name: 'Iteration', kind: 'value' },
            yAxis: { name: 'y', kind: 'value' },
            series: [{ kind: 'band', name: 'Range', lower: [[0, -3]], upper: [[0, 2]], emphasis: 'outer' }]
        };

        // when
        const option = echartsOptionOf(description, colours) as unknown as Option;

        // then
        expect(option.series[0].data).toEqual([[0, -3]]);
        expect(option.series[1].data).toEqual([[0, 5]]);
        expect(option.series.map(series => series.stackStrategy)).toEqual(['all', 'all']);
    });

    test('the ranks of a scatter plot and the values of a heatmap are coloured by a visual map', () => {
        // when
        const scatter = echartsOptionOf({
            id: 's', title: 's', xAxis: { name: 'x', kind: 'value' }, yAxis: { name: 'y', kind: 'value' },
            series: [
                { kind: 'scatter', name: 'Members', points: [[1, 2, 0, 7]], groupName: 'Rank', groups: [0, 3] }
            ]
        }, colours) as unknown as Option;
        const heatmap = echartsOptionOf({
            id: 'h', title: 'h', xAxis: { name: 'f', kind: 'category', labels: ['a'] },
            yAxis: { name: 'f', kind: 'category', labels: ['a'] },
            series: [{ kind: 'heatmap', name: 'h', cells: [[0, 0, 1]], range: [-1, 1] }]
        }, colours) as unknown as Option;

        // then
        expect(scatter.visualMap).toMatchObject({ dimension: 2, min: 0, max: 3 });
        expect(heatmap.visualMap).toMatchObject({ min: -1, max: 1 });
        expect(heatmap.xAxis.data).toEqual(['a']);
    });
});
