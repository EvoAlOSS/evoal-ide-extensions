import { spawn } from 'node:child_process';

import type { RunLaunch } from '@evoal/languages-api';

import type { RunCommand } from './script-builder.js';

/** An argument that a shell reads as it is, without quotes. */
const PLAIN_ARGUMENT = /^[\w@%+=:,./-]+$/;

/**
 * Starts a run and reports its command, its installation, its output while it works and its exit code,
 *   and where the Java debugger attaches if that is not the port of the command.
 *
 * @param launch How the installation starts the run.
 * @param command The call of the run script, as the output shows it.
 * @param report Receives the texts in their order, each with its line breaks.
 * @returns Ends with the run, also if it cannot be started.
 */
export function startRun(launch: RunLaunch, command: RunCommand, report: (text: string) => void): Promise<void> {
    const words = [command.script, ...command.arguments].map(displayed);
    const line = words.join(' ');
    report(`${line}\n`);
    report(`The run uses the installation ${launch.description}.\n`);

    return new Promise(resolve => {
        // ends the questions for the address of the debugger with the run
        const ended = new AbortController();
        const reportFailure = (error: unknown): void => {
            const reason = error instanceof Error ? error.message : String(error);
            report(`The run cannot be started: ${reason}\n`);
            resolve();
        };

        try {
            const run = spawn(launch.command, launch.args, {
                cwd: launch.folder,
                env: launch.environment,
                stdio: ['ignore', 'pipe', 'pipe']
            });
            if(run.pid !== undefined && launch.debuggerAddress !== undefined) {
                const debuggerAddress = launch.debuggerAddress(ended.signal);
                reportDebuggerAddress(debuggerAddress, ended.signal, report);
            }

            run.stdout.setEncoding('utf-8');
            run.stderr.setEncoding('utf-8');
            run.stdout.on('data', report);
            run.stderr.on('data', report);
            run.on('error', reportFailure);
            run.on('close', (code, signal) => {
                if(run.pid === undefined) {
                    // it was not started, which is reported above
                    return;
                }

                ended.abort();
                const end = signal === null ? `Exit code: ${code}\n` : `Stopped by the signal ${signal}\n`;
                report(end);
                resolve();
            });
        } catch(error) {
            // Node throws some of the errors itself, e.g. ENOTDIR
            reportFailure(error);
        }
    });
}

/**
 * Reports where the Java debugger attaches, once the installation knows it, unless the run has ended.
 *
 * @param ended Ends with the run.
 */
function reportDebuggerAddress(debuggerAddress: Promise<string | undefined>,
                               ended: AbortSignal,
                               report: (text: string) => void): void {
    const unknown = 'The address of the Java debugger of the run is not known';
    void debuggerAddress.then(address => {
        if(ended.aborted) {
            return;
        }

        const text = address === undefined ? `${unknown}.` : `The run waits for the Java debugger at ${address}.`;
        report(`${text}\n`);
    }).catch((error: unknown) => report(`${unknown}: ${String(error)}\n`));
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
