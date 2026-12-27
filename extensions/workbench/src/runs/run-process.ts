import { spawn } from 'node:child_process';

import type { RunCommand } from './script-builder.js';

/** An argument that a shell reads as it is, without quotes. */
const PLAIN_ARGUMENT = /^[\w@%+=:,./-]+$/;

/**
 * Starts a run and reports its command, its output while it works and its exit code.
 *
 * @param command The call of the run script.
 * @param report Receives the texts in their order, each with its line breaks.
 * @returns Ends with the run, also if it cannot be started.
 */
export function startRun(command: RunCommand, report: (text: string) => void): Promise<void> {
    const words = [command.script, ...command.arguments].map(displayed);
    const line = words.join(' ');
    report(`${line}\n`);

    return new Promise(resolve => {
        const reportFailure = (error: unknown): void => {
            const reason = error instanceof Error ? error.message : String(error);
            report(`The run cannot be started: ${reason}\n`);
            resolve();
        };

        try {
            const run = spawn(command.script, command.arguments, {
                env: command.environment,
                stdio: ['ignore', 'pipe', 'pipe']
            });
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
 * @returns The argument as it is written in a shell, for a user who copies the command.
 */
function displayed(argument: string): string {
    if(PLAIN_ARGUMENT.test(argument)) {
        return argument;
    }

    const escaped = argument.replaceAll("'", "'\\''");

    return `'${escaped}'`;
}
