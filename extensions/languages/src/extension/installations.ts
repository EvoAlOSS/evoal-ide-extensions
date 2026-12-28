import * as vscode from 'vscode';

import {
    DockerInstallation,
    isReleaseTag,
    LocalInstallation,
    offeredTagsOf,
    systemHost,
    tagsOf,
    type EvoalInstallation,
    type PullProgress
} from '@evoal/installation';
import { readJarEntry, SETTINGS } from '@evoal/language-node';
import type { RunInstallation, RunSettingsProblem } from '@evoal/languages-api';

import {
    INSTALLATION_SETTINGS,
    installationSettingsOf,
    serverFoldersOf,
    type InstallationSettings
} from '../installation-settings.js';
import { homeOf } from '../run-settings.js';
import {
    installationKeyOf,
    isRunning,
    isSameInstallation,
    isUpdateCheckDue,
    settingTargetOf,
    type SettingTarget
} from '../window-installation.js';

/** The key in the global state of the last check for a newer image, followed by the image and its tag. */
const UPDATE_CHECK_KEY = 'dockerUpdateCheck:';

/** The button of the message about a newer image that updates it. */
const UPDATE_NOW = 'Update Now';

/** The button of the message about the kind of installation that chooses the image. */
const USE_IMAGE = 'Use the Image';

/** What the tags that move to newer images are, for the choice of a tag. */
const TAG_DESCRIPTIONS: Readonly<Record<string, string>> = {
    latest: 'the newest release',
    nightly: 'the nightly build of the next release'
};

/**
 * The installations of the window: one for each value of the settings that choose it, which is
 *   released when the settings choose another one. A Docker installation also depends on the folders
 *   that its container mounts, the workspace folders and those of their search paths.
 */
export class Installations implements vscode.Disposable {
    private current?: { readonly key: string, readonly value: EvoalInstallation | RunSettingsProblem };
    private readonly retired: EvoalInstallation[] = [];

    /**
     * @param log The log channel of the language client, which also gets the problems of updates.
     */
    constructor(private readonly log: vscode.LogOutputChannel) {
    }

    /**
     * @returns The installation that the settings of the window choose now, or why they choose none.
     *   The one chosen before is kept if the settings are the same, otherwise it is released by the
     *   next {@link disposeRetired}.
     */
    installationOfSettings(): EvoalInstallation | RunSettingsProblem {
        const settings = windowInstallationSettings();
        const folders = settings.kind === 'docker' ? serverFolders() : [];
        const key = installationKeyOf(settings, folders, windowHome());
        if(this.current?.key === key) {
            return this.current.value;
        }

        this.retire();
        const value = this.newInstallation(settings, folders);
        this.current = { key, value };

        return value;
    }

    /** The installation that the editor uses now, `undefined` if the settings choose none or none was chosen yet. */
    get currentInstallation(): EvoalInstallation | undefined {
        const value = this.current?.value;
        return value === undefined || 'problem' in value ? undefined : value;
    }

    /**
     * Forgets the installation that the editor uses, so that the next {@link installationOfSettings}
     *   checks it again, e.g. after Docker was started. The language client calls it only while no
     *   other start of the server runs, since that start may be about to use the installation.
     */
    forget(): void {
        this.retire();
    }

    /**
     * Releases the installations that the settings no longer choose. It never fails.
     */
    async disposeRetired(): Promise<void> {
        const installations = this.retired.splice(0);
        await Promise.all(installations.map(installation => installation.dispose()));
    }

    /**
     * Runs an action with the installation of a run: the one of the editor if it is the same, otherwise
     *   one only for the action, which is released afterwards.
     */
    async withRunInstallation<T>(installation: RunInstallation, action: (value: EvoalInstallation) => Promise<T>):
        Promise<T> {
        const current = this.currentInstallation;
        if(current !== undefined && isSameInstallation(current, installation)) {
            return action(current);
        }

        const settings = windowInstallationSettings();
        const command = settings.kind === 'docker' ? settings.command : 'docker';
        const temporary = installation.kind === 'local'
                          ? newLocalInstallation(installation.home)
                          : new DockerInstallation({ image: installation.image, tag: installation.tag, command }, [],
                                                   systemHost(), pullProgress());
        try {
            return await action(temporary);
        } finally {
            await temporary.dispose();
        }
    }

    /**
     * Removes the containers that windows of this user left behind, if the settings choose the image.
     */
    async removeLeftovers(): Promise<void> {
        const settings = windowInstallationSettings();
        if(settings.kind === 'docker') {
            await DockerInstallation.removeLeftovers(settings.command, systemHost(), isRunning);
        }
    }

    /**
     * When the window opens, for a tag that moves, asks the registry whether it has a newer image, at
     *   most once a day, and offers the update. Problems go into the log.
     *
     * @param restart Forgets the installation and starts the language server again with the updated image.
     */
    async checkForNewerImage(state: vscode.Memento, restart: () => Promise<void>): Promise<void> {
        const settings = windowInstallationSettings();
        if(settings.kind !== 'docker' || isReleaseTag(settings.tag)) {
            return;
        }

        const key = `${UPDATE_CHECK_KEY}${settings.image}:${settings.tag}`;
        const lastCheck = state.get<number>(key) ?? 0;
        const now = Date.now();
        if(!isUpdateCheckDue(lastCheck, now)) {
            return;
        }

        await state.update(key, now);
        const installation = new DockerInstallation(settings, [], systemHost());
        try {
            if(!await installation.hasNewerImage()) {
                return;
            }
        } catch(error) {
            this.log.warn(`The registry cannot say whether ${installation.description} has a newer image.`, error);
            return;
        }

        const message = `A newer image of ${settings.image}:${settings.tag} exists. Update now?`;
        const choice = await vscode.window.showInformationMessage(message, UPDATE_NOW);
        if(choice === UPDATE_NOW) {
            await this.updateImage(restart);
        }
    }

    /**
     * Pulls the image of the settings, starts the language server again and then removes the image
     *   that the pulled one replaced, once its container is gone. The image stays while a run uses it.
     *
     * @param restart Forgets the installation and starts the language server again with the updated image.
     */
    async updateImage(restart: () => Promise<void>): Promise<void> {
        const settings = windowInstallationSettings();
        if(settings.kind !== 'docker') {
            void vscode.window.showInformationMessage('evoal.installation is not docker, so there is no image to'
                                                      + ' update.');
            return;
        }

        const installation = new DockerInstallation(settings, [], systemHost(), pullProgress());
        const result = await installation.update();
        if('problem' in result) {
            void vscode.window.showErrorMessage(result.problem);
            return;
        }

        await restart();
        if(result.replacedId === undefined) {
            return;
        }

        const isRemoved = await installation.removeImage(result.replacedId);
        if(!isRemoved) {
            this.log.info(`The image ${result.replacedId}, which the update replaced, stays while a run uses it.`);
        }
    }

    /**
     * Offers `latest`, `nightly` and the releases of the image, and writes the chosen tag where
     *   `evoal.docker.tag` is set, in the user settings if it is set nowhere.
     */
    async chooseTag(): Promise<void> {
        const config = vscode.workspace.getConfiguration();
        const settings = windowInstallationSettings();
        const image = settings.kind === 'docker' ? settings.image : config.get<string>('evoal.docker.image')
                      ?? 'ghcr.io/evoaloss/evoal';
        let tags: string[];
        try {
            const allTags = await tagsOf(image);
            tags = offeredTagsOf(allTags);
        } catch(error) {
            this.log.warn(`The registry does not list the tags of ${image}.`, error);
            void vscode.window.showWarningMessage(`The registry does not list the tags of ${image}, so only latest`
                                                  + ' and nightly are offered. The log channel says why.');
            tags = ['latest', 'nightly'];
        }

        const items = tags.map(tag => ({ label: tag, description: TAG_DESCRIPTIONS[tag] ?? 'a release' }));
        const chosen = await vscode.window.showQuickPick(items, { title: `The tag of ${image}` });
        if(chosen === undefined) {
            return;
        }

        const tagTarget = targetOf(config.inspect('evoal.docker.tag'));
        await config.update('evoal.docker.tag', chosen.label, tagTarget);
        if(settings.kind === 'docker') {
            return;
        }

        const choice = await vscode.window.showInformationMessage(
            'evoal.installation is folder, so the editor and the runs use evoal.home, not the image.', USE_IMAGE);
        if(choice === USE_IMAGE) {
            const installationTarget = targetOf(config.inspect('evoal.installation'));
            await config.update('evoal.installation', 'docker', installationTarget);
        }
    }

    async dispose(): Promise<void> {
        this.retire();
        await this.disposeRetired();
    }

    private retire(): void {
        const value = this.current?.value;
        if(value !== undefined && !('problem' in value)) {
            this.retired.push(value);
        }

        this.current = undefined;
    }

    private newInstallation(settings: InstallationSettings,
                            folders: readonly string[]): EvoalInstallation | RunSettingsProblem {
        if(settings.kind === 'docker') {
            return new DockerInstallation(settings, folders, systemHost(), pullProgress());
        }

        const home = windowHome();
        return 'problem' in home ? home : newLocalInstallation(home.home);
    }
}

/**
 * @returns The installation of `evoal.home` of the window, or why it names none.
 */
function windowHome(): { readonly home: string } | RunSettingsProblem {
    const config = vscode.workspace.getConfiguration();
    const values = SETTINGS.map(setting => config.get(setting));

    return homeOf(values);
}

/**
 * @returns The installation that the settings of the window choose.
 */
export function windowInstallationSettings(): InstallationSettings {
    const config = vscode.workspace.getConfiguration();
    const values = INSTALLATION_SETTINGS.map(setting => config.get(setting));

    return installationSettingsOf(values);
}

/**
 * @returns The installation that the settings of a file choose.
 */
export function installationSettingsOfFile(file: vscode.Uri): InstallationSettings {
    const config = vscode.workspace.getConfiguration(undefined, file);
    const values = INSTALLATION_SETTINGS.map(setting => config.get(setting));

    return installationSettingsOf(values);
}

/**
 * @returns The local installation, which reads its jars with `@evoal/language-node`.
 */
function newLocalInstallation(home: string): LocalInstallation {
    return new LocalInstallation(home, undefined, readJarEntry);
}

/**
 * @returns The folders that the language server reads: the workspace folders on the disk and those of
 *   their search paths.
 */
function serverFolders(): string[] {
    const workspaceFolders = (vscode.workspace.workspaceFolders ?? []).filter(folder => folder.uri.scheme === 'file')
                                                                      .map(folder => {
        const config = vscode.workspace.getConfiguration(undefined, folder.uri);
        const values = SETTINGS.map(setting => config.get(setting));
        return { folder: folder.uri.fsPath, values };
    });

    return serverFoldersOf(workspaceFolders);
}

/** The targets of VS Code for where a setting is written. */
const CONFIGURATION_TARGETS: Readonly<Record<SettingTarget, vscode.ConfigurationTarget>> = {
    workspaceFolder: vscode.ConfigurationTarget.WorkspaceFolder,
    workspace: vscode.ConfigurationTarget.Workspace,
    user: vscode.ConfigurationTarget.Global
};

/**
 * @returns Where a setting is written: where it is set, the user settings if it is set nowhere.
 */
function targetOf(inspected: { workspaceFolderValue?: unknown, workspaceValue?: unknown } | undefined):
    vscode.ConfigurationTarget {
    const target = settingTargetOf(inspected);
    return CONFIGURATION_TARGETS[target];
}

/**
 * @returns The progress of a pull as a notification, with the last line of Docker.
 */
function pullProgress(): PullProgress {
    let end: (() => void) | undefined;
    let report: ((message: string) => void) | undefined;
    // the pull may end before VS Code shows the notification
    let isEnded = false;

    return {
        started: reference => {
            const title = `Pulling the EvoAl image ${reference}`;
            const options = { location: vscode.ProgressLocation.Notification, title };
            void vscode.window.withProgress(options, progress => new Promise<void>(resolve => {
                end = resolve;
                report = message => progress.report({ message });
                if(isEnded) {
                    resolve();
                }
            }));
        },
        line: text => report?.(text),
        ended: () => {
            isEnded = true;
            end?.();
        }
    };
}
