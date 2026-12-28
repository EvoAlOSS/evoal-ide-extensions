import { describe, expect, test } from 'vitest';

import { runCommand, textOf } from '../src/command-runner.ts';

/** The Node.js that runs the tests, as a command that exists on every system of the tests. */
const NODE = process.execPath;

describe('given a command that exists', () => {
    test('its output, its errors and its exit code are collected', async () => {
        const script = 'process.stdout.write("out\\n"); process.stderr.write("err\\n"); process.exitCode = 3';

        const result = await runCommand(NODE, ['-e', script]);

        expect(textOf(result)).toBe('out');
        expect(result.stderr).toBe('err\n');
        expect(result.code).toBe(3);
        expect(result.startError).toBeUndefined();
    });

    test('each line of both outputs is reported while it works, without empty lines', async () => {
        const script = 'console.log("one\\n\\ntwo"); console.error("three")';
        const lines: string[] = [];

        await runCommand(NODE, ['-e', script], line => lines.push(line));

        expect([...lines].sort()).toEqual(['one', 'three', 'two']);
    });

    test('a command that takes longer than its time is killed and says so', async () => {
        const started = Date.now();

        const result = await runCommand(NODE, ['-e', 'setTimeout(() => {}, 10000)'], undefined, undefined, 200);

        expect(result.timedOut).toBe(true);
        expect(result.code).toBeUndefined();
        expect(Date.now() - started).toBeLessThan(5000);
    });

    test('a command that ends within its time has not timed out', async () => {
        const result = await runCommand(NODE, ['-e', ''], undefined, undefined, 10000);

        expect(result.timedOut).toBeUndefined();
        expect(result.code).toBe(0);
    });
});

describe('given a command that does not exist', () => {
    test('the result names ENOENT and has no exit code', async () => {
        const result = await runCommand('evoal-command-that-does-not-exist', ['version']);

        expect(result.startError).toBe('ENOENT');
        expect(result.code).toBeUndefined();
    });
});
