/**
 * The view model of the population of one iteration: its members as points in two numeric dimensions of
 *   the input, the output and the fitness, coloured by their ranks.
 */
import type { ExecutionInformation, Individual, Iteration } from '@evoal/models/memory-model';

import type { ChartDescription } from './chart.js';
import { populationOf, ranksOf } from './run-data.js';
import { finiteOf, isNonFinite } from './statistics.js';

/**
 * A numeric dimension of the individuals that the scatter plot can show.
 */
export interface Dimension {
    /** `input/<feature>`, `output/<feature>` or `fitness/<index of the component>`. */
    readonly id: string;
    readonly label: string;
}

/**
 * The two dimensions that the user chose, by their ids.
 */
export interface PopulationAxes {
    readonly x: string;
    readonly y: string;
}

/**
 * What the population tab shows of an iteration.
 */
export interface PopulationView {
    readonly iteration: number;
    readonly dimensions: readonly Dimension[];
    readonly x?: string;
    readonly y?: string;
    readonly chart?: ChartDescription;
    /** Why there is no chart. */
    readonly reason?: string;
}

/**
 * @returns The numeric dimensions of the run: the integer and real features of the search and the
 *   optimisation space, and the components of the fitness. Structured values, texts and enums are left out.
 */
export function dimensionsOf(information: ExecutionInformation): Dimension[] {
    const numeric = (type: string): boolean => type === 'integer' || type === 'real';
    const inputs = information.searchSpace
        .filter(feature => numeric(feature.type))
        .map(feature => ({ id: `input/${feature.name}`, label: `${feature.name} (search)` }));
    const outputs = information.optimisationSpace.filter(feature => numeric(feature.type))
                                                 .map(feature => ({ id: `output/${feature.name}`,
                                                                    label: `${feature.name} (objective)` }));
    const fitness = information.fitness.components.map((component, index) => ({
        id: `fitness/${index}`,
        label: `${component.name} (fitness)`
    }));

    return [...inputs, ...outputs, ...fitness];
}

/**
 * @returns The axes of a new view: the first two components of the fitness of a run with several, which
 *   shows the front, otherwise the first two features of the search space, otherwise the first two
 *   dimensions.
 */
export function defaultAxesOf(dimensions: readonly Dimension[]): PopulationAxes | undefined {
    const fitness = dimensions.filter(dimension => dimension.id.startsWith('fitness/'));
    const inputs = dimensions.filter(dimension => dimension.id.startsWith('input/'));
    const [x, y] = fitness.length >= 2 ? fitness : inputs.length >= 2 ? inputs : dimensions;

    return x === undefined || y === undefined ? undefined : { x: x.id, y: y.id };
}

/**
 * @param axes The chosen dimensions, the default ones if they are missing or unknown.
 * @returns What the population tab shows of the iteration.
 */
export function populationViewOf(information: ExecutionInformation,
                                 iteration: Iteration,
                                 axes: PopulationAxes | undefined): PopulationView {
    const dimensions = dimensionsOf(information);
    const known = (id: string | undefined): boolean => dimensions.some(dimension => dimension.id === id);
    const chosen = axes !== undefined && known(axes.x) && known(axes.y) ? axes : defaultAxesOf(dimensions);
    const base = { iteration: iteration.number, dimensions };
    if(chosen === undefined) {
        return { ...base, reason: 'The run has fewer than two numeric values per individual to plot.' };
    }

    const population = populationOf(iteration);
    if(population.length === 0) {
        const reason = `Iteration ${String(iteration.number)} has no population, e.g. since it was cut off.`;
        return { ...base, ...chosen, reason };
    }

    const ranks = ranksOf(iteration);
    const points: (readonly [number, number, number, number])[] = [];
    let leftOut = 0;
    for(const individual of population) {
        const x = finiteOf(valueOf(individual, chosen.x));
        const y = finiteOf(valueOf(individual, chosen.y));
        if(x === undefined || y === undefined) {
            leftOut += isNonFinite(valueOf(individual, chosen.x)) || isNonFinite(valueOf(individual, chosen.y)) ? 1 : 0;
            continue;
        }

        points.push([x, y, ranks.get(individual.id) ?? 0, individual.id]);
    }

    const rankNumbers = points.map(point => point[2]);
    const groups: readonly [number, number] = rankNumbers.length === 0 ? [0, 0]
        : [Math.min(...rankNumbers), Math.max(...rankNumbers)];
    const labelOf = (id: string): string => dimensions.find(dimension => dimension.id === id)?.label ?? id;
    const note = leftOut === 0 ? {}
        : { note: leftOut === 1 ? '1 member with a value that is not finite is left out.'
            : `${leftOut} members with values that are not finite are left out.` };
    const chart: ChartDescription = {
        id: 'population',
        title: `Population of iteration ${iteration.number}`,
        xAxis: { name: labelOf(chosen.x), kind: 'value' },
        yAxis: { name: labelOf(chosen.y), kind: 'value' },
        series: [{ kind: 'scatter', name: 'Members', points, groupName: 'Rank', groups }],
        ...note
    };

    return { ...base, ...chosen, chart };
}

/**
 * @returns The value of the individual in the dimension, as the file holds it.
 */
function valueOf(individual: Individual, dimension: string): unknown {
    const separator = dimension.indexOf('/');
    const kind = dimension.slice(0, separator);
    const name = dimension.slice(separator + 1);
    switch(kind) {
        case 'input':
            return individual.input[name];
        case 'output':
            return individual.output[name];
        default:
            return individual.fitness[Number(name)];
    }
}
