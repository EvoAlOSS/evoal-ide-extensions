import { describe, expect, test } from 'vitest';

import type { EvoalInstallation, NoServer, ServerLaunch } from '@evoal/installation';

import {
    bundledServerMessageOf,
    failedStartOf,
    isSameServer,
    logLineOf,
    serverOf,
    type ServerChoice
} from '../src/language-server-choice.ts';

/** The server of the installation `/opt/evoal`. */
const LAUNCH: ServerLaunch = {
    kind: 'node-module',
    runtime: '/opt/evoal/node/bin/node',
    module: '/opt/evoal/language-server/main.cjs'
};

/**
 * @returns An installation in `/opt/evoal` with this language server.
 */
function installationWith(server: ServerLaunch | NoServer): EvoalInstallation {
    return {
        description: '/opt/evoal',
        problemForRuns: () => Promise.resolve(undefined),
        languageServer: () => Promise.resolve(server),
        runLaunch: () => Promise.resolve({ problem: 'no runs in this test' }),
        launcherDescription: () => Promise.resolve({ problem: 'no runs in this test' }),
        launcherIdentity: () => Promise.resolve('/opt/evoal'),
        readJarEntry: () => Promise.reject(new Error('no jars in this test')),
        dispose: () => Promise.resolve()
    };
}

describe('given an installation with a language server', () => {
    test('the editor uses the server of the installation', async () => {
        // given
        const installation = installationWith(LAUNCH);

        // when
        const choice = await serverOf(installation);

        // then
        expect(choice).toEqual({ source: 'installation', launch: LAUNCH, installation: '/opt/evoal' });
    });

    test('the log names the installation', () => {
        // given
        const choice: ServerChoice = { source: 'installation', launch: LAUNCH, installation: '/opt/evoal' };

        // when
        const line = logLineOf(choice);

        // then
        expect(line).toBe('The editor uses the language server of the installation /opt/evoal.');
    });
});

describe('given no installation that has a language server', () => {
    test.each([
        ['evoal.home names none', { problem: 'evoal.home is not set.' }],
        ['the installation has none', installationWith({ problem: 'No language server.' })]
    ])('the editor uses the bundled server if %s', async (_, installation) => {
        // when
        const choice = await serverOf(installation);

        // then
        const reason = 'problem' in installation ? installation.problem : 'No language server.';
        expect(choice).toEqual({ source: 'bundled', reason });
    });

    test('the log gives the reason', () => {
        // given
        const choice: ServerChoice = { source: 'bundled', reason: 'evoal.home is not set.' };

        // when
        const line = logLineOf(choice);

        // then
        expect(line).toBe('The editor uses the language server of EvoAl Languages. evoal.home is not set.');
    });
});

describe('given a server of the installation that did not start', () => {
    test('the editor uses the bundled server and names the error', () => {
        // given
        const error = new Error('spawn /opt/evoal/node/bin/node ENOENT');

        // when
        const choice = failedStartOf('/opt/evoal', error);

        // then
        expect(choice).toEqual({
            source: 'bundled',
            reason: 'The language server of /opt/evoal did not start: spawn /opt/evoal/node/bin/node ENOENT.'
        });
    });
});

describe('given a cause that ends with a full stop', () => {
    test('the reason has one full stop', () => {
        // given
        const error = new Error('Launching server using runtime /opt/evoal/node/bin/node failed.');

        // when
        const choice = failedStartOf('/opt/evoal', error);

        // then
        expect(choice.reason).toBe('The language server of /opt/evoal did not start: Launching server using runtime'
                                   + ' /opt/evoal/node/bin/node failed.');
    });
});

describe('given two choices of the server', () => {
    test.each<[string, ServerChoice, ServerChoice, boolean]>([
        ['the same installation', { source: 'installation', launch: LAUNCH, installation: '/opt/evoal' },
         { source: 'installation', launch: { ...LAUNCH }, installation: '/opt/evoal' }, true],
        ['the bundled server for two reasons', { source: 'bundled', reason: 'one' },
         { source: 'bundled', reason: 'two' }, true],
        ['two installations', { source: 'installation', launch: LAUNCH, installation: '/opt/evoal' },
         { source: 'installation', launch: { ...LAUNCH, module: '/x/main.cjs' }, installation: '/x' }, false],
        ['an installation and the bundled server',
         { source: 'installation', launch: LAUNCH, installation: '/opt/evoal' },
         { source: 'bundled', reason: 'one' }, false]
    ])('%s start the same server: %s', (_, first, second, expected) => {
        // when
        const same = isSameServer(first, second);

        // then
        expect(same).toBe(expected);
    });
});

describe('given the message about the bundled server', () => {
    test('it names the reason and what the bundled server means', () => {
        // when
        const message = bundledServerMessageOf('evoal.home is not set.', []);

        // then
        expect(message).toBe('evoal.home is not set. The editor therefore uses the language server of EvoAl'
                             + ' Languages, which may check files differently from the runs of your installation.');
    });

    test('it is shown once per reason', () => {
        // when
        const again = bundledServerMessageOf('evoal.home is not set.', ['evoal.home is not set.']);
        const otherReason = bundledServerMessageOf('No language server.', ['evoal.home is not set.']);

        // then
        expect(again).toBeUndefined();
        expect(otherReason).toBeDefined();
    });
});

describe('given an installation that may work when tried again', () => {
    test('the bundled server says that trying again may succeed', async () => {
        // given
        const installation = installationWith({ problem: 'Docker does not run.', canRetry: true });

        // when
        const choice = await serverOf(installation);

        // then
        expect(choice).toEqual({ source: 'bundled', reason: 'Docker does not run.', canRetry: true });
    });

    test('a problem that a change of the settings solves does not offer to try again', async () => {
        // given
        const installation = installationWith({ problem: 'The image has no language server.', canRetry: false });

        // when
        const choice = await serverOf(installation);

        // then
        expect(choice).toEqual({ source: 'bundled', reason: 'The image has no language server.' });
    });
});

describe('given the server of an image', () => {
    test('two containers of the same image are different servers', () => {
        // given
        const launchIn = (container: string): ServerChoice => ({
            source: 'installation',
            installation: 'ghcr.io/evoaloss/evoal:nightly',
            launch: { kind: 'executable', command: 'docker', args: ['exec', '--interactive', container],
                      otherProcessIds: true }
        });

        // when
        const isSame = isSameServer(launchIn('c0ffee'), launchIn('decade'));

        // then
        expect(isSame).toBe(false);
    });
});
