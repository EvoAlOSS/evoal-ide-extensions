import { describe, expect, test } from 'vitest';

import type { LauncherRequest, RunLaunch } from '@evoal/languages-api';

import { startRun } from '../src/runs/run-process.ts';

/** The call of the launcher that the tests show. */
const REQUEST: LauncherRequest = {
    command: 'run',
    arguments: ['/ws/my project/search.ol', '--output=output'],
    applicationArguments: [],
    folder: '/tmp',
    environment: {},
    folders: []
};

/**
 * @param script The script that `sh` runs instead of the launcher.
 * @returns A launch of the script.
 */
function launchOf(script: string, changes: Partial<RunLaunch> = {}): RunLaunch {
    return {
        command: '/bin/sh',
        args: ['-c', script],
        environment: { PATH: process.env.PATH },
        folder: '/tmp',
        description: '/opt/evoal',
        ...changes
    };
}

/** What a run reported, and how it ended. */
interface RunResult {
    readonly code: number | undefined;
    readonly output: string;
}

/**
 * Runs the launch and collects what it reports.
 *
 * @param killDelay How long a stopped run may take to end before it is killed, in milliseconds.
 */
async function run(launch: RunLaunch,
                   request: LauncherRequest = REQUEST,
                   stopped: AbortSignal = new AbortController().signal,
                   killDelay?: number): Promise<RunResult> {
    let output = '';
    const report = (text: string): void => {
        output += text;
    };
    const code = await startRun(launch, request, report, stopped, killDelay);

    return { code, output };
}

describe('given a run that starts', () => {
    test('it shows the call of the launcher, the installation, the output and the exit code', async () => {
        // when
        const { code, output } = await run(launchOf('echo output; echo error >&2; exit 3'));

        // then
        expect(code).toBe(3);
        expect(output).toContain("evoal run '/ws/my project/search.ol' --output=output\n"
                                 + 'The run uses the installation /opt/evoal.\n');
        expect(output).toContain('output\n');
        expect(output).toContain('error\n');
        expect(output.endsWith('Exit code: 3\n')).toBe(true);
    });

    test('the -B arguments are shown after --', async () => {
        // when
        const { output } = await run(launchOf('exit 0'), { ...REQUEST, applicationArguments: ['-Bcore:override=a'] });

        // then
        expect(output).toContain('--output=output -- -Bcore:override=a\n');
    });

    test('a local debug run waits on its port of this machine', async () => {
        // when
        const { output } = await run(launchOf('sleep 0.2'), { ...REQUEST, debugPort: 53817 });

        // then
        expect(output).toContain('The run waits for the Java debugger at localhost:53817, which only this machine'
                                 + ' reaches.\n');
    });

    test('a debug run in a container waits on the port that the installation names', async () => {
        // given
        const launch = launchOf('sleep 0.2', { debuggerAddress: () => Promise.resolve('127.0.0.1:55001') });

        // when
        const { output } = await run(launch, { ...REQUEST, debugPort: 1044 });

        // then
        expect(output).toContain('The run waits for the Java debugger at 127.0.0.1:55001. The port of the container is'
                                 + ' published only on 127.0.0.1 of this machine, so the warning of the launcher'
                                 + ' about all network interfaces concerns the container only.\n');
    });
});

describe('given a run that is stopped', () => {
    test('its installation is stopped, e.g. its container, and its process ends', async () => {
        // given
        const stopped = new AbortController();
        let installationStopped = false;
        // the launcher hands its process over to Java, as exec does here
        const launch = launchOf('echo started; exec sleep 10', {
            stop: () => {
                installationStopped = true;
                return Promise.resolve();
            }
        });

        // when
        const running = run(launch, REQUEST, stopped.signal);
        await new Promise(resolve => setTimeout(resolve, 200));
        stopped.abort();
        const { code, output } = await running;

        // then
        expect(installationStopped).toBe(true);
        expect(code).toBeUndefined();
        expect(output).toContain('The run is stopped.\nStopped by the signal SIGTERM\n');
    });

    test('a run that ignores SIGTERM is killed after the delay', async () => {
        // given
        const stopped = new AbortController();
        // sleep keeps the ignored SIGTERM of the shell
        const launch = launchOf('trap "" TERM; echo started; exec sleep 10');

        // when
        const running = run(launch, REQUEST, stopped.signal, 300);
        await new Promise(resolve => setTimeout(resolve, 200));
        stopped.abort();
        const { code, output } = await running;

        // then
        expect(code).toBeUndefined();
        expect(output).toContain('The run is stopped.\nThe run did not end within 0.3 seconds and is killed.\n'
                                 + 'Stopped by the signal SIGKILL\n');
    });
});

describe('given a run that cannot start', () => {
    test('it says why', async () => {
        // when
        const { code, output } = await run(launchOf('', { command: '/no/such/launcher' }));

        // then
        expect(code).toBeUndefined();
        expect(output).toContain('The run cannot be started: spawn /no/such/launcher ENOENT\n');
    });
});
