import { describe, expect, test } from 'vitest';

import { correlationsOf, finiteOf, fiveNumbersOf, isNonFinite } from '../src/statistics.js';

describe('given values of the memory model', () => {
    test('the strings of non-finite numbers are no finite numbers', () => {
        // given
        const values = [1.5, 'NaN', 'Infinity', '-Infinity', Number.NaN, 'text', null];

        // when
        const finite = values.map(finiteOf);
        const nonFinite = values.map(isNonFinite);

        // then
        expect(finite).toEqual([1.5, undefined, undefined, undefined, undefined, undefined, undefined]);
        expect(nonFinite).toEqual([false, true, true, true, true, false, false]);
    });
});

describe('given finite numbers', () => {
    test('the quartiles interpolate between the order statistics, as R and NumPy do by default', () => {
        // when
        const numbers = fiveNumbersOf([7, 1, 3, 5]);

        // then
        expect(numbers).toEqual({ min: 1, q1: 2.5, median: 4, q3: 5.5, max: 7 });
    });

    test('one value is all five numbers, and no value has none', () => {
        // when
        const one = fiveNumbersOf([2]);
        const none = fiveNumbersOf([]);

        // then
        expect(one).toEqual({ min: 2, q1: 2, median: 2, q3: 2, max: 2 });
        expect(none).toBeUndefined();
    });

    test('the correlation of a linear relation is 1, and a constant variable has none', () => {
        // given
        const rows = [[1, 2, 5], [2, 4, 5], [3, 6, 5]];

        // when
        const { correlation, covariance } = correlationsOf(rows);

        // then
        expect(correlation[0][1]).toBeCloseTo(1);
        expect(correlation[2][2]).toBeUndefined();
        expect(correlation[0][2]).toBeUndefined();
        expect(covariance[0][1]).toBeCloseTo(2);
        expect(covariance[2][2]).toBe(0);
    });
});
