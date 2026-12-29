import { describe, expect, test } from 'vitest';

import type { ScatterSeries } from '../src/chart.js';
import { dimensionsOf, populationViewOf } from '../src/population-model.js';
import { informationOf, iterationOf } from './memory-folder.ts';

describe('given a run with two objectives', () => {
    const information = informationOf('ea-nsga2');
    const iteration = iterationOf('ea-nsga2', 10);

    test('the scatter plot shows the front of the fitness by default, coloured by rank', () => {
        // when
        const view = populationViewOf(information, iteration, undefined);

        // then: the members of the ranks only, not the parents and children of the steps
        const scatter = view.chart?.series[0] as ScatterSeries;
        const members = iteration.ranks.flatMap(rank => rank.members);
        expect(view.x).toBe('fitness/0');
        expect(view.y).toBe('fitness/1');
        expect(scatter.points).toHaveLength(members.length);
        expect(scatter.groups).toEqual([0, iteration.ranks.length - 1]);
        expect(scatter.points.filter(point => point[2] === 0).map(point => point[3]).sort())
            .toEqual([...iteration.ranks[0].members].sort());
    });

    test('the chosen dimensions are kept, and unknown ones become the default', () => {
        // when
        const chosen = populationViewOf(information, iteration, { x: 'input/x:0', y: 'output/f:2' });
        const unknown = populationViewOf(information, iteration, { x: 'input/x:9', y: 'output/f:2' });

        // then
        expect(chosen.chart?.xAxis.name).toBe('x:0 (search)');
        expect(chosen.chart?.yAxis.name).toBe('f:2 (objective)');
        expect(unknown.x).toBe('fitness/0');
    });
});

describe('given a run with model trees', () => {
    test('the model of the search space is no dimension, so the objective and the fitness are plotted', () => {
        // given
        const information = informationOf('gp-two-inputs');

        // when
        const view = populationViewOf(information, iterationOf('gp-two-inputs', 5), undefined);

        // then
        expect(dimensionsOf(information).map(dimension => dimension.id)).toEqual(['output/error', 'fitness/0']);
        expect(view.chart?.series[0].kind).toBe('scatter');
    });
});

describe('given values that are not finite and an iteration without ranks', () => {
    const information = informationOf('non-finite-values');

    test('a member with a value that is not finite is left out and counted', () => {
        // given
        const iteration = iterationOf('non-finite-values', 1);

        // when
        const view = populationViewOf(information, iteration, { x: 'input/x:2', y: 'fitness/0' });

        // then: member 5 has x:2 = Infinity and member 6 the fitness -Infinity
        expect((view.chart?.series[0] as ScatterSeries).points.map(point => point[3])).toEqual([3]);
        expect(view.chart?.note).toBe('2 members with values that are not finite are left out.');
    });

    test('an iteration without ranks has no population to plot', () => {
        // when
        const view = populationViewOf(information, iterationOf('non-finite-values', 2), undefined);

        // then
        expect(view.chart).toBeUndefined();
        expect(view.reason).toBe('Iteration 2 has no population, e.g. since it was cut off.');
    });
});
