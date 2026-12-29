/**
 * The contents of the four tabs of the view of a run, each drawn from the view model that the host sent.
 */
import { html, nothing, type TemplateResult } from 'lit';

import type { BrowserView, IndividualLink, ValueNode } from '../browser-model.js';
import type { CorrelationView } from '../correlation-model.js';
import type { PopulationView } from '../population-model.js';
import type { ProgressView } from '../progress-model.js';
import type { FromWebview, RunHeader } from '../protocol.js';

/** Sends a message to the host. */
export type Post = (message: FromWebview) => void;

/**
 * @returns The value of the element of a change event, e.g. of a select.
 */
function valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
}

/**
 * @returns The progress tab: the choice of the x-axis and of the values, the progress against the plan, a
 *   chart per component and the metric curves.
 */
export function progressTab(view: ProgressView | undefined, post: Post): TemplateResult {
    if(view === undefined) {
        return html`<p>The run has not started yet.</p>`;
    }

    const options = (xAxis: string, values: string): void => post({
        type: 'progress-options',
        xAxis,
        values: values === 'fitness' ? 'fitness' : 'objective'
    });
    const elapsed = view.elapsed === undefined ? nothing
        : html`<span>Elapsed: ${(view.elapsed / 1000).toFixed(1)} s</span>`;
    const onXAxis = (event: Event): void => {
        options(valueOf(event), view.values);
    };
    const onValues = (event: Event): void => {
        options(view.xAxis, valueOf(event));
    };

    return html`
        <div class="toolbar">
            <label>X-axis
                <vscode-single-select .value=${view.xAxis} @change=${onXAxis}>
                    ${view.xAxes.map(axis => html`<vscode-option value=${axis.id}>${axis.name}</vscode-option>`)}
                </vscode-single-select>
            </label>
            ${view.hasObjectives ? html`<label>Values
                <vscode-single-select .value=${view.values} @change=${onValues}>
                    <vscode-option value="objective">Objectives</vscode-option>
                    <vscode-option value="fitness">Fitness (minimised)</vscode-option>
                </vscode-single-select>
            </label>` : nothing}
            ${elapsed}
        </div>
        ${view.budgets.map(budget => html`
            <div class="budget">
                <span>
                    ${budget.label}: ${budget.used} of ${budget.budget} (${Math.round(budget.fraction * 100)} %)
                </span>
                <vscode-progress-bar .value=${Math.min(budget.fraction, 1) * 100} max="100"></vscode-progress-bar>
            </div>`)}
        ${view.components.map(chart => html`<evoal-chart .description=${chart}></evoal-chart>`)}
        ${view.metrics.length === 0 ? nothing : html`<h2>Metrics</h2>`}
        ${view.metrics.map(chart => html`<evoal-chart .description=${chart}></evoal-chart>`)}
    `;
}

/**
 * @returns The slider over the iterations, which follows the newest one while it is at the end.
 */
export function iterationSlider(header: RunHeader, post: Post): TemplateResult {
    if(header.iterations === 0) {
        return html`<p>The run has no iteration yet.</p>`;
    }

    const last = header.iterations - 1;
    const chosen = header.iteration ?? last;
    const choose = (event: Event): void => {
        const number = Number(valueOf(event));
        post({ type: 'iteration', iteration: number >= last ? 'newest' : number });
    };

    return html`
        <div class="toolbar">
            <label>Iteration ${chosen}${header.followsNewest ? ' (newest)' : ''}
                <input type="range" min="0" max=${last} .value=${String(chosen)} @change=${choose}>
            </label>
        </div>`;
}

/**
 * @returns The population tab: the choice of the two dimensions and the scatter plot.
 */
export function populationTab(header: RunHeader, view: PopulationView | undefined, post: Post): TemplateResult {
    const slider = iterationSlider(header, post);
    if(view === undefined) {
        return slider;
    }

    const axes = (x: string, y: string): void => post({ type: 'axes', x, y });
    const select = (value: string | undefined, onChange: (value: string) => void) => html`
        <vscode-single-select .value=${value ?? ''} @change=${(event: Event) => onChange(valueOf(event))}>
            ${view.dimensions.map(dimension => html`
                <vscode-option value=${dimension.id}>${dimension.label}</vscode-option>`)}
        </vscode-single-select>`;

    return html`
        ${slider}
        ${view.dimensions.length < 2 ? nothing : html`<div class="toolbar">
            <label>X ${select(view.x, x => axes(x, view.y ?? x))}</label>
            <label>Y ${select(view.y, y => axes(view.x ?? y, y))}</label>
        </div>`}
        ${view.chart === undefined ? html`<p>${view.reason}</p>`
            : html`<evoal-chart .description=${view.chart}></evoal-chart>`}
    `;
}

/**
 * @returns The correlation tab: the heatmaps of the correlation and the covariance.
 */
export function correlationTab(header: RunHeader, view: CorrelationView | undefined, post: Post): TemplateResult {
    const slider = iterationSlider(header, post);
    if(view === undefined) {
        return slider;
    }

    return html`
        ${slider}
        ${view.reason === undefined ? nothing : html`<p>${view.reason}</p>`}
        ${view.charts.map(chart => html`<evoal-chart class="square" .description=${chart}></evoal-chart>`)}
    `;
}

/**
 * @returns The memory model tab: the ranks and individuals of the iteration as a tree, and the details of the
 *   chosen individual with links to the individuals of its relationships.
 */
export function memoryModelTab(header: RunHeader, view: BrowserView | undefined, post: Post): TemplateResult {
    const slider = iterationSlider(header, post);
    if(view === undefined) {
        return slider;
    }

    const select = (event: Event): void => {
        const items = (event as CustomEvent<{ selectedItems: HTMLElement[] }>).detail.selectedItems;
        const id = Number(items[0]?.dataset.id);
        if(Number.isInteger(id)) {
            post({ type: 'individual', id, iteration: view.iteration });
        }
    };
    const item = (entry: { id: number, label: string }) => html`
        <vscode-tree-item data-id=${entry.id} .selected=${entry.id === view.selected?.id}>
            ${entry.label}
        </vscode-tree-item>`;

    return html`
        ${slider}
        <div class="browser">
            <vscode-tree @vsc-tree-select=${select}>
                ${view.ranks.map((rank, index) => html`
                    <vscode-tree-item branch ?open=${index === 0}>Rank ${rank.number} (${rank.members.length})
                        ${rank.members.map(item)}
                    </vscode-tree-item>`)}
                ${view.others.length === 0 ? nothing : html`
                    <vscode-tree-item branch>Other individuals (${view.others.length})
                        ${view.others.map(item)}
                    </vscode-tree-item>`}
            </vscode-tree>
            <div class="details">${details(view, post)}</div>
        </div>
        ${view.steps.length === 0 ? nothing : html`
            <h2>Steps</h2>
            <ol>${view.steps.map(step => {
                const ids = step.individuals ?? step.ranks?.flatMap(rank => rank.members) ?? [];
                const links = ids.map(id => link({ id, iteration: view.iteration }, post));
                return html`<li>${step.description}: ${links}</li>`;
            })}
            </ol>`}
    `;
}

/**
 * @returns The details of the chosen individual.
 */
function details(view: BrowserView, post: Post): TemplateResult {
    const selected = view.selected;
    if(selected === undefined) {
        return html`<p>Iteration ${view.iteration} has no individuals.</p>`;
    }

    const best = view.bestSoFar === selected.id ? ', the best so far' : '';
    const rank = selected.rank === undefined ? 'no member' : `rank ${selected.rank}`;
    const section = (title: string, nodes: readonly ValueNode[]) => nodes.length === 0 ? nothing
        : html`<h3>${title}</h3><ul class="values">${nodes.map(valueNode)}</ul>`;

    return html`
        <h2>Individual ${selected.id} (${rank}${best})</h2>
        ${section('Input', selected.input)}
        ${section('Output', selected.output)}
        ${section('Fitness', selected.fitness)}
        ${section('Properties', selected.properties)}
        ${selected.texts.map(text => html`<h3>Text of ${text.name}</h3><pre>${text.text}</pre>`)}
        ${selected.relationships.length === 0 ? nothing : html`<h3>Relationships</h3>
            <ul>${selected.relationships.map(relationship => html`<li>
                ${relationship.kind}: ${relationship.targets.map(target => link(target, post))}
                ${relationship.partner === undefined ? nothing : html`, partner ${link(relationship.partner, post)}`}
                ${relationship.properties.length === 0 ? nothing
                    : html`<ul class="values">${relationship.properties.map(valueNode)}</ul>`}
            </li>`)}</ul>`}
    `;
}

/**
 * @returns A node of a value, a model object or an array with its children.
 */
function valueNode(node: ValueNode): TemplateResult {
    if(node.children === undefined) {
        return html`<li><span class="name">${node.label}</span> ${node.value ?? ''}</li>`;
    }

    return html`<li>
        <details open>
            <summary>${node.label}</summary>
            <ul class="values">${node.children.map(valueNode)}</ul>
        </details>
    </li>`;
}

/**
 * @returns A link to an individual, which shows it in its iteration, or its id if no iteration contains it.
 */
function link(target: IndividualLink, post: Post): TemplateResult {
    const iteration = target.iteration;
    if(iteration === undefined) {
        return html`<span class="id">#${target.id}</span> `;
    }

    return html`<button class="link" title="Iteration ${iteration}"
                        @click=${() => post({ type: 'individual', id: target.id, iteration })}>#${target.id}</button> `;
}
