/**
 * The data of a run as the views get it: the updates of a provider in their order, and the summaries of the
 *   iterations, which the provider keeps instead of the files.
 */
import type {
    ExecutionFinished,
    ExecutionInformation,
    Individual,
    IndividualId,
    Iteration
} from '@evoal/models/memory-model';

import type { Disposable } from './folder-access.js';
import { finiteOf, fiveNumbersOf, isNonFinite, type FiveNumbers } from './statistics.js';

/**
 * An update of a run, in the order of the run: `started`, then `iteration` in the order of the numbers, then
 *   `finished`. `reset` says that the run starts again, e.g. since its folder was deleted. `reading` says how
 *   many of the iteration files of the folder have been read, and `problem` why the folder cannot be read.
 */
export type RunUpdate =
    | { readonly kind: 'started', readonly information: ExecutionInformation }
    | { readonly kind: 'iteration', readonly summary: IterationSummary }
    | { readonly kind: 'finished', readonly finished: ExecutionFinished }
    | { readonly kind: 'reset' }
    | { readonly kind: 'reading', readonly read: number, readonly total: number }
    | { readonly kind: 'problem', readonly message: string };

/**
 * The source of the data of one run, e.g. its folder.
 */
export interface RunDataProvider {
    /**
     * Delivers the updates to the listener. A listener that subscribes late first gets the updates so far,
     *   without the `reading` updates that have passed.
     *
     * @returns Ends the delivery.
     */
    subscribe(listener: (update: RunUpdate) => void): Disposable;

    /**
     * Reads an iteration again, since the provider keeps only its summary.
     *
     * @returns The iteration, or `undefined` if it is not there (any more).
     */
    iteration(number: number): Promise<Iteration | undefined>;

    /**
     * @param id An individual of the run.
     * @param number The number of an iteration.
     * @returns The latest iteration at or before that one that contains the individual, or `undefined` if
     *   none does.
     */
    iterationOf(id: IndividualId, number: number): number | undefined;

    dispose(): void;
}

/**
 * The summary of a value of the individuals of a population: of a component of the fitness, or of the
 *   objective of its goal.
 */
export interface ValueSummary {
    /** The five numbers of the finite values of the population, `undefined` if there are none. */
    readonly population?: FiveNumbers;
    /** The best finite value of the population in the direction of the value. */
    readonly best?: number;
    /** The value of the best individual so far, if the run tracks it and the value is finite. */
    readonly bestSoFar?: number;
    /** How many values of the population are not finite, which the statistics leave out. */
    readonly nonFinite: number;
}

/**
 * The summary of one component of the fitness in an iteration.
 */
export interface ComponentSummary {
    /** The minimised fitness of the component. */
    readonly fitness: ValueSummary;
    /** The objective `output[goal]` of a component whose goal is minimised or maximised, in its direction. */
    readonly objective?: ValueSummary;
}

/**
 * What the views keep of an iteration: the statistics of its population and its metrics. The population
 *   is the members of the ranks of the iteration with a fitness.
 */
export interface IterationSummary {
    readonly number: number;
    /** The number of members of the ranks with a fitness. */
    readonly members: number;
    /** By component, in the order of `fitness.components`. */
    readonly components: readonly ComponentSummary[];
    readonly bestSoFar?: IndividualId;
    /** The finite values of the iteration metrics. */
    readonly metrics: Readonly<Record<string, number>>;
    /** The iteration metrics whose values are not finite. */
    readonly nonFiniteMetrics: readonly string[];
}

/**
 * How a component of the fitness relates to its objective.
 */
export interface ComponentGoal {
    readonly name: string;
    /** The objective, if the goal of the component minimises or maximises it. */
    readonly objective?: string;
    readonly direction?: 'minimise' | 'maximise';
}

/**
 * @returns The goals of the components of the fitness: a component that names a goal that minimises or
 *   maximises has its objective, every other one only its fitness.
 */
export function componentGoalsOf(information: ExecutionInformation): ComponentGoal[] {
    return information.fitness.components.map(component => {
        const goal = information.problem.goals.find(candidate => candidate.feature === component.goal);
        if(goal === undefined || goal.direction === 'target') {
            return { name: component.name };
        }

        return { name: component.name, objective: goal.feature, direction: goal.direction };
    });
}

/**
 * @returns The members of the ranks of the iteration that have a fitness, each once, in the order of the
 *   ranks.
 */
export function populationOf(iteration: Iteration): Individual[] {
    const byId = new Map(iteration.individuals.map(individual => [individual.id, individual]));
    const members = new Set(iteration.ranks.flatMap(rank => rank.members));

    return [...members].map(id => byId.get(id))
                       .filter((individual): individual is Individual => individual !== undefined
                                                                         && individual.fitness.length > 0);
}

/**
 * @returns The rank of each member of the iteration, by id.
 */
export function ranksOf(iteration: Iteration): Map<IndividualId, number> {
    const ranks = new Map<IndividualId, number>();
    for(const rank of iteration.ranks) {
        for(const member of rank.members) {
            if(!ranks.has(member)) {
                ranks.set(member, rank.number);
            }
        }
    }

    return ranks;
}

/**
 * The individuals of a run so far: in which iterations each one is, and its latest fitness and objectives.
 *   The best individual so far takes its values from the latest iteration that contains it, since a
 *   re-evaluation keeps the id and changes the fitness.
 */
export class IndividualIndex {
    private readonly iterations = new Map<IndividualId, number[]>();
    private readonly values = new Map<IndividualId, { fitness: unknown[], objectives: unknown[] }>();

    /**
     * @param goals The goals of the components of the fitness.
     */
    constructor(private readonly goals: readonly ComponentGoal[]) {
    }

    /**
     * Adds the individuals of the next iteration.
     */
    add(iteration: Iteration): void {
        for(const individual of iteration.individuals) {
            const numbers = this.iterations.get(individual.id) ?? [];
            if(numbers.at(-1) !== iteration.number) {
                numbers.push(iteration.number);
            }

            this.iterations.set(individual.id, numbers);
            if(individual.fitness.length > 0) {
                const objectives = this.goals.map(goal => goal.objective === undefined ? undefined
                    : individual.output[goal.objective]);
                this.values.set(individual.id, { fitness: individual.fitness, objectives });
            }
        }
    }

    /**
     * @returns The latest iteration at or before the number that contains the individual.
     */
    iterationOf(id: IndividualId, number: number): number | undefined {
        const numbers = this.iterations.get(id) ?? [];
        let found: number | undefined;
        for(const candidate of numbers) {
            if(candidate > number) {
                break;
            }

            found = candidate;
        }

        return found;
    }

    /**
     * @returns The latest fitness value of the component of the individual, if it is finite.
     */
    fitnessOf(id: IndividualId, component: number): number | undefined {
        return finiteOf(this.values.get(id)?.fitness[component]);
    }

    /**
     * @returns The latest objective of the component of the individual, if it is finite.
     */
    objectiveOf(id: IndividualId, component: number): number | undefined {
        return finiteOf(this.values.get(id)?.objectives[component]);
    }
}

/**
 * Summarises the next iteration of a run. The index has to contain the iteration already.
 *
 * @returns The summary of the iteration.
 */
export function summaryOf(iteration: Iteration,
                          goals: readonly ComponentGoal[],
                          index: IndividualIndex): IterationSummary {
    const population = populationOf(iteration);
    const best = iteration.bestSoFar;
    const components = goals.map((goal, component): ComponentSummary => {
        const fitness = valueSummaryOf(population.map(individual => individual.fitness[component]), 'minimise',
                                       best === undefined ? undefined : index.fitnessOf(best, component));
        if(goal.objective === undefined || goal.direction === undefined) {
            return { fitness };
        }

        const objectiveName = goal.objective;
        const objective = valueSummaryOf(population.map(individual => individual.output[objectiveName]), goal.direction,
                                         best === undefined ? undefined : index.objectiveOf(best, component));
        return { fitness, objective };
    });
    const metrics: Record<string, number> = {};
    const nonFiniteMetrics: string[] = [];
    for(const [name, value] of Object.entries(iteration.metrics)) {
        const finite = finiteOf(value);
        if(finite === undefined) {
            nonFiniteMetrics.push(name);
        } else {
            metrics[name] = finite;
        }
    }

    return {
        number: iteration.number,
        members: population.length,
        components,
        ...(best === undefined ? {} : { bestSoFar: best }),
        metrics,
        nonFiniteMetrics
    };
}

/**
 * @param values The values of the population, which may be missing or not finite.
 * @param direction Whether smaller or larger values are better.
 * @param bestSoFar The value of the best individual so far.
 */
function valueSummaryOf(values: readonly unknown[],
                        direction: 'minimise' | 'maximise',
                        bestSoFar: number | undefined): ValueSummary {
    const finite = values.map(value => finiteOf(value)).filter((value): value is number => value !== undefined);
    const nonFinite = values.filter(value => isNonFinite(value)).length;
    const population = fiveNumbersOf(finite);
    const best = population === undefined ? undefined : direction === 'minimise' ? population.min : population.max;

    return {
        ...(population === undefined ? {} : { population }),
        ...(best === undefined ? {} : { best }),
        ...(bestSoFar === undefined ? {} : { bestSoFar }),
        nonFinite
    };
}
