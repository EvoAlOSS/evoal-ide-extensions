/**
 * The renderers of the views of a run, for the webview: Lit with VSCode Elements and ECharts. The webview
 *   gets its data from the host through the messages of `../protocol.ts`.
 */
import '@vscode-elements/elements/dist/vscode-option/index.js';
import '@vscode-elements/elements/dist/vscode-progress-bar/index.js';
import '@vscode-elements/elements/dist/vscode-single-select/index.js';
import '@vscode-elements/elements/dist/vscode-tab-header/index.js';
import '@vscode-elements/elements/dist/vscode-tab-panel/index.js';
import '@vscode-elements/elements/dist/vscode-tabs/index.js';
import '@vscode-elements/elements/dist/vscode-tree-item/index.js';
import '@vscode-elements/elements/dist/vscode-tree/index.js';

import type { FromWebview, ToWebview } from '../protocol.js';
import { ChartElement, followTheme } from './chart-element.js';
import { RunViewElement } from './run-view.js';

export { echartsOptionOf } from './echarts-option.js';
export { chartColoursOf, echartsThemeOf, type ChartColours } from './theme.js';

/**
 * What the webview needs of its host, as VS Code's `acquireVsCodeApi()` gives it.
 */
export interface WebviewHost {
    postMessage(message: FromWebview): void;
    getState(): unknown;
    setState(state: unknown): void;
}

/**
 * The state that the webview keeps for a reload of the window: the folder of the view.
 */
export interface RunViewState {
    readonly folder: string;
}

/**
 * Reports violations of the content security policy and errors to the host, before anything else runs.
 */
export function reportProblems(host: WebviewHost): void {
    document.addEventListener('securitypolicyviolation', event => {
        const blocked = event.blockedURI === '' ? 'inline' : event.blockedURI;
        const text = `The content security policy blocked ${blocked} (${event.violatedDirective}).`;
        host.postMessage({ type: 'problem', text });
    });
    window.addEventListener('error', event => {
        host.postMessage({ type: 'problem', text: `Error in the view: ${event.message}` });
    });
    window.addEventListener('unhandledrejection', event => {
        host.postMessage({ type: 'problem', text: `Error in the view: ${String(event.reason)}` });
    });
}

/**
 * Starts the view of a run in the element: it takes the messages of the host, keeps the folder of the view
 *   in the state of the webview and tells the host that it is ready.
 */
export function startRunView(host: WebviewHost, parent: HTMLElement): void {
    reportProblems(host);
    if(customElements.get('evoal-chart') === undefined) {
        customElements.define('evoal-chart', ChartElement);
        customElements.define('evoal-run-view', RunViewElement);
    }

    followTheme();
    const view = new RunViewElement(message => host.postMessage(message));
    parent.append(view);
    window.addEventListener('message', (event: MessageEvent<ToWebview>) => {
        const message = event.data;
        if(message.type === 'header') {
            const state: RunViewState = { folder: message.header.folder };
            host.setState(state);
        }

        view.receive(message);
    });
    host.postMessage({ type: 'ready' });
}
