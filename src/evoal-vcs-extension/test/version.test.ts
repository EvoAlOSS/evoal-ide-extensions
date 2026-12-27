import { describe, expect, test } from 'vitest';

import { changeFiles, changesOf, isPreRelease, problemOf, withoutKindHeadings } from '../release/version.ts';

describe('given version numbers', () => {
    test.each([
        ['0.9.54', true],
        ['202704.1.0', true],
        ['202704.0.0', false],
        ['202704.2.13', false],
    ])('%s is a pre-release: %s, since an odd second number is one', (version, expected) => {
        // when
        const preRelease = isPreRelease(version);

        // then
        expect(preRelease).toBe(expected);
    });

    test.each(['0.9', '0.9.54-beta.1'])('%s is an error, since a version has three numbers', version => {
        // when
        const check = () => isPreRelease(version);

        // then
        expect(check).toThrow();
    });
});

describe('given the files of the folder .changeset', () => {
    test('the change files are the Markdown files without the README', () => {
        // when
        const changes = changeFiles(['README.md', 'config.json', 'changelog.mjs', 'b.md', 'a.md']);

        // then
        expect(changes).toEqual(['a.md', 'b.md']);
    });
});

describe('given change files', () => {
    test.each([
        ['line feeds', "---\n'evoal-languages': patch\n---\n\nThe hover text shows the unit.\n"],
        ['carriage returns', '---\r\n"evoal-languages": patch\r\n---\r\n\r\nThe hover text shows the unit.\r\n'],
    ])('a patch with a text is fine, also with %s', (_, text) => {
        // when
        const problem = problemOf(text);

        // then
        expect(problem).toBeUndefined();
    });

    test.each([
        ['minor', "---\n'evoal-languages': minor\n---\n\nText\n"],
        ['major', "---\n'evoal-languages': major\n---\n\nText\n"],
        ['another package', "---\n'evoal-dsl': patch\n---\n\nText\n"],
        ['no package', '---\n---\n\nText\n'],
        ['no text', "---\n'evoal-languages': patch\n---\n\n"],
        ['no kind', 'Text\n'],
    ])('%s is a problem', (_, text) => {
        // when
        const problem = problemOf(text);

        // then
        expect(problem).toBeDefined();
    });
});

describe('given a changelog with two versions', () => {
    const changelog = '# Changelog\n\n## 0.9.54\n\n### Patch Changes\n\n- New\n\n## 0.9.5\n\n- Old\n';

    test('the text of a version ends at the next version', () => {
        // when
        const newer = changesOf(changelog, '0.9.54');
        const older = changesOf(changelog, '0.9.5');

        // then
        expect(newer).toBe('### Patch Changes\n\n- New');
        expect(older).toBe('- Old');
    });

    test('a version without a text is an error', () => {
        // when
        const lookup = () => changesOf(changelog, '0.9.55');

        // then
        expect(lookup).toThrow();
    });
});

describe('given a changelog that Changesets wrote', () => {
    test('the heading of the kind of changes under a version is removed', () => {
        // when
        const cleaned = withoutKindHeadings('# Changelog\n\n## 0.9.56\n\n### Patch Changes\n\n- New\n');

        // then
        expect(cleaned).toBe('# Changelog\n\n## 0.9.56\n\n- New\n');
    });

    test('the headings under all versions are removed', () => {
        // when
        const cleaned = withoutKindHeadings(
            '## 0.9.56\n\n### Patch Changes\n\n- New\n\n## 0.9.55\n\n### Patch Changes\n\n- Old\n');

        // then
        expect(cleaned).toBe('## 0.9.56\n\n- New\n\n## 0.9.55\n\n- Old\n');
    });

    test('a changelog without headings of kinds stays as it is', () => {
        // given
        const changelog = '# Changelog\n\n## 0.9 (Preview)\n\nThe first version.\n\n- Completion\n';

        // when
        const cleaned = withoutKindHeadings(changelog);

        // then
        expect(cleaned).toBe(changelog);
    });

    test('the same line in the text of a change stays', () => {
        // given
        const changelog = '## 0.9.56\n\n- The changelog had the heading\n\n'
            + '  ### Patch Changes\n\n  under each version.\n';

        // when
        const cleaned = withoutKindHeadings(changelog);

        // then
        expect(cleaned).toBe(changelog);
    });
});
