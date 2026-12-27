import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, test } from 'vitest';

import { EXTENSION_IDS, LANGUAGE_IDS } from '@evoal/languages-api';

/** The parts of `package.json` that the API names. */
interface Manifest {
    readonly publisher: string;
    readonly name: string;
    readonly contributes: { readonly languages: readonly { readonly id: string }[] };
}

/**
 * @returns The `package.json` of EvoAl Languages.
 */
function manifestOf(): Manifest {
    const path = join(resolve(import.meta.dirname, '..'), 'package.json');
    const text = readFileSync(path, 'utf8');

    return JSON.parse(text) as Manifest;
}

describe('given the package.json of EvoAl Languages', () => {
    test('the API names the same languages, which the language client and the runs use', () => {
        // given
        const manifest = manifestOf();

        // when
        const contributed = manifest.contributes.languages.map(language => language.id);

        // then
        expect(contributed).toEqual(LANGUAGE_IDS);
    });

    test('the API names its id, which the Workbench finds it by', () => {
        // given
        const manifest = manifestOf();

        // when
        const id = `${manifest.publisher}.${manifest.name}`;

        // then
        expect(id).toBe(EXTENSION_IDS.languages);
    });
});
