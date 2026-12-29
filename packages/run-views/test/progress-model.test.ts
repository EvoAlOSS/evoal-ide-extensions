import { describe, expect, test } from 'vitest';

import type { BandSeries, ChartDescription, LineSeries } from '../src/chart.js';
import {
    DEFAULT_PROGRESS_OPTIONS,
    progressViewOf,
    type ProgressOptions,
    type ProgressView
} from '../src/progress-model.js';
import type { RunState } from '../src/run-state.js';
import { informationOf } from './memory-folder.ts';
import { summariesOf } from './summaries.ts';

/**
 * @returns The progress of the fixture with these options.
 */
async function progressOf(name: string,
                          options: ProgressOptions = DEFAULT_PROGRESS_OPTIONS,
                          state: RunState = 'finished'): Promise<ProgressView> {
    const { summaries, finished } = await summariesOf(name);

    return progressViewOf({ information: informationOf(name), summaries, finished, state, options });
}

/**
 * @returns The series of the chart with this name.
 */
function seriesOf(chart: ChartDescription | undefined, name: string): ChartDescription['series'][number] {
    const series = chart?.series.find(candidate => candidate.name === name);
    if(series === undefined) {
        throw new Error(`The chart has no series ${name}.`);
    }

    return series;
}

/**
 * @returns The points of the line of the chart with this name.
 */
function pointsOf(chart: ChartDescription | undefined, name: string): LineSeries['points'] {
    return (seriesOf(chart, name) as LineSeries).points;
}

/**
 * @returns The band of the chart with this name.
 */
function bandOf(chart: ChartDescription | undefined, name: string): BandSeries {
    return seriesOf(chart, name) as BandSeries;
}

describe('given the progress of a minimised search', () => {
    test('a component has the band of the population, its median, the best and the best so far', async () => {
        // when
        const view = await progressOf('statistics-output');

        // then: a minimised best so far never gets worse
        const [chart] = view.components;
        const best = pointsOf(chart, 'Best of the iteration');
        const bestSoFar = pointsOf(chart, 'Best so far').map(([, y]) => y ?? Infinity);
        expect(chart.title).toBe('y:0: objective y:0, minimised');
        expect(chart.series.map(series => series.name))
            .toEqual(['Minimum to maximum', 'Quartiles', 'Median', 'Best of the iteration', 'Best so far']);
        expect(best.map(([x]) => x)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        expect(best).toEqual(bandOf(chart, 'Minimum to maximum').lower);
        expect(bestSoFar.every((value, index) => index === 0 || value <= bestSoFar[index - 1])).toBe(true);
    });

    test('the plan gives the progress of the iterations, and the times of the references are 0', async () => {
        // when
        const view = await progressOf('statistics-output');

        // then
        expect(view.budgets).toEqual([{ label: 'Iterations', used: 10, budget: 10, fraction: 1 }]);
        expect(view.elapsed).toBe(0);
        expect(view.status).toBe('Finished after 11 iterations');
    });

    test('the counters are x-axes, and the end of an iteration is the elapsed time', async () => {
        // when
        const view = await progressOf('statistics-output', { xAxis: 'evaluations.real', values: 'objective' });

        // then: the chosen axis is no curve of its own
        expect(view.xAxes.map(axis => axis.id))
            .toEqual(['iteration', 'evaluations.real', 'evaluations.surrogate', 'iteration.end']);
        expect(view.xAxes.at(-1)?.name).toBe('Elapsed time (s)');
        expect(view.xAxis).toBe('evaluations.real');
        expect(pointsOf(view.components[0], 'Median').map(([x]) => x))
            .toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
        expect(view.metrics.map(chart => chart.title)).not.toContain('evaluations.real');
    });

    test('an x-axis that the run does not have becomes the iteration', async () => {
        // when
        const view = await progressOf('statistics-output', { xAxis: 'evaluations.unknown', values: 'objective' });

        // then
        expect(view.xAxis).toBe('iteration');
    });
});

describe('given a maximised goal', () => {
    test('the objective is shown in its own direction, and the fitness on demand', async () => {
        // when
        const objective = await progressOf('hill-climbing-maximise');
        const fitness = await progressOf('hill-climbing-maximise', { xAxis: 'iteration', values: 'fitness' });

        // then
        expect(objective.components[0].title).toBe('y:0: objective y:0, maximised');
        expect(pointsOf(objective.components[0], 'Best of the iteration').at(-1)).toEqual([10, 1600.0000000000014]);
        expect(fitness.components[0].title).toBe('y:0: fitness, minimised');
        expect(pointsOf(fitness.components[0], 'Best of the iteration').at(-1)).toEqual([10, -1600.0000000000014]);
        expect(objective.hasObjectives).toBe(true);
    });

    test('a target goal shows the fitness, which is the distance', async () => {
        // given
        const { summaries } = await summariesOf('statistics-output');
        const information = informationOf('hill-climbing-evaluation-targets', 'memory-model/target-0/repetition-0');

        // when
        const view = progressViewOf({ information, summaries, state: 'unknown', options: DEFAULT_PROGRESS_OPTIONS });

        // then
        expect(view.components[0].title).toBe('y:0: fitness, minimised');
        expect(view.hasObjectives).toBe(false);
        expect(view.status).toBe('No end recorded, 11 iterations');
    });
});

describe('given a run with re-evaluations', () => {
    test('the best so far takes the fitness of its latest iteration, also outside the members', async () => {
        // when
        const { summaries } = await summariesOf('ea-re-evaluation-final-memory-model');

        // then: the best so far is tracked from iteration 1 on, and its value is the one of its latest evaluation
        expect(summaries[0].bestSoFar).toBeUndefined();
        expect(summaries.slice(1).every(summary => summary.components[0].fitness.bestSoFar !== undefined)).toBe(true);
    });
});

describe('given a run with values that are not finite, the times and the plan', () => {
    test('values that are not finite are left out, and an iteration without ranks has no statistics', async () => {
        // when
        const view = await progressOf('non-finite-values', { xAxis: 'iteration', values: 'objective' });

        // then: NaN in iteration 0 and -Infinity in iteration 1, the individual without fitness is no member,
        // and the best so far of iteration 2 is no member, with the fitness of its latest evaluation
        const [chart] = view.components;
        expect(chart.note).toBe('2 values that are not finite are left out. 1 iteration has no population with'
                                + ' values, e.g. since it was cut off.');
        expect(bandOf(chart, 'Minimum to maximum').lower).toEqual([[0, 1], [1, 0.5], [2, null]]);
        expect(pointsOf(chart, 'Median')[0]).toEqual([0, 2]);
        expect(pointsOf(chart, 'Best so far')).toEqual([[0, 1], [1, 0.5], [2, 0.25]]);
    });

    test('the budgets with a value give the progress, the evaluations together against all of them', async () => {
        // when
        const view = await progressOf('non-finite-values');

        // then
        expect(view.budgets).toEqual([
            { label: 'Iterations', used: 2, budget: 3, fraction: 2 / 3 },
            { label: 'Real evaluations', used: 10, budget: 10, fraction: 1 },
            { label: 'All evaluations', used: 12, budget: 12, fraction: 1 }
        ]);
    });

    test('the elapsed time and the durations come from the ends of the iterations', async () => {
        // when
        const view = await progressOf('non-finite-values');
        const elapsedAxis = await progressOf('non-finite-values', { xAxis: 'iteration.end', values: 'objective' });

        // then
        const elapsed = view.metrics.find(chart => chart.id === 'elapsed');
        const duration = view.metrics.find(chart => chart.id === 'duration');
        expect(view.elapsed).toBe(6000);
        expect(pointsOf(elapsed, 'Elapsed time (s)')).toEqual([[0, 1.5], [1, 4], [2, 5]]);
        expect(pointsOf(duration, 'Duration of the iteration (s)')).toEqual([[0, 1.5], [1, 2.5], [2, 1]]);
        expect(pointsOf(elapsedAxis.components[0], 'Median').map(([x]) => x)).toEqual([1.5, 4, 5]);
    });

    test('a run without its start has no elapsed time and no time axis', async () => {
        // given
        const { summaries } = await summariesOf('non-finite-values');
        const information = { ...informationOf('non-finite-values'), metrics: {} };

        // when
        const view = progressViewOf({ information, summaries, state: 'running', options: DEFAULT_PROGRESS_OPTIONS });

        // then
        expect(view.elapsed).toBeUndefined();
        expect(view.xAxes.map(axis => axis.id)).not.toContain('iteration.end');
        expect(view.metrics.map(chart => chart.id)).not.toContain('elapsed');
        expect(view.budgets).toEqual([]);
        expect(view.status).toBe('Running, 3 iterations so far');
    });
});
