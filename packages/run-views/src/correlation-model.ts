/**
 * The view model of the correlations of the search space in one iteration: the Pearson correlation and the
 *   covariance of the features with an interval or ratio scale over the members of the population.
 */
import type { ExecutionInformation, Feature, Iteration } from '@evoal/models/memory-model';

import type { ChartDescription } from './chart.js';
import { populationOf } from './run-data.js';
import { correlationsOf, finiteOf } from './statistics.js';

/** The least number of members for which the correlations are computed. */
export const MINIMUM_MEMBERS = 3;

/**
 * What the correlation tab shows of an iteration.
 */
export interface CorrelationView {
    readonly iteration: number;
    /** The heatmaps of the correlation and of the covariance. */
    readonly charts: readonly ChartDescription[];
    /** Why there are no heatmaps. */
    readonly reason?: string;
}

/**
 * @returns The features of the search space whose values can be correlated: numbers with an interval scale
 *   (`cardinal`) or a ratio scale (`quotient`). Nominal and ordinal features and features without a scale
 *   are left out.
 */
export function correlatedFeaturesOf(information: ExecutionInformation): Feature[] {
    return information.searchSpace.filter(feature => (feature.type === 'integer' || feature.type === 'real')
                                                     && (feature.scale === 'cardinal' || feature.scale === 'quotient'));
}

/**
 * @returns What the correlation tab shows of the iteration. A member with a value that is not finite is left
 *   out, and a feature with zero variance has no correlation.
 */
export function correlationViewOf(information: ExecutionInformation, iteration: Iteration): CorrelationView {
    const base = { iteration: iteration.number, charts: [] };
    const features = correlatedFeaturesOf(information);
    if(features.length < 2) {
        return { ...base, reason: 'The correlations need at least two features of the search space with numbers on an'
                                  + ' interval or ratio scale (cardinal or quotient), and this run has '
                                  + `${features.length === 0 ? 'none' : 'one'}.` };
    }

    const rows: number[][] = [];
    for(const individual of populationOf(iteration)) {
        const values = features.map(feature => finiteOf(individual.input[feature.name]));
        if(values.every((value): value is number => value !== undefined)) {
            rows.push(values);
        }
    }

    if(rows.length < MINIMUM_MEMBERS) {
        return { ...base, reason: `The correlations need at least ${MINIMUM_MEMBERS} members with finite values, and`
                                  + ` iteration ${iteration.number} has ${rows.length}.` };
    }

    const { correlation, covariance } = correlationsOf(rows);
    const labels = features.map(feature => feature.name);
    const constant = features.filter((_, index) => correlation[index][index] === undefined)
                             .map(feature => feature.name);
    const leftOut = populationOf(iteration).length - rows.length;
    const notes = [
        ...(constant.length === 0 ? [] : [`${constant.join(', ')} ${constant.length === 1 ? 'has' : 'have'} zero`
                                          + ' variance and no correlation.']),
        ...(leftOut === 0 ? [] : [`${leftOut} ${leftOut === 1 ? 'member' : 'members'} with values that are not finite`
                                  + ` ${leftOut === 1 ? 'is' : 'are'} left out.`])
    ];
    const note = notes.length === 0 ? {} : { note: notes.join(' ') };
    const largest = Math.max(...covariance.flat().map(value => Math.abs(value)), Number.MIN_VALUE);
    const heatmap = (id: string, title: string, matrix: readonly (readonly (number | undefined)[])[],
                     range: readonly [number, number]): ChartDescription => ({
        id,
        title,
        xAxis: { name: 'Feature', kind: 'category', labels },
        yAxis: { name: 'Feature', kind: 'category', labels },
        series: [{
            kind: 'heatmap',
            name: title,
            cells: matrix.flatMap((row, y) => row.map((value, x) => [x, y, value ?? null] as const)),
            range
        }],
        ...note
    });

    return {
        iteration: iteration.number,
        charts: [
            heatmap('correlation', `Pearson correlation in iteration ${iteration.number}`, correlation, [-1, 1]),
            heatmap('covariance', `Covariance in iteration ${iteration.number}`, covariance, [-largest, largest])
        ]
    };
}
