import { describe, expect, test } from 'vitest';

import type { ApiVersion } from '@evoal/languages-api';

import { installationKindProblemOf, languagesApiOf, type ExtensionVersions } from '../src/languages-api.ts';

/** The version of the API that the Workbench of the tests was built with. */
const NEEDED: ApiVersion = { major: 2, minor: 1 };

/** Both extensions installed. */
const VERSIONS: ExtensionVersions = { languages: '0.9.57', workbench: '0.9.58' };

/**
 * @returns An API of this version, as EvoAl Languages returns it.
 */
function apiOf(major: number, minor: number): object {
    return { version: { major, minor }, runSettingsOf: () => ({ problem: 'none' }) };
}

describe('given the API of EvoAl Languages', () => {
    test.each([
        ['the same version', apiOf(2, 1)],
        ['a newer minor version', apiOf(2, 4)]
    ])('the Workbench uses %s', (_kind, value) => {
        // when
        const api = languagesApiOf(value, NEEDED, VERSIONS);

        // then
        expect(api).toBe(value);
    });

    test.each([
        ['an older minor version', apiOf(2, 0)],
        ['an older major version', apiOf(1, 7)],
        ['nothing, as before the split', undefined],
        ['a value without a version', { version: 2 }]
    ])('%s asks to update Languages', (_kind, value) => {
        // when
        const api = languagesApiOf(value, NEEDED, VERSIONS);

        // then
        expect(api).toEqual({
            problem: 'EvoAl Workbench 0.9.58 does not work with EvoAl Languages 0.9.57, so its commands do not run.'
                     + ' Update EvoAl Languages, then reload the window.'
        });
    });

    test('a newer major version asks to update the Workbench', () => {
        // when
        const api = languagesApiOf(apiOf(3, 0), NEEDED, VERSIONS);

        // then
        expect(api).toHaveProperty('problem', expect.stringMatching(/Update EvoAl Workbench, then reload the window\.$/));
    });

    test('a missing Languages asks to install it', () => {
        // given
        const versions = { ...VERSIONS, languages: undefined };

        // when
        const api = languagesApiOf(undefined, NEEDED, versions);

        // then
        expect(api).toEqual({
            problem: 'EvoAl Workbench needs the extension EvoAl Languages. Install it, then reload the window.'
        });
    });
});

describe('given the installation of a run', () => {
    test.each([
        ['local', { kind: 'local', home: '/opt/evoal' }],
        ['Docker', { kind: 'docker', image: 'ghcr.io/evoaloss/evoal', tag: 'nightly' }]
    ])('a %s installation is known', (_, installation) => {
        // when
        const problem = installationKindProblemOf(installation);

        // then
        expect(problem).toBeUndefined();
    });

    test('an installation of an unknown kind asks to update the Workbench', () => {
        // given
        const installation = { kind: 'cluster' };

        // when
        const problem = installationKindProblemOf(installation);

        // then
        expect(problem).toBe("EvoAl Languages names an installation of the kind 'cluster', with which this version of"
                             + ' EvoAl Workbench cannot run. Update EvoAl Workbench.');
    });
});
