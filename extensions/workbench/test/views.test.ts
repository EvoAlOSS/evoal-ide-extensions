import { describe, expect, test } from 'vitest';

import { runStateOf } from '@evoal/run-views';

import {
    endedProcessOf,
    isNewRun,
    MEMORY_MODEL_HINT,
    memoryModelFolderOf,
    memoryModelHintOf,
    type RunOutcome,
    RunWatchState,
    watchedRunOf
} from '../src/views/run-watch.ts';
import { asksForRuns, runChoicesOf } from '../src/views/run-choice.ts';
import { contentSecurityPolicyOf, restoredFolderOf, webviewHtmlOf } from '../src/views/webview-html.ts';

/** A run that ended by itself with 0. */
const SUCCEEDED: RunOutcome = { code: 0, stopped: false };

/** A run that the user stopped. */
const STOPPED: RunOutcome = { code: undefined, stopped: true };

describe('given a task that runs a file', () => {
    test('an .ol file with an output folder has its memory model in a folder of its name there', () => {
        // when
        const run = watchedRunOf('/work/coffee/coffee.ol', '/work/coffee/output');

        // then
        expect(run).toEqual({ file: '/work/coffee/coffee.ol', output: '/work/coffee/output' });
        expect(run === undefined ? undefined : memoryModelFolderOf(run))
            .toBe('/work/coffee/output/coffee/memory-model');
    });

    test('the extension .ol counts in any case, as EvoAl strips it, and Windows paths keep their separator', () => {
        // when
        const run = watchedRunOf('C:\\work\\Coffee.OL', 'C:\\work\\output\\');

        // then
        expect(run === undefined ? undefined : memoryModelFolderOf(run))
            .toBe('C:\\work\\output\\Coffee\\memory-model');
    });

    test('an .mll file and an .ol file without output folder are not watched', () => {
        // when
        const model = watchedRunOf('/work/model.mll', '/work/output');
        const withoutOutput = watchedRunOf('/work/coffee.ol', undefined);

        // then
        expect(model).toBeUndefined();
        expect(withoutOutput).toBeUndefined();
    });

    test('a description is new if it did not exist before the task or its time changed, by the file system', () => {
        // given
        const before = 1_767_225_600_000;

        // when
        const unchanged = isNewRun(before, before);
        const changed = isNewRun(before, before - 3_600_000);
        const created = isNewRun(undefined, before);
        const deleted = isNewRun(before, undefined);

        // then: a time of a container that runs behind counts as well
        expect(unchanged).toBe(false);
        expect(changed).toBe(true);
        expect(created).toBe(true);
        expect(deleted).toBe(false);
    });
});

describe('given the watch of a run of a task', () => {
    test('a new memory model opens the view of the working run, and the end of the task ends it', () => {
        // given
        const state = new RunWatchState();

        // when
        const seen = state.newRunSeen();
        const seenAgain = state.newRunSeen();
        state.taskEnded(SUCCEEDED);
        const end = state.lastLook(false);

        // then
        expect(seen).toEqual({ process: { kind: 'running' }, opens: true });
        expect(seenAgain).toBeUndefined();
        expect(end).toEqual({ process: endedProcessOf(SUCCEEDED), opens: false });
        expect(state.appeared).toBe(true);
    });

    test('a memory model that only the last look finds opens the view of the ended run', () => {
        // given
        const state = new RunWatchState();

        // when
        state.taskEnded(STOPPED);
        const end = state.lastLook(true);
        const lateEvent = state.newRunSeen();

        // then
        expect(end).toEqual({ process: endedProcessOf(STOPPED), opens: true });
        expect(lateEvent).toBeUndefined();
        expect(state.appeared).toBe(true);
    });

    test('a look that ends after the end of the task shows the ended run, not a working one', () => {
        // given
        const state = new RunWatchState();
        state.taskEnded(SUCCEEDED);

        // when
        const seen = state.newRunSeen();
        const end = state.lastLook(false);

        // then
        expect(seen).toEqual({ process: endedProcessOf(SUCCEEDED), opens: true });
        expect(end).toEqual({ process: endedProcessOf(SUCCEEDED), opens: false });
    });

    test('a run without a new memory model changes no view, so that no older run is shown as this one', () => {
        // given
        const state = new RunWatchState();
        state.taskEnded(SUCCEEDED);

        // when
        const end = state.lastLook(false);

        // then
        expect(end).toBeUndefined();
        expect(state.appeared).toBe(false);
    });
});

describe('given a folder for "Open Run"', () => {
    test('a folder with one run opens it without asking, also a folder with a single repetition', () => {
        // given
        const run = 'file:///work/output/search/memory-model';
        const repetition = 'file:///work/output/eval/memory-model/repetition-0';

        // when
        const single = runChoicesOf(run, [run]);
        const evaluation = runChoicesOf('file:///work/output/eval', [repetition]);

        // then
        expect(single).toEqual([{ folder: run, label: 'memory-model', runs: 1 }]);
        expect(asksForRuns(single)).toBe(false);
        expect(evaluation).toEqual([{ folder: 'file:///work/output/eval/memory-model', label: 'memory-model', runs: 1,
                                      run: 'repetition-0' }]);
        expect(asksForRuns(evaluation)).toBe(false);
    });

    test('a folder with several panels asks, labelled by their folders relative to it and decoded', () => {
        // given
        const output = 'file:///work/output';
        const odd = `${output}/${encodeURIComponent('odd [1]{a,b} #2 50%')}/memory-model`;
        const runs = [odd, `${output}/eval/memory-model/target-0/repetition-0`,
                      `${output}/eval/memory-model/target-1/repetition-0`, `${output}/search/memory-model`];

        // when
        const choices = runChoicesOf(output, runs);

        // then: the repetitions of an evaluation are one panel
        expect(asksForRuns(choices)).toBe(true);
        expect(choices.map(choice => [choice.label, choice.runs])).toEqual([
            ['odd [1]{a,b} #2 50%/memory-model', 1],
            ['eval/memory-model', 2],
            ['search/memory-model', 1]
        ]);
        expect(choices[0].folder).toBe(odd);
    });
});

describe('given the end of a run', () => {
    test('a run that ended with 0 without a new memory model gets the hint, every other end none', () => {
        // when
        const hints = [
            memoryModelHintOf(SUCCEEDED, false),
            memoryModelHintOf(SUCCEEDED, true),
            memoryModelHintOf({ code: 1, stopped: false }, false),
            memoryModelHintOf(STOPPED, false)
        ];

        // then
        expect(hints).toEqual([MEMORY_MODEL_HINT, undefined, undefined, undefined]);
    });

    test('the end of the process becomes the state of its view', () => {
        // given
        const state = (code: number | undefined, stopped: boolean, finished: boolean): string =>
            runStateOf(endedProcessOf({ code, stopped }), finished);

        // when
        const states = [state(0, false, true), state(0, false, false), state(undefined, true, false),
                        state(1, false, false)];

        // then
        expect(states).toEqual(['finished', 'incomplete', 'stopped', 'failed']);
    });
});

describe('given the page of the webview', () => {
    test('its policy allows no remote resources, scripts only with the nonce, no inline styles and no eval', () => {
        // when
        const policy = contentSecurityPolicyOf('https://file+.vscode-resource.vscode-cdn.net', 'bm9uY2U=');

        // then
        expect(policy).toBe("default-src 'none'; img-src https://file+.vscode-resource.vscode-cdn.net data:;"
                            + ' style-src https://file+.vscode-resource.vscode-cdn.net;'
                            + " font-src https://file+.vscode-resource.vscode-cdn.net; script-src 'nonce-bm9uY2U='");
        expect(policy).not.toMatch(/unsafe-inline|unsafe-eval/);
    });

    test('the page loads only the script with the nonce, and the title is escaped', () => {
        // when
        const html = webviewHtmlOf('Run <a&b>', 'https://x/main.js', 'https://x', 'bm9uY2U=');

        // then
        expect(html).toContain('<script nonce="bm9uY2U=" src="https://x/main.js"></script>');
        expect(html).toContain('<title>Run &lt;a&amp;b&gt;</title>');
        expect(html.match(/<script/g)).toHaveLength(1);
    });

    test('the folder of a view is restored from the state of the webview', () => {
        // when
        const folder = restoredFolderOf({ folder: 'file:///work/output/coffee/memory-model' });
        const missing = restoredFolderOf(undefined);
        const wrong = restoredFolderOf({ folder: 3 });

        // then
        expect(folder).toBe('file:///work/output/coffee/memory-model');
        expect(missing).toBeUndefined();
        expect(wrong).toBeUndefined();
    });
});
