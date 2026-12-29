import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { fromWebviewOf, type RunHeader, type ToWebview } from '../src/protocol.js';
import { RunViewHost } from '../src/run-view-host.js';
import { runStateOf } from '../src/run-state.js';
import { fixtureFiles, MemoryFolder, memoryFolderOf } from './memory-folder.ts';

/**
 * A view and the messages that it sent.
 */
interface View {
    readonly host: RunViewHost;
    readonly messages: ToWebview[];
}

/**
 * @returns A view of the folder and the messages that it sends.
 */
function viewOf(access: MemoryFolder, folder: string, run?: string): View {
    const messages: ToWebview[] = [];
    const host = new RunViewHost(access, folder, message => messages.push(message),
                                 { title: folder, ...(run === undefined ? {} : { run }) });

    return { host, messages };
}

/**
 * Lets the view read and send, with the timers of vitest.
 */
async function settle(host: RunViewHost): Promise<void> {
    for(let round = 0; round < 5; round++) {
        await vi.advanceTimersByTimeAsync(200);
        await host.settled();
    }
}

/** The message of a type. */
type MessageOf<T extends ToWebview['type']> = Extract<ToWebview, { type: T }>;

/**
 * @returns The last message of this type.
 */
function last<T extends ToWebview['type']>(messages: readonly ToWebview[], type: T): MessageOf<T> | undefined {
    return messages.filter((message): message is MessageOf<T> => message.type === type).at(-1);
}

/**
 * @returns The heads that the view sent.
 */
function headersOf(messages: readonly ToWebview[]): RunHeader[] {
    return messages.flatMap(message => message.type === 'header' ? [message.header] : []);
}

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

describe('given the view of a finished run', () => {
    test('it sends nothing before the webview is ready, then the head and the progress', async () => {
        // given
        const { host, messages } = viewOf(memoryFolderOf('statistics-output'), '/runs/memory-model');
        await settle(host);
        const beforeReady = [...messages];

        // when
        host.receive({ type: 'ready' });
        await settle(host);

        // then
        expect(beforeReady).toEqual([]);
        expect(last(messages, 'header')?.header)
            .toMatchObject({ state: 'finished', iterations: 11, tab: 'progress', run: '' });
        expect(last(messages, 'progress')?.view?.components).toHaveLength(1);
        expect(messages.some(message => message.type === 'population')).toBe(false);
        host.dispose();
    });

    test('another tab gets only its view, of the newest iteration, until the user chooses one', async () => {
        // given
        const { host, messages } = viewOf(memoryFolderOf('statistics-output'), '/runs/memory-model');
        host.receive({ type: 'ready' });

        // when
        host.receive({ type: 'tab', tab: 'population' });
        await settle(host);
        const newest = last(messages, 'population')?.view?.iteration;
        host.receive({ type: 'iteration', iteration: 3 });
        await settle(host);
        const chosen = last(messages, 'population')?.view?.iteration;
        const followsNewest = last(messages, 'header')?.header.followsNewest;
        host.receive({ type: 'individual', id: 4, iteration: 0 });
        host.receive({ type: 'tab', tab: 'memory-model' });
        await settle(host);

        // then
        expect(newest).toBe(10);
        expect(chosen).toBe(3);
        expect(followsNewest).toBe(false);
        expect(last(messages, 'memory-model')?.view?.selected?.id).toBe(4);
        host.dispose();
    });

    test('the state follows the process that the editor reports', async () => {
        // given
        const access = memoryFolderOf('statistics-output');
        access.delete('/runs/memory-model/execution-finished.json');
        const { host, messages } = viewOf(access, '/runs/memory-model');
        host.receive({ type: 'ready' });

        // when
        host.setProcess({ kind: 'running' });
        await settle(host);
        const running = last(messages, 'header')?.header.state;
        host.setProcess({ kind: 'ended', code: undefined, stopped: true });
        await settle(host);

        // then
        expect(running).toBe('running');
        expect(host.snapshot().state).toBe('stopped');
        host.dispose();
    });

    test('the problems and the drawn tabs of the webview are kept for the tests', () => {
        // given
        const { host } = viewOf(memoryFolderOf('statistics-output'), '/runs/memory-model');

        // when
        host.receive({ type: 'problem', text: 'The content security policy blocked inline (style-src-attr).' });
        host.receive({ type: 'rendered', tab: 'progress' });
        host.receive({ type: 'unknown' });

        // then
        expect(host.snapshot().problems).toEqual(['The content security policy blocked inline (style-src-attr).']);
        expect(host.snapshot().rendered).toEqual(['progress']);
        host.dispose();
    });

    test('the view changes while a run with slow reads is read, not only at its end', async () => {
        // given: each file takes longer to read than the view waits for more updates
        const access = memoryFolderOf('statistics-output');
        access.readDelay = 30;
        const { host, messages } = viewOf(access, '/runs/memory-model');
        host.receive({ type: 'ready' });

        // when
        for(let step = 0; step < 20; step++) {
            await vi.advanceTimersByTimeAsync(50);
        }

        await settle(host);

        // then
        const partial = headersOf(messages).filter(header => header.iterations > 0 && header.iterations < 11);
        expect(partial.length).toBeGreaterThan(1);
        expect(partial.some(header => header.reading !== undefined)).toBe(true);
        expect(last(messages, 'header')?.header).toMatchObject({ iterations: 11, state: 'finished' });
        host.dispose();
    });

    test('a folder that cannot be read shows why in the head', async () => {
        // given
        const access = memoryFolderOf('statistics-output');
        access.failures.set('/runs/memory-model', new Error('EACCES: permission denied'));
        const { host, messages } = viewOf(access, '/runs/memory-model');

        // when
        host.receive({ type: 'ready' });
        await settle(host);

        // then
        expect(last(messages, 'header')?.header.problem)
            .toBe('The runs in /runs/memory-model cannot be read: EACCES: permission denied');
        host.dispose();
    });

    test('an iteration that cannot be read for a tab shows why in the head', async () => {
        // given
        const access = memoryFolderOf('statistics-output');
        const { host, messages } = viewOf(access, '/runs/memory-model');
        host.receive({ type: 'ready' });
        await settle(host);
        access.failures.set('/runs/memory-model/iteration-10.json', new Error('EACCES: permission denied'));

        // when
        host.receive({ type: 'tab', tab: 'population' });
        await settle(host);

        // then
        expect(last(messages, 'header')?.header.problem)
            .toBe('The runs in /runs/memory-model cannot be read: EACCES: permission denied');
        host.dispose();
    });
});

describe('given an OL file whose name holds characters of URIs and of glob patterns', () => {
    test('the view reads its run through the encoded name', async () => {
        // given
        const folder = `/output/${encodeURIComponent('50% #1 (a) [b]{c,d}')}/memory-model`;
        const { host, messages } = viewOf(memoryFolderOf('statistics-output', folder.replace(/\/memory-model$/, '')),
                                          folder);

        // when
        host.receive({ type: 'ready' });
        await settle(host);

        // then
        expect(last(messages, 'header')?.header).toMatchObject({ folder, state: 'finished', iterations: 11 });
        host.dispose();
    });
});

describe('given an evaluation setup', () => {
    test('the view follows the newest run until the user chooses one', async () => {
        // given
        const access = memoryFolderOf('hill-climbing-evaluation-targets');
        const memoryModel = '/runs/memory-model';
        const { host, messages } = viewOf(access, memoryModel);
        host.receive({ type: 'ready' });
        await settle(host);
        const first = last(messages, 'header')?.header;

        // when
        host.receive({ type: 'run', run: 'target-0/repetition-0' });
        const text = fixtureFiles('statistics-output').get('memory-model/execution-information.json') ?? '';
        access.write(`${memoryModel}/target-2/repetition-0/execution-information.json`, text);
        await settle(host);

        // then
        expect(first).toMatchObject({ runs: ['target-0/repetition-0', 'target-1/repetition-0'],
                                      run: 'target-1/repetition-0' });
        expect(last(messages, 'header')?.header)
            .toMatchObject({ run: 'target-0/repetition-0', state: 'finished' });
        expect(last(messages, 'header')?.header.runs).toHaveLength(3);
        host.dispose();
    });

    test('the webview can only choose a run of the folder', async () => {
        // given
        const { host, messages } = viewOf(memoryFolderOf('hill-climbing-evaluation-targets'), '/runs/memory-model');
        host.receive({ type: 'ready' });
        await settle(host);

        // when
        host.receive({ type: 'run', run: '../../elsewhere' });
        await settle(host);

        // then
        expect(last(messages, 'header')?.header.run).toBe('target-1/repetition-0');
        expect(host.snapshot().run).toBe('target-1/repetition-0');
        host.dispose();
    });

    test('a view opened on a repetition shows it', async () => {
        // given
        const { host, messages } = viewOf(memoryFolderOf('hill-climbing-evaluation-targets'), '/runs/memory-model',
                                          'target-0/repetition-0');

        // when
        host.receive({ type: 'ready' });
        await settle(host);

        // then
        expect(last(messages, 'header')?.header.run).toBe('target-0/repetition-0');
        host.dispose();
    });
});

describe('given the states of a run', () => {
    test('the end of the process and the end in the memory model give the six states', () => {
        // when
        const states = [
            runStateOf({ kind: 'running' }, false),
            runStateOf({ kind: 'ended', code: 0, stopped: false }, true),
            runStateOf({ kind: 'ended', code: undefined, stopped: true }, false),
            runStateOf({ kind: 'ended', code: 1, stopped: false }, false),
            runStateOf({ kind: 'ended', code: 0, stopped: false }, false),
            runStateOf(undefined, false),
            runStateOf(undefined, true),
            // an earlier repetition of a process that works on a later one did not finish
            runStateOf({ kind: 'running' }, false, false)
        ];

        // then
        expect(states).toEqual(['running', 'finished', 'stopped', 'failed', 'incomplete', 'unknown', 'finished',
                                'incomplete']);
    });
});

describe('given messages of a webview', () => {
    test('only the messages of the protocol are taken', () => {
        // when
        const tab = fromWebviewOf({ type: 'tab', tab: 'population' });
        const unknownTab = fromWebviewOf({ type: 'tab', tab: 'elsewhere' });
        const fraction = fromWebviewOf({ type: 'iteration', iteration: 2.5 });
        const newest = fromWebviewOf({ type: 'iteration', iteration: 'newest' });
        const text = fromWebviewOf('ready');

        // then
        expect(tab).toEqual({ type: 'tab', tab: 'population' });
        expect(unknownTab).toBeUndefined();
        expect(fraction).toBeUndefined();
        expect(newest).toEqual({ type: 'iteration', iteration: 'newest' });
        expect(text).toBeUndefined();
    });
});
