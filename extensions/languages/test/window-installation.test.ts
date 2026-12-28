import { describe, expect, test } from 'vitest';

import { DockerInstallation, LocalInstallation } from '@evoal/installation';

import {
    installationKeyOf,
    isRunning,
    isSameInstallation,
    isUpdateCheckDue,
    settingTargetOf
} from '../src/window-installation.ts';

/** The settings of the nightly image. */
const NIGHTLY = { kind: 'docker', image: 'ghcr.io/evoaloss/evoal', tag: 'nightly', command: 'docker' } as const;

/** The home of `evoal.home`. */
const HOME = { home: '/opt/evoal' };

/** A day in milliseconds. */
const DAY = 24 * 60 * 60 * 1000;

describe('given the settings of the installation of the window', () => {
    test('a folder has the same key for the same home, whatever the folders, and another for another home', () => {
        // when
        const key = installationKeyOf({ kind: 'folder' }, [], HOME);
        const withFolders = installationKeyOf({ kind: 'folder' }, ['/home/anna/project'], HOME);
        const otherHome = installationKeyOf({ kind: 'folder' }, [], { home: '/opt/other' });

        // then
        expect(withFolders).toBe(key);
        expect(otherHome).not.toBe(key);
    });

    test('an image has another key for another tag, command or mounted folder, but not for another home', () => {
        // when
        const key = installationKeyOf(NIGHTLY, ['/home/anna/project'], HOME);
        const others = [
            installationKeyOf({ ...NIGHTLY, tag: 'latest' }, ['/home/anna/project'], HOME),
            installationKeyOf({ ...NIGHTLY, command: 'podman' }, ['/home/anna/project'], HOME),
            installationKeyOf(NIGHTLY, ['/home/anna/project', '/home/anna/shared'], HOME)
        ];
        const otherHome = installationKeyOf(NIGHTLY, ['/home/anna/project'], { problem: 'no home' });

        // then
        expect(new Set([key, ...others]).size).toBe(4);
        expect(otherHome).toBe(key);
    });
});

describe('given the installation of the editor and the one of a run', () => {
    test('a folder is the same for the same home', () => {
        // given
        const installation = new LocalInstallation('/opt/evoal');

        // then
        expect(isSameInstallation(installation, { kind: 'local', home: '/opt/evoal' })).toBe(true);
        expect(isSameInstallation(installation, { kind: 'local', home: '/opt/other' })).toBe(false);
        expect(isSameInstallation(installation, { kind: 'docker', image: NIGHTLY.image, tag: 'nightly' })).toBe(false);
    });

    test('an image is the same for the same image and tag, whatever its folders', () => {
        // given
        const installation = new DockerInstallation(NIGHTLY, ['/home/anna/project']);

        // then
        expect(isSameInstallation(installation, { kind: 'docker', image: NIGHTLY.image, tag: 'nightly' })).toBe(true);
        expect(isSameInstallation(installation, { kind: 'docker', image: NIGHTLY.image, tag: 'latest' })).toBe(false);
        expect(isSameInstallation(installation, { kind: 'local', home: '/opt/evoal' })).toBe(false);
    });
});

describe('given where a setting is set', () => {
    test('it is written there, the innermost first, and in the user settings if it is set nowhere', () => {
        // then
        expect(settingTargetOf({ workspaceFolderValue: 'docker', workspaceValue: 'folder' })).toBe('workspaceFolder');
        expect(settingTargetOf({ workspaceValue: 'folder' })).toBe('workspace');
        expect(settingTargetOf({})).toBe('user');
        expect(settingTargetOf(undefined)).toBe('user');
    });
});

describe('given the last check for a newer image', () => {
    test('the registry is asked again a day later, not before', () => {
        // then
        expect(isUpdateCheckDue(0, DAY)).toBe(true);
        expect(isUpdateCheckDue(DAY, 2 * DAY - 1)).toBe(false);
    });
});

describe('given the process id of an extension host', () => {
    test('this process runs, and a process id that no process has does not', () => {
        // then
        expect(isRunning(process.pid)).toBe(true);
        expect(isRunning(2 ** 22 + 1)).toBe(false);
    });
});
