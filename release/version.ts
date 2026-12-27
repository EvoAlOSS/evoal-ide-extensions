/**
 * The rules for the versions, the change files and the changelogs of the extensions.
 */
import { EXTENSIONS, type Extension } from './extensions.ts';

/** How the line of a changelog starts that says that an extension has no changes in a version. */
const NO_CHANGES = 'No changes, released together with ';

/** The text that Changesets writes into the section of an extension that has no change file. */
const CHANGESETS_NO_CHANGES = 'No changes in this release.';

/** The changelog of an extension, if it has one. */
export interface ChangelogOfExtension {
    readonly extension: Extension;
    readonly changelog: string | undefined;
}

/** The file names of the change files in a listing of `.changeset`. */
export function changeFiles(fileNames: readonly string[]): readonly string[] {
    return fileNames.filter(name => name.endsWith('.md') && name !== 'README.md').sort();
}

/**
 * Says what is wrong with a change file, or nothing if it is fine. It names each extension that the
 *   change concerns on a line of its own. Only `patch` is allowed: the second number of a version
 *   decides between a release and a pre-release, so nobody should change it with a change file.
 */
export function problemOf(text: string): string | undefined {
    const match = /^---\r?\n(.*?)\r?\n---\r?\n(.*)$/s.exec(text);

    if(match === null) {
        return 'it has to start with the kind of the change between two lines with ---';
    }

    const lines = match[1].split(/\r?\n/);
    const names = lines.map(line => /^(['"]?)([\w-]+)\1: *(['"]?)patch\3$/.exec(line.trim())?.[2]);
    const known = EXTENSIONS.map(extension => extension.name);
    const isKnown = names.every(name => name !== undefined && known.includes(name));

    if(!isKnown) {
        const allowed = known.map(name => `'${name}': patch`).join(' or ');
        return `each line between the --- has to be ${allowed}`;
    }

    if(new Set(names).size < names.length) {
        return 'it names an extension twice';
    }

    return match[2].trim() === '' ? 'it has no text for the changelog' : undefined;
}

/** Whether a version is a pre-release, which has an odd second number as VS Code recommends. */
export function isPreRelease(version: string): boolean {
    const match = /^\d+\.(\d+)\.\d+$/.exec(version);

    if(match === null) {
        throw new Error(`'${version}' is not a version with three numbers.`);
    }

    return Number(match[1]) % 2 === 1;
}

/**
 * Removes the headings of the kinds of changes, e.g. `### Patch Changes`, that Changesets writes directly under the
 *   heading of each version. Change files are always patches, so the heading says nothing to the readers. A line with
 *   the same text elsewhere, e.g. in the text of a change, stays.
 */
export function withoutKindHeadings(changelog: string): string {
    return changelog.replace(/^(## [^\r\n]+\r?\n\r?\n)### (?:Major|Minor|Patch) Changes\r?\n\r?\n/gm, '$1');
}

/** The text of a version in the changelog, without its heading. */
export function changesOf(changelog: string, version: string): string {
    const changes = sectionOf(changelog, version);

    if(changes === undefined) {
        throw new Error(`CHANGELOG.md has no section '## ${version}'.`);
    }

    return changes;
}

/** The text of a version in the changelog, without its heading, or `undefined` if it has no section. */
export function sectionOf(changelog: string, version: string): string | undefined {
    const lines = changelog.split(/\r?\n/);
    const start = lines.indexOf(`## ${version}`);

    if(start === -1) {
        return undefined;
    }

    const length = lines.slice(start + 1).findIndex(line => line.startsWith('## '));
    const section = lines.slice(start + 1, length === -1 ? undefined : start + 1 + length);

    return section.join('\n').trim();
}

/**
 * Writes into the sections of a version that the extensions without change files got, since they share the
 *   version, that they have no changes and with which extensions they were released. Changesets leaves these
 *   sections empty or writes a line that does not say why the version exists.
 *
 * @param changelogs The changelogs of the extensions, each with a section of the version.
 * @returns The changelogs in the same order.
 */
export function withNoChangesLines(changelogs: readonly string[], version: string): readonly string[] {
    const sections = changelogs.map(changelog => changesOf(changelog, version));
    const unchanged = sections.map(section => section === '' || section === CHANGESETS_NO_CHANGES);
    const changed = EXTENSIONS.filter((_extension, position) => !unchanged[position])
                              .map(extension => `${extension.displayName} ${version}`);
    const line = `${NO_CHANGES}${changed.join(' and ')}.`;

    return changelogs.map((changelog, position) => unchanged[position]
        ? withSectionText(changelog, version, line)
        : changelog);
}

/**
 * The text of a release: a section with the changes of each extension that has some in the version.
 *
 * @throws Error If no extension has changes in the version.
 */
export function releaseNotesOf(changelogs: readonly ChangelogOfExtension[], version: string): string {
    const notes = changelogs.flatMap(({ extension, changelog }) => {
        const changes = changelog === undefined ? undefined : sectionOf(changelog, version);
        const hasChanges = changes !== undefined && changes !== '' && !changes.startsWith(NO_CHANGES);

        return hasChanges ? [`## ${extension.displayName}\n\n${changes}`] : [];
    });

    if(notes.length === 0) {
        throw new Error(`No CHANGELOG.md has changes in a section '## ${version}'.`);
    }

    return notes.join('\n\n');
}

/**
 * @returns The extensions whose changelog has a section of the version, so that the version publishes them.
 */
export function extensionsOfVersion(changelogs: readonly ChangelogOfExtension[],
                                    version: string): readonly Extension[] {
    return changelogs.filter(({ changelog }) => changelog !== undefined && sectionOf(changelog, version) !== undefined)
                     .map(({ extension }) => extension);
}

/** The changelog with the text as the only content of the section of the version. */
function withSectionText(changelog: string, version: string, text: string): string {
    const lines = changelog.split(/\r?\n/);
    const start = lines.indexOf(`## ${version}`);
    const length = lines.slice(start + 1).findIndex(line => line.startsWith('## '));
    const before = lines.slice(0, start + 1);
    const after = length === -1 ? [] : lines.slice(start + 1 + length);

    return [...before, '', text, '', ...after].join('\n');
}
