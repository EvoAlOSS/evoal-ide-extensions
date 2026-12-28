import { DockerInstallation, LocalInstallation, type EvoalInstallation } from '@evoal/installation';
import type { RunInstallation, RunSettingsProblem } from '@evoal/languages-api';

import type { InstallationSettings } from './installation-settings.js';

/** How long a check for a newer image counts, in milliseconds: a day. */
const UPDATE_CHECK_INTERVAL = 24 * 60 * 60 * 1000;

/**
 * Where a setting is written: in the settings of the workspace folder, of the workspace or of the user.
 */
export type SettingTarget = 'workspaceFolder' | 'workspace' | 'user';

/**
 * @param settings The installation that the settings of the window choose.
 * @param folders The folders that the container of an image mounts.
 * @param home The installation of `evoal.home`, or why it names none.
 * @returns The key of the installation of the window, which differs for each installation: for a
 *   folder its home, for an image the image, its tag, the Docker command and the mounted folders.
 */
export function installationKeyOf(settings: InstallationSettings,
                                  folders: readonly string[],
                                  home: { readonly home: string } | RunSettingsProblem): string {
    if(settings.kind === 'folder') {
        return JSON.stringify({ kind: 'folder', home });
    }

    const { image, tag, command } = settings;
    return JSON.stringify({ kind: 'docker', image, tag, command, folders });
}

/**
 * @returns Whether the installation of the editor is the one of the run.
 */
export function isSameInstallation(installation: EvoalInstallation, run: RunInstallation): boolean {
    if(run.kind === 'local') {
        return installation instanceof LocalInstallation && installation.home === run.home;
    }

    return installation instanceof DockerInstallation
           && installation.settings.image === run.image
           && installation.settings.tag === run.tag;
}

/**
 * @param inspected Where the setting is set, as VS Code inspects it.
 * @returns Where a setting is written: where it is set, the user settings if it is set nowhere.
 */
export function settingTargetOf(inspected: { workspaceFolderValue?: unknown, workspaceValue?: unknown } | undefined):
    SettingTarget {
    if(inspected?.workspaceFolderValue !== undefined) {
        return 'workspaceFolder';
    }

    return inspected?.workspaceValue !== undefined ? 'workspace' : 'user';
}

/**
 * @param lastCheck When the registry was last asked for a newer image, in milliseconds since 1970.
 * @param now The time now, in milliseconds since 1970.
 * @returns Whether the registry is asked again, a day after it was last asked.
 */
export function isUpdateCheckDue(lastCheck: number, now: number): boolean {
    return now - lastCheck >= UPDATE_CHECK_INTERVAL;
}

/**
 * @returns Whether a process of this host runs. A process of another user, which this one may not
 *   signal, runs.
 */
export function isRunning(pid: number): boolean {
    try {
        process.kill(pid, 0);
        return true;
    } catch(error) {
        return error instanceof Error && 'code' in error && error.code === 'EPERM';
    }
}
