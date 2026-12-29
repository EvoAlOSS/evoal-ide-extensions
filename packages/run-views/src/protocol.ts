/**
 * The messages between the host of a view of a run, e.g. the extension host of VS Code, and its webview. The
 *   host reads the run and computes the view models, and sends the webview only what its tab shows.
 */
import type { BrowserView } from './browser-model.js';
import type { CorrelationView } from './correlation-model.js';
import type { PopulationView } from './population-model.js';
import type { ProgressView, ValueMode } from './progress-model.js';
import type { RunState } from './run-state.js';

/** The tabs of the view of a run. */
export const TABS = ['progress', 'population', 'correlation', 'memory-model'] as const;

export type TabId = (typeof TABS)[number];

/**
 * What the head of the view shows: the run, its state and how far it has been read.
 */
export interface RunHeader {
    /** The folder of the view as the user knows it, e.g. a path. */
    readonly title: string;
    /** The folder of the view as the host finds it again after a reload. */
    readonly folder: string;
    /** The runs of an evaluation setup, by their folders relative to the folder of the view. */
    readonly runs: readonly string[];
    /** The shown run, `''` if the folder of the view is the run folder. */
    readonly run: string;
    readonly tab: TabId;
    readonly state: RunState;
    readonly status: string;
    /** The number of iterations read. */
    readonly iterations: number;
    /** The chosen iteration of the population, correlation and memory model tabs. */
    readonly iteration?: number;
    /** Whether these tabs follow the newest iteration. */
    readonly followsNewest: boolean;
    /** How many of the iteration files are read, while the host reads them. */
    readonly reading?: { readonly read: number, readonly total: number };
    /** Why the run cannot be shown. */
    readonly problem?: string;
}

/**
 * A message of the host to the webview.
 */
export type ToWebview =
    | { readonly type: 'header', readonly header: RunHeader }
    | { readonly type: 'progress', readonly view: ProgressView | undefined }
    | { readonly type: 'population', readonly view: PopulationView | undefined }
    | { readonly type: 'correlation', readonly view: CorrelationView | undefined }
    | { readonly type: 'memory-model', readonly view: BrowserView | undefined };

/**
 * A message of the webview to the host.
 *
 * - `ready`: the webview has loaded and needs everything, also after it was hidden and shown again.
 * - `tab`, `run`, `progress-options`, `iteration`, `axes`, `individual`: the user chose something.
 * - `rendered`: the webview has drawn a tab.
 * - `problem`: something went wrong in the webview, e.g. a violation of its content security policy.
 */
export type FromWebview =
    | { readonly type: 'ready' }
    | { readonly type: 'tab', readonly tab: TabId }
    | { readonly type: 'run', readonly run: string }
    | { readonly type: 'progress-options', readonly xAxis: string, readonly values: ValueMode }
    | { readonly type: 'iteration', readonly iteration: number | 'newest' }
    | { readonly type: 'axes', readonly x: string, readonly y: string }
    | { readonly type: 'individual', readonly id: number, readonly iteration: number }
    | { readonly type: 'rendered', readonly tab: TabId }
    | { readonly type: 'problem', readonly text: string };

/**
 * Checks a message of the webview, which the host must not trust blindly.
 *
 * @returns The message, or `undefined` if it is none of the protocol.
 */
export function fromWebviewOf(message: unknown): FromWebview | undefined {
    if(typeof message !== 'object' || message === null || !('type' in message)) {
        return undefined;
    }

    const fields = message as Record<string, unknown>;
    const text = (name: string): boolean => typeof fields[name] === 'string';
    const integer = (name: string): boolean => Number.isInteger(fields[name]);
    const tab = (): boolean => TABS.includes(fields.tab as TabId);
    switch(fields.type) {
        case 'ready':
            return { type: 'ready' };
        case 'tab':
        case 'rendered':
            return tab() ? { type: fields.type, tab: fields.tab as TabId } : undefined;
        case 'run':
            return text('run') ? { type: 'run', run: fields.run as string } : undefined;
        case 'progress-options':
            return text('xAxis') && (fields.values === 'objective' || fields.values === 'fitness')
                ? { type: 'progress-options', xAxis: fields.xAxis as string, values: fields.values } : undefined;
        case 'iteration':
            return integer('iteration') || fields.iteration === 'newest'
                ? { type: 'iteration', iteration: fields.iteration as number | 'newest' } : undefined;
        case 'axes':
            return text('x') && text('y') ? { type: 'axes', x: fields.x as string, y: fields.y as string } : undefined;
        case 'individual':
            return integer('id') && integer('iteration')
                ? { type: 'individual', id: fields.id as number, iteration: fields.iteration as number } : undefined;
        case 'problem':
            return text('text') ? { type: 'problem', text: fields.text as string } : undefined;
        default:
            return undefined;
    }
}
