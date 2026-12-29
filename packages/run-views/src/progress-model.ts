/**
 * The view model of the progress of a run: per component of the fitness the statistics of the population
 *   over the iterations, the metric curves, the times and the progress against the plan of the run.
 */
import {
    evaluationBudgetMetric,
    type EvaluationCount,
    type ExecutionFinished,
    type ExecutionInformation,
    ITERATION_END,
    ITERATIONS_BUDGET,
    RUN_END,
    RUN_START
} from '@evoal/models/memory-model';

import type { ChartDescription, Point, SeriesDescription } from './chart.js';
import { componentGoalsOf, type IterationSummary, type ValueSummary } from './run-data.js';
import { type RunState, stateTextOf } from './run-state.js';
import { finiteOf } from './statistics.js';

/** The x-axis of the iteration numbers. */
export const ITERATION_AXIS = 'iteration';

/**
 * Which values the chart of a component shows: `objective` the objective of a component whose goal minimises
 *   or maximises in its own direction and the fitness of every other component, `fitness` always the
 *   minimised fitness.
 */
export type ValueMode = 'objective' | 'fitness';

/**
 * What the user chose in the progress tab.
 */
export interface ProgressOptions {
    /** {@link ITERATION_AXIS} or the name of an iteration metric of the kind `counter`. */
    readonly xAxis: string;
    readonly values: ValueMode;
}

/** The options of a new view. */
export const DEFAULT_PROGRESS_OPTIONS: ProgressOptions = { xAxis: ITERATION_AXIS, values: 'objective' };

/**
 * The progress against one metric of the plan of the run.
 */
export interface BudgetProgress {
    /** What the budget limits, e.g. "Iterations" or "Real evaluations". */
    readonly label: string;
    readonly used: number;
    readonly budget: number;
    /** `used / budget`, which can pass 1, e.g. with `'finish-iteration'`. */
    readonly fraction: number;
}

/**
 * What the progress tab shows.
 */
export interface ProgressView {
    /** The x-axes to choose from: the iteration and the counters, by id and name. */
    readonly xAxes: readonly { readonly id: string, readonly name: string }[];
    /** The x-axis of the charts, the iteration if the chosen one does not exist. */
    readonly xAxis: string;
    readonly values: ValueMode;
    /** Whether a component has an objective, so that the choice of the values changes something. */
    readonly hasObjectives: boolean;
    readonly components: readonly ChartDescription[];
    readonly metrics: readonly ChartDescription[];
    readonly budgets: readonly BudgetProgress[];
    readonly state: RunState;
    readonly status: string;
    /** The time since the start of the run, in milliseconds, if the run records its times. */
    readonly elapsed?: number;
}

/**
 * The data of a run for its progress.
 */
export interface ProgressInput {
    readonly information: ExecutionInformation;
    readonly summaries: readonly IterationSummary[];
    readonly finished?: ExecutionFinished;
    readonly state: RunState;
    readonly options: ProgressOptions;
}

/**
 * The counters of the evaluations, by what they count: the names of core's metrics, which
 *   `@evoal/models/memory-model` does not export yet. evoal-core#443 will export them.
 */
const EVALUATION_COUNTERS: Readonly<Record<Exclude<EvaluationCount, 'all'>, string>> = {
    real: 'evaluations.real',
    surrogate: 'evaluations.surrogate'
};

/** The x-value of an iteration, `undefined` if the iteration has none. */
type XOf = (summary: IterationSummary) => number | undefined;

/**
 * @returns What the progress tab shows of the run.
 */
export function progressViewOf(input: ProgressInput): ProgressView {
    const { information, summaries, finished, state, options } = input;
    const runStart = finiteOf(information.metrics[RUN_START]);
    const xAxes = xAxesOf(information, runStart);
    const xAxis = xAxes.some(axis => axis.id === options.xAxis) ? options.xAxis : ITERATION_AXIS;
    const xName = xAxes.find(axis => axis.id === xAxis)?.name ?? 'Iteration';
    const xOf = xOfAxis(xAxis, runStart);
    const goals = componentGoalsOf(information);
    const components = goals.map((goal, component) => {
        const objective = options.values === 'objective' && goal.objective !== undefined;
        const title = objective ? `${goal.name}: objective ${goal.objective}, ${goal.direction}d`
            : `${goal.name}: fitness, minimised`;
        const values = summaries.map(summary => {
            const summaryOfComponent = summary.components[component];
            const value = objective ? summaryOfComponent?.objective : summaryOfComponent?.fitness;
            return { x: xOf(summary), value };
        });
        const yName = objective ? goal.objective ?? goal.name : 'Fitness';
        return componentChartOf(`component-${String(component)}`, title, xName, yName, values);
    });
    const metrics = metricChartsOf(information, summaries, xAxis, xName, xOf, runStart);
    const iterations = summaries.length;
    const last = summaries.at(-1);
    const lastEnd = last === undefined ? undefined : finiteOf(last.metrics[ITERATION_END]);
    const runEnd = finiteOf(finished?.metrics[RUN_END]);
    const end = runEnd ?? lastEnd;
    const elapsed = runStart === undefined || end === undefined ? {} : { elapsed: end - runStart };

    return {
        xAxes,
        xAxis,
        values: options.values,
        hasObjectives: goals.some(goal => goal.objective !== undefined),
        components,
        metrics,
        budgets: budgetsOf(information, finished, last),
        state,
        status: stateTextOf(state, iterations),
        ...elapsed
    };
}

/**
 * @returns The iteration and every iteration metric of the kind `counter`. The end of an iteration counts
 *   as the time since the start of the run, which only a run with its start has.
 */
function xAxesOf(information: ExecutionInformation,
                 runStart: number | undefined): { id: string, name: string }[] {
    const counters = information.metricDefinitions.filter(definition => definition.scope === 'iteration'
                                                                       && definition.kind === 'counter')
                                                  .filter(definition => definition.name !== ITERATION_END
                                                                       || runStart !== undefined)
                                                  .map(definition => ({
                                                      id: definition.name,
                                                      name: definition.name === ITERATION_END ? 'Elapsed time (s)'
                                                          : definition.name
                                                  }));

    return [{ id: ITERATION_AXIS, name: 'Iteration' }, ...counters];
}

/**
 * @returns How an iteration gets its x-value on the axis.
 */
function xOfAxis(xAxis: string, runStart: number | undefined): XOf {
    if(xAxis === ITERATION_AXIS) {
        return summary => summary.number;
    }

    if(xAxis === ITERATION_END) {
        return summary => {
            const end = summary.metrics[ITERATION_END];
            return end === undefined || runStart === undefined ? undefined : (end - runStart) / 1000;
        };
    }

    return summary => summary.metrics[xAxis];
}

/**
 * The x-value of an iteration and the summary of the values of a component in it.
 */
interface PlacedValue {
    readonly x: number | undefined;
    readonly value: ValueSummary | undefined;
}

/** Gives the value of a metric chart of an iteration. */
type ValueOf = (summary: IterationSummary, index: number) => number | undefined;

/**
 * @param values The x-value and the summary of the values of the component of each iteration.
 * @returns The chart of a component: the band of the population from the minimum to the maximum and the
 *   darker one of the quartiles, the median, the best of the iteration and the best so far.
 */
function componentChartOf(id: string,
                          title: string,
                          xName: string,
                          yName: string,
                          values: readonly PlacedValue[]): ChartDescription {
    const placed = values.filter((entry): entry is PlacedValue & { x: number } => entry.x !== undefined);
    const withPopulation = placed.filter(entry => entry.value?.population !== undefined);
    const pointsOf = (pick: (value: ValueSummary) => number | undefined): Point[] => placed.map(entry => {
        const y = entry.value === undefined ? undefined : pick(entry.value);
        return [entry.x, y ?? null];
    });
    const series: SeriesDescription[] = [
        {
            kind: 'band',
            name: 'Minimum to maximum',
            lower: pointsOf(value => value.population?.min),
            upper: pointsOf(value => value.population?.max),
            emphasis: 'outer'
        },
        {
            kind: 'band',
            name: 'Quartiles',
            lower: pointsOf(value => value.population?.q1),
            upper: pointsOf(value => value.population?.q3),
            emphasis: 'inner'
        },
        { kind: 'line', name: 'Median', points: pointsOf(value => value.population?.median), style: 'solid' },
        { kind: 'line', name: 'Best of the iteration', points: pointsOf(value => value.best), style: 'solid' }
    ];
    const bestSoFar = pointsOf(value => value.bestSoFar);
    if(bestSoFar.some(([, y]) => y !== null)) {
        series.push({ kind: 'line', name: 'Best so far', points: bestSoFar, style: 'dashed', step: true });
    }

    const notes: string[] = [];
    const nonFinite = placed.reduce((sum, entry) => sum + (entry.value?.nonFinite ?? 0), 0);
    if(nonFinite > 0) {
        notes.push(nonFinite === 1 ? '1 value that is not finite is left out.'
            : `${nonFinite} values that are not finite are left out.`);
    }

    const withoutPopulation = placed.length - withPopulation.length;
    if(withoutPopulation > 0) {
        notes.push(withoutPopulation === 1 ? '1 iteration has no population with values, e.g. since it was cut off.'
            : `${withoutPopulation} iterations have no population with values, e.g. since they were cut off.`);
    }

    return {
        id,
        title,
        xAxis: { name: xName, kind: 'value' },
        yAxis: { name: yName, kind: 'value' },
        series,
        ...(notes.length === 0 ? {} : { note: notes.join(' ') })
    };
}

/**
 * @returns A chart per iteration metric, except the end of an iteration, which becomes the elapsed time and
 *   the duration of each iteration if the run records its start.
 */
function metricChartsOf(information: ExecutionInformation,
                        summaries: readonly IterationSummary[],
                        xAxis: string,
                        xName: string,
                        xOf: XOf,
                        runStart: number | undefined): ChartDescription[] {
    const lineChart = (id: string, title: string, yOf: ValueOf): ChartDescription => {
        const points: Point[] = summaries.flatMap((summary, index): Point[] => {
            const x = xOf(summary);
            return x === undefined ? [] : [[x, yOf(summary, index) ?? null]];
        });
        return {
            id,
            title,
            xAxis: { name: xName, kind: 'value' as const },
            yAxis: { name: title, kind: 'value' as const },
            series: [{ kind: 'line' as const, name: title, points, style: 'solid' as const }]
        };
    };
    const charts = information.metricDefinitions
        .filter(definition => definition.scope === 'iteration' && definition.name !== ITERATION_END
                              && definition.name !== xAxis)
        .map(definition => lineChart(`metric-${definition.name}`, definition.name,
                                     summary => summary.metrics[definition.name]));
    const hasTimes = runStart !== undefined && summaries.some(summary => summary.metrics[ITERATION_END] !== undefined);
    if(hasTimes && runStart !== undefined) {
        if(xAxis !== ITERATION_END) {
            charts.push(lineChart('elapsed', 'Elapsed time (s)', summary => {
                const end = summary.metrics[ITERATION_END];
                return end === undefined ? undefined : (end - runStart) / 1000;
            }));
        }

        charts.push(lineChart('duration', 'Duration of the iteration (s)', (summary, index) => {
            const end = summary.metrics[ITERATION_END];
            const previous = index === 0 ? runStart : summaries[index - 1].metrics[ITERATION_END];
            return end === undefined || previous === undefined ? undefined : (end - previous) / 1000;
        }));
    }

    return charts;
}

/**
 * @returns The progress against each metric of the plan that has a value: the number of the iteration
 *   against the number of the last one, the real and the surrogate evaluations against their budgets and
 *   their sum against the budget of all evaluations.
 */
function budgetsOf(information: ExecutionInformation,
                   finished: ExecutionFinished | undefined,
                   last: IterationSummary | undefined): BudgetProgress[] {
    const budgetOf = (name: string): number | undefined => finiteOf(information.metrics[name])
                                                         ?? finiteOf(finished?.metrics[name]);
    const real = last?.metrics[EVALUATION_COUNTERS.real] ?? 0;
    const surrogate = last?.metrics[EVALUATION_COUNTERS.surrogate] ?? 0;
    const candidates: { label: string, used: number, budget: number | undefined }[] = [
        { label: 'Iterations', used: last?.number ?? 0, budget: budgetOf(ITERATIONS_BUDGET) },
        { label: 'Real evaluations', used: real, budget: budgetOf(evaluationBudgetMetric('real')) },
        { label: 'Surrogate evaluations', used: surrogate, budget: budgetOf(evaluationBudgetMetric('surrogate')) },
        { label: 'All evaluations', used: real + surrogate, budget: budgetOf(evaluationBudgetMetric('all')) }
    ];

    return candidates.flatMap(({ label, used, budget }) => {
        if(budget === undefined) {
            return [];
        }

        // iteration 0 is the last one of a budget of 0 iterations
        const fraction = budget > 0 ? used / budget : used >= budget ? 1 : 0;
        return [{ label, used, budget, fraction }];
    });
}
