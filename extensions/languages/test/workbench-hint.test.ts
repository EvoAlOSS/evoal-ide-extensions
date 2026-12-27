import { describe, expect, test } from 'vitest';

import { showsWorkbenchHint, type HintSituation } from '../src/workbench-hint.ts';

/** A start without the Workbench that has not seen the hint. */
const FIRST_START: HintSituation = { workbenchInstalled: false, shownBefore: false };

describe('given the hint that the runs are in the Workbench', () => {
    test('a start without the Workbench shows it the first time', () => {
        // when
        const shows = showsWorkbenchHint(FIRST_START);

        // then
        expect(shows).toBe(true);
    });

    test.each([
        ['the Workbench is installed', { ...FIRST_START, workbenchInstalled: true }],
        ['the hint was shown before', { ...FIRST_START, shownBefore: true }]
    ])('it is not shown if %s', (_reason, situation) => {
        // when
        const shows = showsWorkbenchHint(situation);

        // then
        expect(shows).toBe(false);
    });
});
