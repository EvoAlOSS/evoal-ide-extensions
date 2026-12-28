import { describe, expect, test } from 'vitest';

import {
    installationSettingsOf,
    serverFoldersOf,
    valuesForImage
} from '../src/installation-settings.ts';

describe('given the settings of the installation', () => {
    test('without evoal.installation, the installation is the folder of evoal.home', () => {
        // when
        const settings = installationSettingsOf([undefined, 'ghcr.io/evoaloss/evoal', 'nightly', 'docker']);

        // then
        expect(settings).toEqual({ kind: 'folder' });
    });

    test('docker without other settings is the newest release of the public image', () => {
        // when
        const settings = installationSettingsOf(['docker']);

        // then
        expect(settings).toEqual({ kind: 'docker', image: 'ghcr.io/evoaloss/evoal', tag: 'latest', command: 'docker' });
    });

    test('the image, the tag and the command are taken without white space, empty ones count as not set', () => {
        // when
        const settings = installationSettingsOf(['docker', ' evoal ', 'nightly ', '  ']);

        // then
        expect(settings).toEqual({ kind: 'docker', image: 'evoal', tag: 'nightly', command: 'docker' });
    });
});

describe('given workspace folders with their search paths', () => {
    test('the server reads the workspace folders and the folders of their search paths, each once', () => {
        // given
        const folders = [
            { folder: '/ws/one', values: [undefined, ['/shared', '../models'], false, false] },
            { folder: '/ws/two', values: [undefined, ['/shared'], true, false] }
        ];

        // when
        const serverFolders = serverFoldersOf(folders);

        // then
        expect(serverFolders).toEqual(['/ws/one', '/shared', '/ws/models', '/ws/two']);
    });
});

describe('given the settings that the server of an image asks for', () => {
    test('evoal.home is the installation of the image, and ~ of the search path the home folder of the host', () => {
        // given
        const sections = ['evoal.home', 'evoal.search-path.folders', 'evoal.search-path.ignore-root'];
        const values = ['~/bin/evoal', ['~/shared', 'relative', '/absolute', '~'], true];

        // when
        const forImage = valuesForImage(sections, values, '/opt/evoal', '/home/anna');

        // then
        expect(forImage).toEqual(['/opt/evoal', ['/home/anna/shared', 'relative', '/absolute', '/home/anna'], true]);
    });

    test('the section evoal as a whole is changed alike', () => {
        // given
        const value = { home: '~/bin/evoal', 'search-path': { folders: ['~/shared'], 'ignore-root': false } };

        // when
        const [forImage] = valuesForImage(['evoal'], [value], '/opt/evoal', '/home/anna');

        // then
        expect(forImage).toEqual({ home: '/opt/evoal', 'search-path': { folders: ['/home/anna/shared'],
                                                                         'ignore-root': false } });
    });

    test('other sections are left as they are', () => {
        // when
        const forImage = valuesForImage(['editor.tabSize', undefined], [4, null], '/opt/evoal', '/home/anna');

        // then
        expect(forImage).toEqual([4, null]);
    });
});
