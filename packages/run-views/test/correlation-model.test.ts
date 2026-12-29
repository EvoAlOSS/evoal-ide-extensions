import { describe, expect, test } from 'vitest';

import type { ExecutionInformation } from '@evoal/models/memory-model';

import type { HeatmapSeries } from '../src/chart.js';
import { correlatedFeaturesOf, correlationViewOf } from '../src/correlation-model.js';
import { informationOf, iterationOf } from './memory-folder.ts';

describe('given a search space of ratio scales', () => {
    test('the heatmaps show the correlation and the covariance of the features over the members', () => {
        // when
        const view = correlationViewOf(informationOf('ea-nsga2'), iterationOf('ea-nsga2', 10));

        // then: every feature correlates with itself
        const correlation = view.charts[0].series[0] as HeatmapSeries;
        expect(view.reason).toBeUndefined();
        expect(view.charts.map(chart => chart.id)).toEqual(['correlation', 'covariance']);
        expect(correlation.cells).toHaveLength(25);
        expect(correlation.range).toEqual([-1, 1]);
        expect(correlation.cells.filter(([x, y]) => x === y).map(([, , value]) => value)).toEqual([1, 1, 1, 1, 1]);
        expect(view.charts[0].xAxis.labels).toEqual(['x:0', 'x:1', 'x:2', 'x:3', 'x:4']);
    });
});

describe('given features that cannot be correlated', () => {
    test('nominal, ordinal and unscaled features are left out', () => {
        // given
        const information = informationOf('non-finite-values');

        // when
        const features = correlatedFeaturesOf(information);

        // then
        expect(features.map(feature => feature.name)).toEqual(['x:0', 'x:2']);
    });

    test('fewer than 3 members with finite values give a reason', () => {
        // given: iteration 1 has three members, and one of them has x:2 = Infinity
        const iteration = iterationOf('non-finite-values', 1);

        // when
        const view = correlationViewOf(informationOf('non-finite-values'), iteration);

        // then
        expect(view.charts).toEqual([]);
        expect(view.reason)
            .toBe('The correlations need at least 3 members with finite values, and iteration 1 has 2.');
    });

    test('a model tree in the search space gives a reason', () => {
        // when
        const view = correlationViewOf(informationOf('gp-two-inputs'), iterationOf('gp-two-inputs', 0));

        // then
        expect(view.reason).toMatch(/at least two features .* and this run has none\.$/);
    });

    test('a feature with zero variance has no correlation', () => {
        // given: x:1 is 1.0 in every individual, and member 2 with the fitness NaN is still a member
        const information = informationOf('non-finite-values');
        const withConstant: ExecutionInformation = {
            ...information,
            searchSpace: information.searchSpace.map(feature => ({ ...feature, scale: 'cardinal' }))
        };

        // when
        const view = correlationViewOf(withConstant, iterationOf('non-finite-values', 0));

        // then
        const cells = (view.charts[0].series[0] as HeatmapSeries).cells;
        expect(view.charts[0].note).toBe('x:1 has zero variance and no correlation.');
        expect(cells.filter(([x, y]) => x === 1 || y === 1).every(([, , value]) => value === null)).toBe(true);
    });
});
