import { dirname } from 'node:path';

import { URI } from 'langium';

import { searchPathOf, searchPathSettingsOf } from '@evoal/language-node';
import type { RunInstallation, RunSettings, RunSettingsProblem } from '@evoal/languages-api';

import type { InstallationSettings } from './installation-settings.js';

/** The message if `evoal.home` is not set and the settings give no other reason. */
const HOME_NOT_SET = 'evoal.home is not set. Set it to the folder of the EvoAl installation.';

/**
 * Resolves the run settings of a file as the editor resolves its search path, so that a run and the
 *   editor find the same imported files. It does not use VS Code, so that its tests run without it.
 *
 * @param values The values of the settings `SETTINGS` of `@evoal/language-node` for the file, in their
 *   order.
 * @param workspaceFolders The paths of the workspace folders on the disk.
 * @param filePath The file that runs.
 * @param installationSettings The installation that the settings choose, the folder of `evoal.home`
 *   if not given.
 * @returns The run settings, or the first problem of the settings if the installation in a folder has
 *   no usable `evoal.home`.
 */
export function runSettingsOf(values: readonly unknown[],
                              workspaceFolders: readonly string[],
                              filePath: string,
                              installationSettings: InstallationSettings = { kind: 'folder' }):
    RunSettings | RunSettingsProblem {
    const installation = runInstallationOf(values, installationSettings);
    if('problem' in installation) {
        return installation;
    }

    const settings = searchPathSettingsOf(values);
    const file = URI.file(filePath);
    const folders = [...workspaceFolders];
    const searchPath = searchPathOf({ ...settings, workspaceFolders: folders }, file);
    const startFolder = startFolderOf(settings.mainFileDirectory, folders, filePath);

    return { installation, searchPath, startFolder };
}

/**
 * @returns The installation that runs: the image, or the folder of `evoal.home`, or why the folder is
 *   not usable.
 */
function runInstallationOf(values: readonly unknown[],
                           installationSettings: InstallationSettings): RunInstallation | RunSettingsProblem {
    if(installationSettings.kind === 'docker') {
        const { image, tag } = installationSettings;
        return { kind: 'docker', image, tag };
    }

    const home = homeOf(values);
    return 'problem' in home ? home : { kind: 'local', home: home.home };
}

/**
 * @param values The values of the settings `SETTINGS` of `@evoal/language-node`, in their order.
 * @returns The folder of the installation in `evoal.home` with a leading `~` resolved, or the first
 *   problem of the settings if it names none.
 */
export function homeOf(values: readonly unknown[]): { readonly home: string } | RunSettingsProblem {
    const problems: string[] = [];
    const { home } = searchPathSettingsOf(values, problem => problems.push(problem));

    return home === undefined ? { problem: problems[0] ?? HOME_NOT_SET } : { home };
}

/**
 * EvoAl always searches imported files first in the folder where it starts. This is the first
 *   folder of the search path of the editor, with two exceptions without
 *   `evoal.search-path.main-file-directory`, in which the editor does not search it: the
 *   workspace folder with `evoal.search-path.ignore-root`, and the folder of a file that no
 *   workspace folder contains.
 *
 * @returns The workspace folder of the file, or the folder of the file if
 *   `evoal.search-path.main-file-directory` is on or if no workspace folder contains the file.
 */
function startFolderOf(mainFileDirectory: boolean | undefined,
                       workspaceFolders: string[],
                       filePath: string): string {
    const fileFolder = dirname(filePath);
    if(mainFileDirectory) {
        return fileFolder;
    }

    // without other settings, the search path is only the workspace folder of the file
    const file = URI.file(filePath);
    const [workspaceFolder] = searchPathOf({ workspaceFolders }, file);

    return workspaceFolder ?? fileFolder;
}
