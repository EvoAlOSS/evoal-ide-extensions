import * as vscode from 'vscode';

import { memoryModelHintOf, watchedRunOf } from '../views/run-watch.js';
import { planRun, STOPPED_BEFORE_START, type RunServices } from './run-plan.js';
import { startRun } from './run-process.js';

/** The exit code of a task whose run did not start, or which a signal stopped. */
const NOT_RUN = 1;

/** The character that Ctrl+C sends to the terminal. */
const CTRL_C = '\u0003';

/**
 * The terminal of a task of the type `evoal`: it checks the run, starts it and shows its output, and
 *   stops it when the task is terminated, the terminal closed or Ctrl+C typed. A problem that keeps the
 *   run from starting is written into the terminal and shown as a message. A stop during the checks ends
 *   the task at once. The views watch the memory model of a run of an `.ol` file and get the end of its
 *   process, and a run that ends with 0 without a new memory model gets a hint how to write one.
 */
export class RunTerminal implements vscode.Pseudoterminal {
    private readonly writes = new vscode.EventEmitter<string>();
    private readonly closes = new vscode.EventEmitter<number>();
    private readonly stopped = new AbortController();
    /** Whether the run has started, after which the run itself reports a stop. */
    private started = false;
    private ended = false;

    readonly onDidWrite = this.writes.event;
    readonly onDidClose = this.closes.event;

    /**
     * @param definition The task, with its variables resolved.
     * @param workspaceFolder The workspace folder of the task, if it has one.
     * @param services What the run needs from VS Code and EvoAl Languages.
     * @param settings The settings from which a command took properties of its task, by property, for the
     *   messages.
     */
    constructor(private readonly definition: Readonly<Record<string, unknown>>,
                private readonly workspaceFolder: string | undefined,
                private readonly services: RunServices,
                private readonly settings: ReadonlyMap<string, string> = new Map()) {
    }

    open(): void {
        void this.run();
    }

    close(): void {
        this.stop();
    }

    handleInput(data: string): void {
        if(data === CTRL_C) {
            this.stop();
        }
    }

    /**
     * Stops the run, or ends the task at once during the checks, which then neither save nor create
     *   anything.
     */
    private stop(): void {
        this.stopped.abort();
        if(!this.started) {
            this.write(`${STOPPED_BEFORE_START}\n`);
            this.end(NOT_RUN);
        }
    }

    private async run(): Promise<void> {
        try {
            this.write('Checking the installation and the task …\n');
            const plan = await planRun(this.definition, this.workspaceFolder, this.services, this.stopped.signal,
                                       this.settings);
            if(this.ended) {
                // stopped during the checks, which the terminal has said
                return;
            }

            if('problem' in plan) {
                this.write(`${plan.problem}\n`);
                void vscode.window.showErrorMessage(plan.problem);
                this.end(NOT_RUN);
                return;
            }

            const watched = watchedRunOf(plan.file, plan.output);
            const watch = watched === undefined ? undefined : await this.services.watchRun?.(watched);
            if(this.ended) {
                // stopped while the watch noted the runs that are there, which the terminal has said
                await watch?.ended({ code: undefined, stopped: true });
                return;
            }

            this.started = true;
            const report = (text: string): void => this.write(text);
            const code = await startRun(plan.launch, plan.request, report, this.stopped.signal);
            const outcome = { code, stopped: this.stopped.signal.aborted };
            const appeared = await watch?.ended(outcome);
            const hint = appeared === undefined ? undefined : memoryModelHintOf(outcome, appeared);
            if(hint !== undefined) {
                this.write(`${hint}\n`);
            }

            this.end(code ?? NOT_RUN);
        } catch(error) {
            if(this.ended) {
                // stopped during the checks, which the terminal has said
                return;
            }

            const reason = error instanceof Error ? error.message : String(error);
            const message = `The run cannot be started: ${reason}`;
            this.write(`${message}\n`);
            void vscode.window.showErrorMessage(message);
            this.end(NOT_RUN);
        }
    }

    /**
     * Ends the task once with the exit code, and releases the events of the terminal.
     */
    private end(code: number): void {
        if(this.ended) {
            return;
        }

        this.ended = true;
        this.closes.fire(code);
        this.writes.dispose();
        this.closes.dispose();
    }

    /**
     * Writes the text with the line breaks of a terminal, until the task has ended.
     */
    private write(text: string): void {
        if(!this.ended) {
            const terminalText = text.replace(/\r?\n/g, '\r\n');
            this.writes.fire(terminalText);
        }
    }
}
