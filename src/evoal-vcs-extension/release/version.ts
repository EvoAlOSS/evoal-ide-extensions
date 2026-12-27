/**
 * The rules for the versions, the change files and the changelog of the extension.
 */

/** The file names of the change files in a listing of `.changeset`. */
export function changeFiles(fileNames: readonly string[]): readonly string[] {
    return fileNames.filter(name => name.endsWith('.md') && name !== 'README.md').sort();
}

/**
 * Says what is wrong with a change file, or nothing if it is fine. Only `patch` is allowed: the
 *   second number of a version decides between a release and a pre-release, so nobody should change
 *   it with a change file.
 */
export function problemOf(text: string): string | undefined {
    const match = /^---\r?\n(.*?)\r?\n---\r?\n(.*)$/s.exec(text);

    if(match === null) {
        return 'it has to start with the kind of the change between two lines with ---';
    }

    if(!/^(['"]?)evoal-languages\1: *(['"]?)patch\2$/.test(match[1].trim())) {
        return "the only line between the --- has to be 'evoal-languages': patch";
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
    const lines = changelog.split(/\r?\n/);
    const start = lines.indexOf(`## ${version}`);

    if(start === -1) {
        throw new Error(`CHANGELOG.md has no section '## ${version}'.`);
    }

    const length = lines.slice(start + 1).findIndex(line => line.startsWith('## '));

    return lines.slice(start + 1, length === -1 ? undefined : start + 1 + length).join('\n').trim();
}
