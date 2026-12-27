import { describe, expect, test } from 'vitest';

import { EXTENSIONS } from '../extensions.ts';
import {
    changeFiles,
    changesOf,
    extensionsOfVersion,
    isPreRelease,
    problemOf,
    releaseNotesOf,
    withNoChangesLines,
    withoutKindHeadings
} from '../version.ts';

/** The two extensions. */
const [LANGUAGES, WORKBENCH] = EXTENSIONS;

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
        ['the Workbench', "---\n'evoal-workbench': patch\n---\n\nRun shows the time.\n"],
        ['both extensions', "---\n'evoal-languages': patch\n'evoal-workbench': patch\n---\n\nBoth.\n"],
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
        ['an extension twice', "---\n'evoal-workbench': patch\nevoal-workbench: patch\n---\n\nText\n"],
        ['a minor change of one of two', "---\n'evoal-languages': patch\n'evoal-workbench': minor\n---\n\nText\n"],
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

describe('given the changelogs of a version that changed only EvoAl Languages', () => {
    const languages = '# Changelog\n\n## 0.9.57\n\n- The hover text shows the unit.\n\n## 0.9.56\n\n- Old\n';
    const workbench = '# Changelog\n\n## 0.9.57\n';

    test('the Workbench says that it has no changes and with which extension it was released', () => {
        // when
        const [completedLanguages, completedWorkbench] = withNoChangesLines([languages, workbench], '0.9.57');

        // then
        expect(completedLanguages).toBe(languages);
        expect(completedWorkbench).toBe('# Changelog\n\n## 0.9.57\n\n'
            + 'No changes, released together with EvoAl Languages 0.9.57.\n');
    });

    test('the line goes before the section of the next older version', () => {
        // given
        const older = '# Changelog\n\n## 0.9.58\n\n## 0.9.57\n\n- Run shows the time.\n';
        const newer = '# Changelog\n\n## 0.9.58\n\n- Hover\n';

        // when
        const [completed] = withNoChangesLines([older, newer], '0.9.58');

        // then
        expect(completed).toBe('# Changelog\n\n## 0.9.58\n\nNo changes, released together with EvoAl Workbench'
            + ' 0.9.58.\n\n## 0.9.57\n\n- Run shows the time.\n');
    });

    test('the line replaces the line of Changesets', () => {
        // given
        const ofChangesets = '# Changelog\n\n## 0.9.57\n\nNo changes in this release.\n';

        // when
        const [, completed] = withNoChangesLines([languages, ofChangesets], '0.9.57');

        // then
        expect(completed).toBe('# Changelog\n\n## 0.9.57\n\n'
            + 'No changes, released together with EvoAl Languages 0.9.57.\n');
    });

    test('the release notes have only the section of Languages', () => {
        // given
        const [, completedWorkbench] = withNoChangesLines([languages, workbench], '0.9.57');
        const changelogs = [
            { extension: LANGUAGES, changelog: languages },
            { extension: WORKBENCH, changelog: completedWorkbench }
        ];

        // when
        const notes = releaseNotesOf(changelogs, '0.9.57');
        const published = extensionsOfVersion(changelogs, '0.9.57');

        // then
        expect(notes).toBe('## EvoAl Languages\n\n- The hover text shows the unit.');
        expect(published).toEqual([LANGUAGES, WORKBENCH]);
    });
});

describe('given the changelogs of a version that changed both extensions', () => {
    test('the release notes have a section for each', () => {
        // given
        const changelogs = [
            { extension: LANGUAGES, changelog: '## 0.9.57\n\n- Hover\n' },
            { extension: WORKBENCH, changelog: '## 0.9.57\n\n- Run\n' }
        ];

        // when
        const notes = releaseNotesOf(changelogs, '0.9.57');

        // then
        expect(notes).toBe('## EvoAl Languages\n\n- Hover\n\n## EvoAl Workbench\n\n- Run');
    });
});

describe('given a version from before the Workbench', () => {
    const changelogs = [
        { extension: LANGUAGES, changelog: '## 0.9.56\n\n- Old\n' },
        { extension: WORKBENCH, changelog: undefined }
    ];

    test('the release notes and the published extensions are only those of Languages', () => {
        // when
        const notes = releaseNotesOf(changelogs, '0.9.56');
        const published = extensionsOfVersion(changelogs, '0.9.56');

        // then
        expect(notes).toBe('## EvoAl Languages\n\n- Old');
        expect(published).toEqual([LANGUAGES]);
    });

    test('a version that no changelog has is an error', () => {
        // when
        const notes = () => releaseNotesOf(changelogs, '0.9.55');

        // then
        expect(notes).toThrow("No CHANGELOG.md has changes in a section '## 0.9.55'.");
    });
});
