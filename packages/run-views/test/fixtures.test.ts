import { readdirSync } from 'node:fs';

import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, test } from 'vitest';

import { SCHEMAS } from '@evoal/models/memory-model';

import { FIXTURES, fixtureFiles } from './memory-folder.ts';

/**
 * @returns The schema of a file of the memory model by its name.
 */
function schemaIdOf(path: string): string {
    const name = path.split('/').at(-1) ?? '';
    if(name === 'execution-information.json') {
        return SCHEMAS.executionInformation.$id;
    }

    return name === 'execution-finished.json' ? SCHEMAS.executionFinished.$id : SCHEMAS.iteration.$id;
}

describe('given the fixtures of the tests', () => {
    // the format of @evoal/models, so that a change of the format fails the tests that use the fixtures
    const ajv = new Ajv2020({ allErrors: true, strict: false });
    ajv.addSchema(Object.values(SCHEMAS));

    test.each(readdirSync(FIXTURES))('every file of %s fits the schemas of @evoal/models', name => {
        // given
        const files = fixtureFiles(name);

        // when
        const problems: string[] = [];
        for(const [path, text] of files) {
            const validate = ajv.getSchema(schemaIdOf(path));
            if(validate?.(JSON.parse(text)) !== true) {
                problems.push(`${path}: ${ajv.errorsText(validate?.errors)}`);
            }
        }

        // then
        expect(problems).toEqual([]);
    });
});
