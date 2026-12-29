/**
 * The view model of the memory model browser: the ranks and the individuals of one iteration, the details
 *   of the chosen individual with its relationships, and the steps of the iteration if the run wrote them.
 */
import type {
    ExecutionInformation,
    Individual,
    IndividualId,
    Iteration,
    Properties,
    Rank,
    Value
} from '@evoal/models/memory-model';

/**
 * A value as a tree: a model object has its attributes as children, an array its entries.
 */
export interface ValueNode {
    readonly label: string;
    /** The value as text, missing for a model object or an array. */
    readonly value?: string;
    readonly children?: readonly ValueNode[];
}

/**
 * An individual in the list of an iteration.
 */
export interface IndividualEntry {
    readonly id: IndividualId;
    /** The id with the fitness, e.g. `#12 · 0.998, 1.27`. */
    readonly label: string;
}

/**
 * A link to an individual: the latest iteration at or before the shown one that contains it.
 */
export interface IndividualLink {
    readonly id: IndividualId;
    /** `undefined` if no iteration read so far contains it. */
    readonly iteration?: number;
}

/**
 * A relationship of an individual with links to its targets and its partner.
 */
export interface RelationshipView {
    readonly kind: string;
    readonly targets: readonly IndividualLink[];
    readonly partner?: IndividualLink;
    readonly properties: readonly ValueNode[];
}

/**
 * The details of an individual.
 */
export interface IndividualDetails {
    readonly id: IndividualId;
    readonly rank?: number;
    readonly input: readonly ValueNode[];
    readonly output: readonly ValueNode[];
    /** The fitness by component, smaller is better. */
    readonly fitness: readonly ValueNode[];
    readonly properties: readonly ValueNode[];
    readonly texts: readonly { readonly name: string, readonly text: string }[];
    readonly relationships: readonly RelationshipView[];
}

/**
 * A step of an iteration with the individuals it put out.
 */
export interface StepView {
    readonly description: string;
    readonly ranks?: readonly { readonly number: number, readonly members: readonly IndividualId[] }[];
    readonly individuals?: readonly IndividualId[];
}

/**
 * What the memory model tab shows of an iteration.
 */
export interface BrowserView {
    readonly iteration: number;
    readonly ranks: readonly { readonly number: number, readonly members: readonly IndividualEntry[] }[];
    /** The individuals of the file that are no members, e.g. the outputs of steps or the best so far. */
    readonly others: readonly IndividualEntry[];
    readonly bestSoFar?: IndividualId;
    readonly steps: readonly StepView[];
    readonly selected?: IndividualDetails;
}

/**
 * @param selected The chosen individual, without it the first member of the best rank.
 * @param iterationOf The latest iteration at or before a number that contains an individual.
 * @returns What the memory model tab shows of the iteration.
 */
export function browserViewOf(information: ExecutionInformation,
                              iteration: Iteration,
                              selected: IndividualId | undefined,
                              iterationOf: (id: IndividualId, number: number) => number | undefined): BrowserView {
    const byId = new Map(iteration.individuals.map(individual => [individual.id, individual]));
    const entryOf = (id: IndividualId): IndividualEntry => ({ id, label: labelOf(id, byId.get(id)) });
    const members = new Set(iteration.ranks.flatMap(rank => rank.members));
    const ranks = iteration.ranks.map(rank => ({ number: rank.number, members: rank.members.map(entryOf) }));
    const others = iteration.individuals.filter(individual => !members.has(individual.id))
                                        .map(individual => entryOf(individual.id));
    const chosenId = selected !== undefined && byId.has(selected) ? selected
        : iteration.ranks[0]?.members[0] ?? iteration.individuals[0]?.id;
    const chosen = chosenId === undefined ? undefined : byId.get(chosenId);
    const linkOf = (id: IndividualId): IndividualLink => {
        const found = byId.has(id) ? iteration.number : iterationOf(id, iteration.number);
        return found === undefined ? { id } : { id, iteration: found };
    };

    return {
        iteration: iteration.number,
        ranks,
        others,
        ...(iteration.bestSoFar === undefined ? {} : { bestSoFar: iteration.bestSoFar }),
        steps: iteration.steps.map(step => step.kind === 'ordered'
            ? {
                description: step.description,
                ranks: step.ranks.map(rank => ({ number: rank.number, members: rank.members }))
            }
            : { description: step.description, individuals: step.individuals }),
        ...(chosen === undefined ? {} : { selected: detailsOf(information, chosen, iteration.ranks, linkOf) })
    };
}

/**
 * @returns The details of the individual.
 */
function detailsOf(information: ExecutionInformation,
                   individual: Individual,
                   ranks: readonly Rank[],
                   linkOf: (id: IndividualId) => IndividualLink): IndividualDetails {
    const rank = ranks.find(candidate => candidate.members.includes(individual.id))?.number;
    const components = information.fitness.components;
    const relationships = individual.relationships.map(relationship => ({
        kind: relationship.kind,
        targets: relationship.targets.map(linkOf),
        ...(relationship.partner === undefined ? {} : { partner: linkOf(relationship.partner) }),
        properties: propertyNodesOf(relationship.properties)
    }));

    return {
        id: individual.id,
        ...(rank === undefined ? {} : { rank }),
        input: Object.entries(individual.input).map(([name, value]) => valueNodeOf(name, value)),
        output: Object.entries(individual.output).map(([name, value]) => valueNodeOf(name, value)),
        fitness: individual.fitness.map((value, index) => ({ label: components[index]?.name ?? `${index}`,
                                                              value: String(value) })),
        properties: propertyNodesOf(individual.properties),
        texts: Object.entries(individual.texts ?? {}).map(([name, text]) => ({ name, text })),
        relationships
    };
}

/**
 * @returns The value as a tree, a model object with its type and its attributes.
 */
export function valueNodeOf(label: string, value: Value): ValueNode {
    if(Array.isArray(value)) {
        return { label, children: value.map((entry, index) => valueNodeOf(`[${index}]`, entry)) };
    }

    if(typeof value === 'object' && value !== null) {
        const children = Object.entries(value.values).map(([name, entry]) => valueNodeOf(name, entry));
        return { label: `${label}: ${value.type}`, children };
    }

    return { label, value: value === null ? 'unset' : String(value) };
}

/**
 * @returns The properties as nodes, a list as a node with its entries.
 */
function propertyNodesOf(properties: Properties | undefined): ValueNode[] {
    return Object.entries(properties ?? {}).map(([name, value]) => Array.isArray(value)
        ? { label: name, value: value.map(String).join(', ') }
        : { label: name, value: String(value) });
}

/**
 * @returns The id of the individual with its fitness, shortened.
 */
function labelOf(id: IndividualId, individual: Individual | undefined): string {
    const fitness = individual?.fitness ?? [];
    if(fitness.length === 0) {
        return `#${id}`;
    }

    const values = fitness.map(value => typeof value === 'number' ? Number(value.toPrecision(4)).toString() : value);
    return `#${id} · ${values.join(', ')}`;
}
