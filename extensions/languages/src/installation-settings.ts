import { homedir } from 'node:os';
import { join } from 'node:path';

import { URI } from 'langium';

import { searchPathOf, searchPathSettingsOf } from '@evoal/language-node';

/** The settings that choose the installation, in the order of {@link installationSettingsOf}. */
export const INSTALLATION_SETTINGS = [
    'evoal.installation',
    'evoal.docker.image',
    'evoal.docker.tag',
    'evoal.docker.command'
] as const;

/** The image of EvoAl, `evoal.docker.image` without a setting. */
export const DEFAULT_IMAGE = 'ghcr.io/evoaloss/evoal';

/** The tag of the newest release, `evoal.docker.tag` without a setting. */
export const DEFAULT_TAG = 'latest';

/** The Docker command, `evoal.docker.command` without a setting. */
export const DEFAULT_COMMAND = 'docker';

/** The settings of the search path that hold folders, as the language server asks for them. */
const FOLDERS_SETTING = 'evoal.search-path.folders';

/** The setting of the installation in a folder, as the language server asks for it. */
const HOME_SETTING = 'evoal.home';

/** The start of a path in the user's home folder, `~` followed by a separator. */
const HOME_FOLDER_PREFIX = /^~[/\\]/;

/**
 * The installation that the settings choose.
 */
export type InstallationSettings = FolderSettings | DockerImageSettings;

/** The installation in the folder of `evoal.home`. */
export interface FolderSettings {
    readonly kind: 'folder';
}

/** The Docker image, its tag and the Docker command. */
export interface DockerImageSettings {
    readonly kind: 'docker';
    readonly image: string;
    readonly tag: string;
    readonly command: string;
}

/**
 * @param values The values of the {@link INSTALLATION_SETTINGS}, in their order, as the editor gives
 *   them. A value of the wrong type or an empty text counts as not set.
 * @returns The installation that they choose, the folder of `evoal.home` unless `evoal.installation`
 *   is `docker`.
 */
export function installationSettingsOf(values: readonly unknown[]): InstallationSettings {
    const [kind, image, tag, command] = values;
    if(kind !== 'docker') {
        return { kind: 'folder' };
    }

    return {
        kind: 'docker',
        image: textOf(image) ?? DEFAULT_IMAGE,
        tag: textOf(tag) ?? DEFAULT_TAG,
        command: textOf(command) ?? DEFAULT_COMMAND
    };
}

/**
 * @param workspaceFolders The workspace folders on the disk, each with the values of the settings
 *   `SETTINGS` of `@evoal/language-node` for it, in their order.
 * @returns The folders that the language server reads: the workspace folders and the folders of their
 *   search paths, a leading `~` expanded and relative folders resolved against their workspace folder,
 *   in their order and each once.
 */
export function serverFoldersOf(workspaceFolders: readonly { folder: string, values: readonly unknown[] }[]): string[] {
    const folders = workspaceFolders.flatMap(({ folder, values }) => {
        const settings = searchPathSettingsOf(values);
        const fileInFolder = join(folder, 'file');
        const file = URI.file(fileInFolder);
        const searchPath = searchPathOf({ ...settings, workspaceFolders: [folder] }, file);

        return [folder, ...searchPath];
    });

    return [...new Set(folders)];
}

/**
 * Changes the settings that the language server of an image asks for, so that they are right in its
 *   container: `evoal.home` becomes the installation of the image, and a leading `~` of the folders of
 *   the search path becomes the home folder of the host, since the server would read it as its own.
 *
 * @param sections The sections that the server asked for, e.g. `evoal.home`, one for each value.
 * @param values The values of the editor.
 * @param home The installation in the image, its `EVOAL_HOME`.
 * @param hostHome The home folder of the user on the host.
 * @returns The values for the server.
 */
export function valuesForImage(sections: readonly (string | undefined)[],
                               values: readonly unknown[],
                               home: string,
                               hostHome: string = homedir()): unknown[] {
    return values.map((value, i) => {
        const section = sections[i];
        if(section === HOME_SETTING) {
            return home;
        }

        if(section === FOLDERS_SETTING) {
            return foldersOnHost(value, hostHome);
        }

        if(section === 'evoal' && typeof value === 'object' && value !== null) {
            return evoalSectionForImage(value as Record<string, unknown>, home, hostHome);
        }

        return value;
    });
}

/**
 * @returns The section `evoal` as a whole with `home` and the folders of the search path changed.
 */
function evoalSectionForImage(section: Readonly<Record<string, unknown>>,
                              home: string,
                              hostHome: string): Record<string, unknown> {
    const searchPath = section['search-path'];
    if(typeof searchPath !== 'object' || searchPath === null) {
        return { ...section, home };
    }

    const searchPathSection = searchPath as Record<string, unknown>;
    const folders = foldersOnHost(searchPathSection.folders, hostHome);

    return { ...section, home, 'search-path': { ...searchPathSection, folders } };
}

/**
 * @returns The folders with a leading `~` replaced by the home folder of the host, other values as they are.
 */
function foldersOnHost(value: unknown, hostHome: string): unknown {
    if(!Array.isArray(value)) {
        return value;
    }

    return value.map(folder => {
        if(typeof folder !== 'string') {
            return folder;
        }

        const trimmed = folder.trim();
        const isInHomeFolder = trimmed === '~' || HOME_FOLDER_PREFIX.test(trimmed);
        if(!isInHomeFolder) {
            return folder;
        }

        const pathInHomeFolder = trimmed.substring(1);
        return join(hostHome, pathInHomeFolder);
    });
}

/**
 * @returns The text without white space around it, `undefined` if it is no text or empty.
 */
function textOf(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}
