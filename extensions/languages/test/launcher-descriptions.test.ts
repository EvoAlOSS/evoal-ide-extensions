import { describe, expect, test } from 'vitest';

import type { EvoalInstallation, InstallationProblem } from '@evoal/installation';

import { launcherDescriptionOf, LauncherDescriptions } from '../src/launcher-descriptions.ts';

/** A description as `evoal run --describe` prints it, shortened. */
const DESCRIPTION = JSON.stringify({
    contract: '1.0',
    commands: [{ name: 'run', usage: 'evoal run <file>', arguments: ['<file>'], applications: [] }],
    options: [{ name: '--seed', value: '<n>', valueRequired: true, repeatable: false, applications: [], help: '' }]
});

/**
 * An installation that answers the check and the description as given, and counts the descriptions.
 */
class FakeInstallation implements EvoalInstallation {
    descriptions = 0;

    /**
     * @param identity The identity of the launcher, without it the description.
     */
    constructor(readonly description: string,
                private readonly answers: { problem?: string, launcher?: string | InstallationProblem },
                private readonly identity: string = description) {
    }

    launcherIdentity(): Promise<string> {
        return Promise.resolve(this.identity);
    }

    problemForRuns(): Promise<string | undefined> {
        return Promise.resolve(this.answers.problem);
    }

    launcherDescription(): Promise<string | InstallationProblem> {
        this.descriptions++;
        return Promise.resolve(this.answers.launcher ?? DESCRIPTION);
    }

    languageServer(): Promise<InstallationProblem> {
        return Promise.resolve({ problem: 'no server in this test' });
    }

    runLaunch(): Promise<InstallationProblem> {
        return Promise.resolve({ problem: 'no runs in this test' });
    }

    readJarEntry(): Promise<Uint8Array> {
        return Promise.reject(new Error('no jars in this test'));
    }

    dispose(): Promise<void> {
        return Promise.resolve();
    }
}

describe('given what the launcher prints', () => {
    test('the JSON of a description is a description', () => {
        // when
        const description = launcherDescriptionOf(DESCRIPTION);

        // then
        expect(description?.contract).toBe('1.0');
        expect(description?.options.map(option => option.name)).toEqual(['--seed']);
    });

    test.each([
        ['no JSON', 'evoal: warning\n{}'],
        ['no object', '[]'],
        ['no contract', JSON.stringify({ commands: [], options: [] })],
        ['a contract without minor', JSON.stringify({ contract: '1', commands: [], options: [] })],
        ['an option without name', JSON.stringify({ contract: '1.0', commands: [], options: [{}] })]
    ])('%s is no description', (_, text) => {
        // when
        const description = launcherDescriptionOf(text);

        // then
        expect(description).toBeUndefined();
    });
});

describe('given the descriptions of the installations', () => {
    test('the launcher of an installation is asked once', async () => {
        // given
        const descriptions = new LauncherDescriptions();
        const first = new FakeInstallation('/opt/evoal', {});
        const second = new FakeInstallation('/opt/evoal', {});

        // when
        await descriptions.of(first);
        const description = await descriptions.of(second);

        // then
        expect(description).toHaveProperty('contract', '1.0');
        expect(first.descriptions + second.descriptions).toBe(1);
    });

    test('another installation is asked again', async () => {
        // given
        const descriptions = new LauncherDescriptions();
        const nightly = new FakeInstallation('ghcr.io/evoaloss/evoal:nightly (nightly, 84f2860)', {});
        const newer = new FakeInstallation('ghcr.io/evoaloss/evoal:nightly (nightly, 9d0e1f2)', {});

        // when
        await descriptions.of(nightly);
        await descriptions.of(newer);

        // then
        expect(newer.descriptions).toBe(1);
    });

    test('a rebuilt installation in the same folder is asked again', async () => {
        // given
        const descriptions = new LauncherDescriptions();
        const built = new FakeInstallation('/opt/evoal', {}, '/opt/evoal 1766900000000 1766900000000');
        const rebuilt = new FakeInstallation('/opt/evoal', {}, '/opt/evoal 1766990000000 1766990000000');

        // when
        await descriptions.of(built);
        await descriptions.of(rebuilt);

        // then
        expect(rebuilt.descriptions).toBe(1);
    });

    test('a failure is not kept, so that the next run asks again', async () => {
        // given
        const descriptions = new LauncherDescriptions();
        const launcherProblem = { problem: 'java: not found', canRetry: true };
        const failing = new FakeInstallation('/opt/evoal', { launcher: launcherProblem });
        const working = new FakeInstallation('/opt/evoal', {});

        // when
        const failure = await descriptions.of(failing);
        const description = await descriptions.of(working);

        // then
        expect(failure).toEqual({ problem: 'java: not found' });
        expect(description).toHaveProperty('contract', '1.0');
    });

    test('an installation that cannot run is not asked', async () => {
        // given
        const descriptions = new LauncherDescriptions();
        const installation = new FakeInstallation('/opt/evoal', { problem: 'The folder /opt/evoal does not exist.' });

        // when
        const description = await descriptions.of(installation);

        // then
        expect(description).toEqual({ problem: 'The folder /opt/evoal does not exist.' });
        expect(installation.descriptions).toBe(0);
    });

    test('a launcher that prints no description names the installation and the release', async () => {
        // given
        const descriptions = new LauncherDescriptions();
        const installation = new FakeInstallation('/opt/evoal', { launcher: 'Usage: evoal <command>' });

        // when
        const description = await descriptions.of(installation);

        // then
        expect(description).toEqual({ problem: 'The launcher of the installation /opt/evoal does not describe its'
                                               + ' options as EvoAl Workbench expects. Use EvoAl 2027.4.0 or later.' });
    });
});
