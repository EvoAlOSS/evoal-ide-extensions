/**
 * The colours of the charts from the CSS variables of the editor, so that the charts follow its theme.
 */

/** The name under which the theme is registered with ECharts. */
export const THEME_NAME = 'evoal';

/**
 * The colours of the charts.
 */
export interface ChartColours {
    readonly foreground: string;
    readonly lines: string;
    /** The colours of the series in their order. */
    readonly palette: readonly string[];
    /** From a good to a bad rank, for the scatter plot. */
    readonly ranks: readonly string[];
    /** From -1 over 0 to 1, for the heatmaps. */
    readonly diverging: readonly string[];
}

/** The chart colours of VS Code with their defaults of the dark theme, for a page without them. */
const PALETTE_VARIABLES: readonly (readonly [string, string])[] = [
    ['--vscode-charts-blue', '#3794ff'],
    ['--vscode-charts-orange', '#d18616'],
    ['--vscode-charts-green', '#89d185'],
    ['--vscode-charts-purple', '#b180d7'],
    ['--vscode-charts-red', '#f14c4c'],
    ['--vscode-charts-yellow', '#cca700']
];

/**
 * @param style The computed style of the document element, which holds the variables of VS Code.
 * @returns The colours of the charts in the current theme.
 */
export function chartColoursOf(style: Pick<CSSStyleDeclaration, 'getPropertyValue'>): ChartColours {
    const variable = (name: string, fallback: string): string => style.getPropertyValue(name).trim() || fallback;
    const palette = PALETTE_VARIABLES.map(([name, fallback]) => variable(name, fallback));
    const foreground = variable('--vscode-charts-foreground', variable('--vscode-foreground', '#cccccc'));
    const lines = variable('--vscode-charts-lines', 'rgba(128, 128, 128, 0.5)');
    const [blue, orange, , , red] = palette;

    return { foreground, lines, palette, ranks: [blue, orange, red], diverging: [blue, lines, red] };
}

/**
 * @returns The theme of ECharts for the colours.
 */
export function echartsThemeOf(colours: ChartColours): object {
    const axis = {
        axisLine: { lineStyle: { color: colours.lines } },
        axisTick: { lineStyle: { color: colours.lines } },
        axisLabel: { color: colours.foreground },
        splitLine: { lineStyle: { color: colours.lines, opacity: 0.4 } },
        nameTextStyle: { color: colours.foreground }
    };

    return {
        color: colours.palette,
        backgroundColor: 'transparent',
        textStyle: { color: colours.foreground },
        title: { textStyle: { color: colours.foreground } },
        legend: { textStyle: { color: colours.foreground } },
        valueAxis: axis,
        categoryAxis: axis,
        visualMap: { textStyle: { color: colours.foreground } }
    };
}
