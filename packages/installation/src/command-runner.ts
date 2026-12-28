import { spawn } from 'node:child_process';

/**
 * What a command did.
 */
export interface CommandResult {
    /** The exit code, `undefined` if the command could not be started or was stopped by a signal. */
    readonly code: number | undefined;
    readonly stdout: Uint8Array;
    readonly stderr: string;
    /** The code of the error that kept the command from starting, e.g. `ENOENT`, if it did not start. */
    readonly startError?: string;
}

/**
 * Runs a command without a shell and collects its output. It never rejects: a command that cannot
 *   start has a {@link CommandResult.startError}.
 *
 * @param onLine Receives each line of the standard error and the standard output while the command
 *   works, e.g. the progress of a pull.
 */
export type CommandRunner = (command: string,
                             args: readonly string[],
                             onLine?: (line: string) => void) => Promise<CommandResult>;

/** The {@link CommandRunner} of this system. */
export const runCommand: CommandRunner = (command, args, onLine) => new Promise(resolve => {
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    const report = (chunk: Buffer): void => {
        if(onLine === undefined) {
            return;
        }

        const lines = chunk.toString('utf-8').split(/\r?\n|\r/).filter(line => line.trim() !== '');
        lines.forEach(onLine);
    };
    const finish = (code: number | undefined, startError?: string): void => {
        const output = Buffer.concat(stdout);
        const errors = Buffer.concat(stderr).toString('utf-8');
        resolve({ code, stdout: output, stderr: errors, startError });
    };

    try {
        const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
        child.stdout.on('data', (chunk: Buffer) => {
            stdout.push(chunk);
            report(chunk);
        });
        child.stderr.on('data', (chunk: Buffer) => {
            stderr.push(chunk);
            report(chunk);
        });
        child.on('error', error => finish(undefined, codeOf(error) ?? error.message));
        child.on('close', code => {
            if(child.pid !== undefined) {
                finish(code ?? undefined);
            }
        });
    } catch(error) {
        // Node throws some of the errors itself, e.g. ENOTDIR
        finish(undefined, codeOf(error) ?? String(error));
    }
});

/**
 * @returns The standard output of a result as text, without the line break at its end.
 */
export function textOf(result: CommandResult): string {
    return Buffer.from(result.stdout).toString('utf-8').trimEnd();
}

/**
 * @returns The code of a system error, e.g. `ENOENT`, or `undefined` for another value.
 */
function codeOf(error: unknown): string | undefined {
    if(error instanceof Error && 'code' in error && typeof error.code === 'string') {
        return error.code;
    }

    return undefined;
}
