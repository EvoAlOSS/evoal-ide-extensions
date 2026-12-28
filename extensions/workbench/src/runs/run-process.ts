import { spawn } from 'node:child_process';

import type { LauncherRequest, RunLaunch } from '@evoal/languages-api';

/** An argument that a shell reads as it is, without quotes. */
const PLAIN_ARGUMENT = /^[\w@%+=:,./-]+$/;

/**
 * How long a stopped run may take to end before its process is killed, in milliseconds, as long as Docker
 *   gives a stopped container.
 */
export const KILL_DELAY = 10_000;

/**
 * Starts a run and reports its call of the launcher, its installation, where the Java debugger attaches,
 *   its output while it works and how it ended.
 *
 * @param launch How the installation starts the run.
 * @param request The call of the launcher, as the output shows it.
 * @param report Receives the texts in their order, each with its line breaks.
 * @param stopped Stops the run: its installation, e.g. a container, and its process with SIGTERM, and with
 *   SIGKILL if it has not ended after the delay.
 * @param killDelay How long a stopped run may take to end, in milliseconds.
 * @returns Ends with the run, also if it cannot be started, with its exit code, or `undefined` if it was
 *   stopped by a signal or did not start.
 */
export function startRun(launch: RunLaunch,
                         request: LauncherRequest,
                         report: (text: string) => void,
                         stopped: AbortSignal,
                         killDelay: number = KILL_DELAY): Promise<number | undefined> {
    report(`${callOf(request)}\n`);
    report(`The run uses the installation ${launch.description}.\n`);

    return new Promise(resolve => {
        // ends the questions for the address of the debugger with the run
        const ended = new AbortController();
        const reportFailure = (error: unknown): void => {
            const reason = error instanceof Error ? error.message : String(error);
            report(`The run cannot be started: ${reason}\n`);
            resolve(undefined);
        };

        try {
            const run = spawn(launch.command, launch.args, {
                cwd: launch.folder,
                env: launch.environment,
                stdio: ['ignore', 'pipe', 'pipe']
            });
            if(run.pid !== undefined && request.debugPort !== undefined) {
                reportDebuggerAddress(launch, request.debugPort, ended.signal, report);
            }

            let kill: NodeJS.Timeout | undefined;
            const stop = (): void => {
                report('The run is stopped.\n');
                void launch.stop?.();
                run.kill('SIGTERM');
                kill = setTimeout(() => {
                    report(`The run did not end within ${killDelay / 1000} seconds and is killed.\n`);
                    run.kill('SIGKILL');
                }, killDelay);
            };
            stopped.addEventListener('abort', stop, { once: true });
            run.stdout.setEncoding('utf-8');
            run.stderr.setEncoding('utf-8');
            run.stdout.on('data', report);
            run.stderr.on('data', report);
            run.on('error', reportFailure);
            run.on('close', (code, signal) => {
                clearTimeout(kill);
                stopped.removeEventListener('abort', stop);
                if(run.pid === undefined) {
                    // it was not started, which is reported above
                    return;
                }

                ended.abort();
                const end = signal === null ? `Exit code: ${code}\n` : `Stopped by the signal ${signal}\n`;
                report(end);
                resolve(code ?? undefined);
            });
        } catch(error) {
            // Node throws some of the errors itself, e.g. ENOTDIR
            reportFailure(error);
        }
    });
}

/**
 * Reports where the Java debugger attaches, once the installation knows it, unless the run has ended. A
 *   local run listens on the port of the request, a run in a container on the port that the host publishes.
 */
function reportDebuggerAddress(launch: RunLaunch,
                               port: number,
                               ended: AbortSignal,
                               report: (text: string) => void): void {
    const unknown = 'The address of the Java debugger of the run is not known';
    // the launcher warns that the debugger of a container listens on all its network interfaces
    const reach = launch.debuggerAddress === undefined ? ', which only this machine reaches.'
        : '. The port of the container is published only on 127.0.0.1 of this machine, so the warning of the'
          + ' launcher about all network interfaces concerns the container only.';
    const address = launch.debuggerAddress?.(ended) ?? Promise.resolve(`localhost:${port}`);
    void address.then(known => {
        if(ended.aborted) {
            return;
        }

        const text = known === undefined ? `${unknown}.` : `The run waits for the Java debugger at ${known}${reach}`;
        report(`${text}\n`);
    }).catch((error: unknown) => report(`${unknown}: ${String(error)}\n`));
}

/**
 * @returns The call of the launcher as a user types it, without the address of the debugger, which the
 *   installation adds.
 */
function callOf(request: LauncherRequest): string {
    const applicationArguments = request.applicationArguments.length === 0 ? []
        : ['--', ...request.applicationArguments];
    const words = ['evoal', request.command, ...request.arguments, ...applicationArguments];

    return words.map(displayed).join(' ');
}

/**
 * @returns The argument as it is written in a shell, for a user who copies the command.
 */
function displayed(argument: string): string {
    if(PLAIN_ARGUMENT.test(argument)) {
        return argument;
    }

    const escaped = argument.replaceAll("'", "'\\''");

    return `'${escaped}'`;
}
