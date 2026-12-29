import { describe, expect, test } from 'vitest';

import { browserViewOf, valueNodeOf } from '../src/browser-model.js';
import { informationOf, iterationOf } from './memory-folder.ts';

/** Finds no individual in an earlier iteration. */
const nowhere = (): undefined => undefined;

describe('given an iteration of the steps version', () => {
    const information = informationOf('ea-nsga2');
    const iteration = iterationOf('ea-nsga2', 1);

    test('the ranks hold the members, the other individuals the outputs of the steps', () => {
        // when
        const view = browserViewOf(information, iteration, undefined, nowhere);

        // then
        const members = view.ranks.flatMap(rank => rank.members.map(entry => entry.id));
        expect(members).toEqual(iteration.ranks.flatMap(rank => rank.members));
        expect(members.length + view.others.length).toBe(iteration.individuals.length);
        expect(view.steps.map(step => step.description)).toEqual(iteration.steps.map(step => step.description));
        expect(view.selected?.id).toBe(iteration.ranks[0].members[0]);
    });

    test('the details have the properties, and a target in the file links to this iteration', () => {
        // given
        const child = iteration.individuals.find(individual => individual.relationships.some(relationship =>
            relationship.targets.some(target => iteration.individuals.some(other => other.id === target))));
        if(child === undefined) {
            throw new Error('The fixture has no child of an individual of the same iteration.');
        }

        // when
        const view = browserViewOf(information, iteration, child.id, nowhere);

        // then
        const targets = view.selected?.relationships.flatMap(relationship => relationship.targets) ?? [];
        expect(view.selected?.id).toBe(child.id);
        expect(targets.some(target => target.iteration === 1)).toBe(true);
        expect(view.selected?.properties.map(property => property.label)).toEqual(Object.keys(child.properties ?? {}));
    });
});

describe('given an iteration whose parents are in earlier iterations', () => {
    test('a target links to the latest iteration that contains it, and a partner is linked as well', () => {
        // given
        const information = informationOf('non-finite-values');
        const iterationOfTarget = (id: number, number: number): number | undefined =>
            id <= 4 && number >= 0 ? 0 : undefined;

        // when
        const view = browserViewOf(information, iterationOf('non-finite-values', 1), 6, iterationOfTarget);

        // then
        expect(view.selected?.relationships).toEqual([{
            kind: 'recombination',
            targets: [{ id: 0, iteration: 0 }, { id: 1, iteration: 0 }],
            partner: { id: 7 },
            properties: []
        }]);
        expect(view.selected?.fitness).toEqual([{ label: 'y:0', value: '-Infinity' }]);
    });

    test('the best so far outside the ranks is another individual of the iteration', () => {
        // given
        const iteration = iterationOf('non-finite-values', 2);

        // when
        const view = browserViewOf(informationOf('non-finite-values'), iteration, undefined, nowhere);

        // then
        expect(view.ranks).toEqual([]);
        expect(view.others.map(entry => entry.label)).toEqual(['#5 · 0.25']);
        expect(view.bestSoFar).toBe(5);
        expect(view.selected?.id).toBe(5);
    });
});

describe('given a model tree', () => {
    test('a model object is a node with its type and its attributes as children', () => {
        // given
        const iteration = iterationOf('gp-two-inputs', 0);

        // when
        const view = browserViewOf(informationOf('gp-two-inputs'), iteration, undefined, nowhere);
        const values = valueNodeOf('values', [1, null]);

        // then
        const [tree] = view.selected?.input ?? [];
        expect(tree.label).toMatch(/^regression-function: de\.evoal\.optimisation\.gp\.genetic-programming\./);
        expect(tree.children?.length).toBeGreaterThan(0);
        expect(values).toEqual({ label: 'values', children: [{ label: '[0]', value: '1' },
                                                             { label: '[1]', value: 'unset' }] });
    });
});
