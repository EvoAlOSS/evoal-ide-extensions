/**
 * `<evoal-run-view>`: the view of a run in the webview, with the head of the run and the tabs Progress,
 *   Population, Correlation and Memory model. It draws what the host sends and tells the host what the user
 *   chooses.
 */
import { css, html, LitElement, nothing, type PropertyValues } from 'lit';

import type { BrowserView } from '../browser-model.js';
import type { CorrelationView } from '../correlation-model.js';
import type { PopulationView } from '../population-model.js';
import type { ProgressView } from '../progress-model.js';
import { TABS, type RunHeader, type TabId, type ToWebview } from '../protocol.js';
import { correlationTab, memoryModelTab, populationTab, progressTab, type Post } from './tabs.js';

/** The titles of the tabs. */
const TAB_TITLES: Readonly<Record<TabId, string>> = {
    progress: 'Progress',
    population: 'Population',
    correlation: 'Correlation',
    'memory-model': 'Memory model'
};

/**
 * The view of a run.
 */
export class RunViewElement extends LitElement {
    static override properties = {
        header: { state: true },
        progress: { state: true },
        population: { state: true },
        correlation: { state: true },
        memoryModel: { state: true }
    };

    static override styles = css`
        :host {
            display: block;
            padding: 8px 16px;
            color: var(--vscode-foreground);
            font-family: var(--vscode-font-family);
        }
        header h1 { font-size: 1.2em; margin: 4px 0; word-break: break-all; }
        .status { display: flex; gap: 16px; flex-wrap: wrap; align-items: center; margin-bottom: 8px; }
        .problem { color: var(--vscode-errorForeground); }
        .toolbar { display: flex; gap: 16px; flex-wrap: wrap; align-items: center; margin: 8px 0; }
        .toolbar label { display: flex; gap: 8px; align-items: center; }
        .budget { margin: 8px 0; max-width: 480px; }
        h2 { font-size: 1.1em; margin: 16px 0 8px; }
        .browser { display: flex; gap: 16px; align-items: flex-start; }
        .browser vscode-tree { flex: 0 0 280px; max-height: 70vh; overflow: auto; }
        .details { flex: 1 1 auto; min-width: 0; }
        ul.values { list-style: none; padding-left: 16px; margin: 0; }
        .name { opacity: 0.8; }
        .name::after { content: ':'; }
        pre { white-space: pre-wrap; background: var(--vscode-textCodeBlock-background); padding: 8px; }
        button.link { background: none; border: none; padding: 0; color: var(--vscode-textLink-foreground);
                      cursor: pointer; font: inherit; text-decoration: underline; }
    `;

    declare header: RunHeader | undefined;
    declare progress: ProgressView | undefined;
    declare population: PopulationView | undefined;
    declare correlation: CorrelationView | undefined;
    declare memoryModel: BrowserView | undefined;
    /** The tab whose view has arrived, which is reported as drawn after the next update. */
    private arrived: TabId | undefined;

    /**
     * @param post Sends a message to the host.
     */
    constructor(private readonly post: Post) {
        super();
    }

    /**
     * Takes a message of the host.
     */
    receive(message: ToWebview): void {
        switch(message.type) {
            case 'header':
                this.header = message.header;
                return;
            case 'progress':
                this.progress = message.view;
                break;
            case 'population':
                this.population = message.view;
                break;
            case 'correlation':
                this.correlation = message.view;
                break;
            case 'memory-model':
                this.memoryModel = message.view;
                break;
        }

        this.arrived = message.type;
    }

    override render(): unknown {
        const header = this.header;
        if(header === undefined) {
            return html`<p>Reading the run …</p>`;
        }

        const selected = TABS.indexOf(header.tab);
        const choose = (event: Event): void => {
            const index = (event as CustomEvent<{ selectedIndex: number }>).detail.selectedIndex;
            const tab = TABS[index];
            if(tab !== undefined && tab !== header.tab) {
                this.post({ type: 'tab', tab });
            }
        };

        return html`
            <header>
                <h1>${header.title}</h1>
                <div class="status">
                    <span>${header.status}</span>
                    ${header.reading === undefined ? nothing
                        : html`<span>Reading iteration ${header.reading.read} of ${header.reading.total}</span>`}
                    ${header.runs.length > 1 ? this.runChoice(header) : nothing}
                </div>
                ${header.problem === undefined ? nothing : html`<p class="problem">${header.problem}</p>`}
            </header>
            <vscode-tabs selected-index=${selected} @vsc-tabs-select=${choose}>
                ${TABS.map(tab => html`
                    <vscode-tab-header slot="header">${TAB_TITLES[tab]}</vscode-tab-header>
                    <vscode-tab-panel>${tab === header.tab ? this.tabContent(header) : nothing}</vscode-tab-panel>`)}
            </vscode-tabs>
        `;
    }

    override updated(changed: PropertyValues): void {
        super.updated(changed);
        const arrived = this.arrived;
        if(arrived !== undefined && arrived === this.header?.tab) {
            this.arrived = undefined;
            this.post({ type: 'rendered', tab: arrived });
        }
    }

    /**
     * @returns The choice of the run of an evaluation setup.
     */
    private runChoice(header: RunHeader): unknown {
        const choose = (event: Event): void => {
            this.post({ type: 'run', run: (event.target as HTMLInputElement).value });
        };

        return html`<label>Run
            <vscode-single-select .value=${header.run} @change=${choose}>
                ${header.runs.map(run => html`<vscode-option value=${run}>${run}</vscode-option>`)}
            </vscode-single-select>
        </label>`;
    }

    private tabContent(header: RunHeader): unknown {
        switch(header.tab) {
            case 'progress':
                return progressTab(this.progress, this.post);
            case 'population':
                return populationTab(header, this.population, this.post);
            case 'correlation':
                return correlationTab(header, this.correlation, this.post);
            case 'memory-model':
                return memoryModelTab(header, this.memoryModel, this.post);
        }
    }
}
