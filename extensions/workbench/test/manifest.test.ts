import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, test } from 'vitest';

import { EXTENSION_IDS, LANGUAGE_IDS } from '@evoal/languages-api';

import { OPEN_RUN, VIEW_TYPE } from '../src/views/view-ids.ts';

/** The parts of `package.json` that the API and the views name. */
interface Manifest {
    readonly publisher: string;
    readonly name: string;
    readonly extensionDependencies: readonly string[];
    readonly activationEvents: readonly string[];
    readonly contributes: {
        readonly commands: readonly { readonly command: string, readonly category: string, readonly title: string }[];
        readonly menus: Readonly<Record<string, readonly { readonly command: string, readonly when?: string }[]>>;
        readonly configuration: {
            readonly properties: Readonly<Record<string, { readonly type: string, readonly default: unknown }>>
        };
    };
}

/** The prefix of the activation events of a language. */
const ON_LANGUAGE = 'onLanguage:';

/**
 * @returns The `package.json` of EvoAl Workbench.
 */
function manifestOf(): Manifest {
    const path = join(resolve(import.meta.dirname, '..'), 'package.json');
    const text = readFileSync(path, 'utf8');

    return JSON.parse(text) as Manifest;
}

describe('given the package.json of EvoAl Workbench', () => {
    test('the API names its id, which Languages looks for before it shows the hint', () => {
        // given
        const manifest = manifestOf();

        // when
        const id = `${manifest.publisher}.${manifest.name}`;

        // then
        expect(id).toBe(EXTENSION_IDS.workbench);
    });

    test('it depends on EvoAl Languages by the id that it gets the API with', () => {
        // given
        const manifest = manifestOf();

        // when
        const dependencies = manifest.extensionDependencies;

        // then
        expect(dependencies).toEqual([EXTENSION_IDS.languages]);
    });

    test('it starts with files of languages that EvoAl Languages contributes', () => {
        // given
        const manifest = manifestOf();

        // when
        const languages = manifest.activationEvents.filter(event => event.startsWith(ON_LANGUAGE))
                                                   .map(event => event.slice(ON_LANGUAGE.length));

        // then
        expect(languages).not.toHaveLength(0);
        expect(LANGUAGE_IDS).toEqual(expect.arrayContaining(languages));
    });

    test('"EvoAl: Open Run" is in the palette and in the explorer on memory-model folders', () => {
        // given
        const manifest = manifestOf();

        // when
        const command = manifest.contributes.commands.find(candidate => candidate.command === OPEN_RUN);
        const explorer = manifest.contributes.menus['explorer/context'].find(entry => entry.command === OPEN_RUN);

        // then
        expect(command).toEqual({ command: OPEN_RUN, category: 'EvoAl', title: 'Open Run' });
        expect(manifest.contributes.menus.commandPalette).toContainEqual({ command: OPEN_RUN });
        expect(explorer?.when).toBe('explorerResourceIsFolder && resourceFilename == memory-model');
    });

    test('a run opens its view by default, and a restored view starts the extension', () => {
        // given
        const manifest = manifestOf();

        // when
        const setting = manifest.contributes.configuration.properties['evoal.views.openOnRun'];

        // then
        expect(setting).toMatchObject({ type: 'boolean', default: true });
        expect(manifest.activationEvents).toContain(`onWebviewPanel:${VIEW_TYPE}`);
    });
});
