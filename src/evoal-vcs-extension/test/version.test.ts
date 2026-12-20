import { describe, expect, test } from 'vitest';
import { changeFiles, changesOf, isPreRelease, problemOf } from '../release/version.ts';

describe('versions', () => {
    test('an odd second number is a pre-release', () => {
        expect(isPreRelease('0.9.54')).toBe(true);
        expect(isPreRelease('202704.1.0')).toBe(true);
        expect(isPreRelease('202704.0.0')).toBe(false);
        expect(isPreRelease('202704.2.13')).toBe(false);
    });

    test('a version has three numbers', () => {
        expect(() => isPreRelease('0.9')).toThrow();
        expect(() => isPreRelease('0.9.54-beta.1')).toThrow();
    });
});

describe('change files', () => {
    test('the README is none', () => {
        expect(changeFiles(['README.md', 'config.json', 'changelog.mjs', 'b.md', 'a.md'])).toEqual(['a.md', 'b.md']);
    });

    test('a patch with a text is fine', () => {
        expect(problemOf("---\n'evoal-languages': patch\n---\n\nThe hover text shows the unit.\n")).toBeUndefined();
        expect(problemOf('---\r\n"evoal-languages": patch\r\n---\r\n\r\nThe hover text shows the unit.\r\n')).toBeUndefined();
    });

    test.each([
        ['minor', "---\n'evoal-languages': minor\n---\n\nText\n"],
        ['major', "---\n'evoal-languages': major\n---\n\nText\n"],
        ['another package', "---\n'evoal-dsl': patch\n---\n\nText\n"],
        ['no package', '---\n---\n\nText\n'],
        ['no text', "---\n'evoal-languages': patch\n---\n\n"],
        ['no kind', 'Text\n'],
    ])('%s is a problem', (_, text) => {
        expect(problemOf(text)).toBeDefined();
    });
});

describe('changelog', () => {
    const changelog = '# Changelog\n\n## 0.9.54\n\n### Patch Changes\n\n- New\n\n## 0.9.5\n\n- Old\n';

    test('the text of a version ends at the next version', () => {
        expect(changesOf(changelog, '0.9.54')).toBe('### Patch Changes\n\n- New');
        expect(changesOf(changelog, '0.9.5')).toBe('- Old');
    });

    test('a version without a text is an error', () => {
        expect(() => changesOf(changelog, '0.9.55')).toThrow();
    });
});
