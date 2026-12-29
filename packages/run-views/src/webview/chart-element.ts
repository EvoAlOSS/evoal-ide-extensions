/**
 * `<evoal-chart>`: draws the description of a chart with ECharts, with only the parts that the views need
 *   and the canvas renderer.
 */
import { HeatmapChart, LineChart, ScatterChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent, VisualMapComponent } from 'echarts/components';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { css, html, LitElement, nothing, type PropertyValues } from 'lit';

import type { ChartDescription } from '../chart.js';
import { echartsOptionOf } from './echarts-option.js';
import { chartColoursOf, echartsThemeOf, THEME_NAME, type ChartColours } from './theme.js';

echarts.use([LineChart, ScatterChart, HeatmapChart, GridComponent, TooltipComponent, LegendComponent,
             VisualMapComponent, CanvasRenderer]);

/** The event on `window` after the theme of the editor changed. */
export const THEME_CHANGED = 'evoal-theme-changed';

let colours: ChartColours | undefined;

/**
 * @returns The colours of the current theme, which are registered with ECharts once per theme.
 */
function currentColours(): ChartColours {
    if(colours === undefined) {
        colours = chartColoursOf(getComputedStyle(document.documentElement));
        echarts.registerTheme(THEME_NAME, echartsThemeOf(colours));
    }

    return colours;
}

/**
 * Takes the colours of the theme again when VS Code changes the theme. VS Code shows the kind of the theme
 *   as a class of the body and its colours as CSS variables in the style of the root element, which change
 *   alone between two themes of the same kind.
 */
export function followTheme(): void {
    const observer = new MutationObserver(() => {
        colours = undefined;
        window.dispatchEvent(new Event(THEME_CHANGED));
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
}

/**
 * A chart, its title and its note.
 */
export class ChartElement extends LitElement {
    static override properties = { description: { attribute: false } };

    static override styles = css`
        :host { display: block; margin-bottom: 16px; }
        h3 { font-size: 1em; font-weight: 600; margin: 8px 0 4px; }
        .canvas { width: 100%; height: 280px; }
        p { margin: 4px 0; opacity: 0.8; }
    `;

    declare description: ChartDescription | undefined;
    private chart: echarts.EChartsType | undefined;
    private resizeObserver: ResizeObserver | undefined;
    private readonly onThemeChanged = (): void => {
        this.chart?.dispose();
        this.chart = undefined;
        this.draw();
    };

    override connectedCallback(): void {
        super.connectedCallback();
        window.addEventListener(THEME_CHANGED, this.onThemeChanged);
    }

    override disconnectedCallback(): void {
        super.disconnectedCallback();
        window.removeEventListener(THEME_CHANGED, this.onThemeChanged);
        this.resizeObserver?.disconnect();
        this.resizeObserver = undefined;
        this.chart?.dispose();
        this.chart = undefined;
    }

    override render(): unknown {
        const description = this.description;
        if(description === undefined) {
            return nothing;
        }

        return html`<h3>${description.title}</h3><div class="canvas"></div>${description.note === undefined ? nothing
            : html`<p>${description.note}</p>`}`;
    }

    override updated(changed: PropertyValues): void {
        super.updated(changed);
        this.draw();
    }

    private draw(): void {
        const description = this.description;
        const canvas = this.renderRoot.querySelector<HTMLElement>('.canvas');
        if(description === undefined || canvas === null) {
            return;
        }

        const chartColours = currentColours();
        if(this.chart === undefined || this.chart.isDisposed() || this.chart.getDom() !== canvas) {
            this.chart?.dispose();
            this.chart = echarts.init(canvas, THEME_NAME, { renderer: 'canvas' });
            this.resizeObserver?.disconnect();
            this.resizeObserver = new ResizeObserver(() => this.chart?.resize());
            this.resizeObserver.observe(canvas);
        }

        this.chart.setOption(echartsOptionOf(description, chartColours), { notMerge: true });
    }
}
