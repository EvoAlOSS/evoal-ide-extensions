import { posix } from 'node:path';

import type { RunFolder } from './installation.js';

/**
 * The system folders of the image, which a mounted folder must not hide, nor be below, since it would
 *   hide what the system has there.
 */
const SYSTEM_FOLDERS = ['/bin', '/dev', '/etc', '/lib', '/lib64', '/proc', '/sbin', '/sys', '/usr'];

/**
 * A folder of the image that a mounted folder must not hide, nor any part of it.
 */
export interface ImageFolder {
    /** The folder in the image, absolute. */
    readonly path: string;
    /** What it is, for the messages, e.g. `the installation`. */
    readonly name: string;
}

/**
 * The bind mounts of a container, and the folders that cannot be mounted.
 */
export interface Mounts {
    /** The arguments of `docker run` that mount the folders, each at the same path as on the host. */
    readonly args: readonly string[];
    /** The folders that are mounted, in their order. */
    readonly folders: readonly string[];
    /** Why a folder cannot be mounted, as messages for the user. */
    readonly problems: readonly string[];
}

/**
 * Mounts each folder that exists at the same path as on the host, so that the paths of the host are
 *   valid in the container and no path needs a mapping. A folder that does not exist is left out,
 *   since Docker would create it, and so is a folder below another one that is mounted. A folder that
 *   would hide a folder of the image or a part of it cannot be mounted: its installation, its Java or
 *   a system folder.
 *
 * @param folders The folders on the host, absolute, each with what names it if it is a folder of a run.
 * @param imageFolders The folders of the image that must stay visible, e.g. its `EVOAL_HOME`.
 * @param isFolder Whether a path is a folder on the host.
 */
export async function mountsOf(folders: readonly (string | RunFolder)[],
                               imageFolders: readonly ImageFolder[],
                               isFolder: (path: string) => Promise<boolean>): Promise<Mounts> {
    const sources = new Map<string, string | undefined>();
    for(const folder of folders) {
        const { path, source } = typeof folder === 'string' ? { path: folder, source: undefined } : folder;
        const normalised = posix.resolve(path);
        const known = sources.get(normalised);
        sources.set(normalised, known ?? source);
    }

    const normalised = [...sources.keys()].sort();
    const existing: string[] = [];
    for(const folder of normalised) {
        if(await isFolder(folder)) {
            existing.push(folder);
        }
    }

    const outermost = existing.filter(folder => !existing.some(other => isBelow(folder, other)));
    const allFolders: readonly ImageFolder[] = [
        ...imageFolders,
        ...SYSTEM_FOLDERS.map(path => ({ path, name: 'the system folder' }))
    ];
    const problems: string[] = [];
    const mounted: string[] = [];
    for(const folder of outermost) {
        const hidden = hiddenPartOf(folder, allFolders);
        const source = sources.get(folder);
        if(hidden === undefined) {
            mounted.push(folder);
        } else if(source === undefined) {
            problems.push(`The folder ${folder} cannot be mounted into the container, since it would hide ${hidden}`
                          + ' of the image. Remove it from the workspace or from evoal.search-path.folders.');
        } else {
            problems.push(`The folder ${folder} of ${source} cannot be mounted into the container, since it would`
                          + ` hide ${hidden} of the image. Change ${source}.`);
        }
    }

    const args = mounted.flatMap(folder => ['--mount', mountOf(folder)]);

    return { args, folders: mounted, problems };
}

/**
 * @returns What of the image the folder would hide, e.g. `the system folder /usr`, or `undefined` if it
 *   hides nothing.
 */
function hiddenPartOf(folder: string, imageFolders: readonly ImageFolder[]): string | undefined {
    for(const { path, name } of imageFolders) {
        if(isSameOrBelow(path, folder)) {
            return `${name} ${path}`;
        }

        if(isBelow(folder, path)) {
            return `a part of ${name} ${path}`;
        }
    }

    return undefined;
}

/**
 * @returns The value of `--mount` for a folder at the same path, as a field of CSV, which Docker reads,
 *   so that a comma or a quote in the path is kept.
 */
export function mountOf(folder: string): string {
    const fields = ['type=bind', `source=${folder}`, `target=${folder}`];
    return fields.map(csvFieldOf).join(',');
}

/**
 * @returns The field, quoted if it holds a comma or a quote.
 */
function csvFieldOf(field: string): string {
    if(!/[",]/.test(field)) {
        return field;
    }

    const escaped = field.replaceAll('"', '""');
    return `"${escaped}"`;
}

/**
 * @returns Whether the path is the folder or below it.
 */
function isSameOrBelow(path: string, folder: string): boolean {
    return path === folder || isBelow(path, folder);
}

/**
 * @returns Whether the path is below the folder.
 */
function isBelow(path: string, folder: string): boolean {
    const prefix = folder.endsWith('/') ? folder : `${folder}/`;
    return path !== folder && path.startsWith(prefix);
}
