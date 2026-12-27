import { join } from 'node:path';

import { URI } from 'langium';
import * as vscode from 'vscode';
import {
    LanguageClient,
    State,
    TransportKind,
    type LanguageClientOptions,
    type ServerOptions
} from 'vscode-languageclient/node';

import { EvoalFileSystemProvider, SETTINGS } from '@evoal/language-node';
import {
    EXTENSION_IDS,
    LANGUAGE_IDS,
    LANGUAGES_API_VERSION,
    type EvoalLanguagesApi,
    type RunSettings,
    type RunSettingsProblem
} from '@evoal/languages-api';

import { runSettingsOf } from '../run-settings.js';
import { SHOW_WORKBENCH, showsWorkbenchHint, WORKBENCH_HINT, WORKBENCH_HINT_KEY } from '../workbench-hint.js';

/** The scheme of the URI of a file in a jar, as the language server sends it. */
const JAR_SCHEME = 'evoal-jar';

/** The name of the log channel of the language client. */
const LANGUAGE_CHANNEL = 'evoal-language';

let client: LanguageClient | undefined;

/** Ends when the language client has started or failed to start, also for each change of the workspace folders. */
let clientStarted: Promise<void> = Promise.resolve();

/**
 * Starts the extension. VS Code calls it when a file of EvoAl's languages opens, when a tab of a file
 *   in a jar is restored (`onFileSystem:evoal-jar`), and when EvoAl Workbench starts, which depends on
 *   it.
 *
 * @returns The API for the other extensions of EvoAl.
 */
export function activate(context: vscode.ExtensionContext): EvoalLanguagesApi {
    // first, since a restored tab of a file in a jar needs it at once
    registerJarContentProvider(context);
    startLanguageClient(context);
    void showWorkbenchHint(context);

    return { version: LANGUAGES_API_VERSION, runSettingsOf: runSettingsOfFile };
}

/**
 * Stops the language server. VS Code calls it when the extension stops.
 */
export async function deactivate(): Promise<void> {
    await clientStarted;
    await stopLanguageClient();
}

/**
 * Shows the files in jars, which the language server names, e.g. as the target of a definition.
 */
function registerJarContentProvider(context: vscode.ExtensionContext): void {
    const files = new EvoalFileSystemProvider();
    const contentOf = (uri: vscode.Uri): Promise<string> => {
        const text = uri.toString();
        const jarFile = URI.parse(text);

        return files.readFile(jarFile);
    };
    const provider: vscode.TextDocumentContentProvider = { provideTextDocumentContent: contentOf };
    const registration = vscode.workspace.registerTextDocumentContentProvider(JAR_SCHEME, provider);
    context.subscriptions.push(registration);
}

/**
 * Starts the language server. It asks the client for the settings of the search path itself, also
 *   when they change, but it does not notice a new or removed workspace folder, so it is started
 *   again then. A failed start goes into the log channel of the client and into a message.
 */
function startLanguageClient(context: vscode.ExtensionContext): void {
    const serverPath = join('out', 'language', 'main.cjs');
    const serverModule = context.asAbsolutePath(serverPath);
    const debugOptions = {
        execArgv: [
            '--nolazy',
            `--inspect${process.env.DEBUG_BREAK ? '-brk' : ''}=${process.env.DEBUG_SOCKET || '6009'}`
        ]
    };
    const serverOptions: ServerOptions = {
        run:   { module: serverModule, transport: TransportKind.ipc },
        debug: { module: serverModule, transport: TransportKind.ipc, options: debugOptions }
    };

    const outputChannel = vscode.window.createOutputChannel(LANGUAGE_CHANNEL, { log: true });
    const documentSelector = ['file', JAR_SCHEME].flatMap(scheme => LANGUAGE_IDS.map(language => ({ scheme, language })));
    const clientOptions: LanguageClientOptions = { documentSelector, outputChannel };

    // always a new client, since one whose start failed cannot start again
    const restart = async (): Promise<void> => {
        await stopLanguageClient();
        client = new LanguageClient(LANGUAGE_CHANNEL, LANGUAGE_CHANNEL, serverOptions, clientOptions);
        await client.start();
    };
    const reportFailure = (error: unknown): void => {
        outputChannel.error('The language client did not start.', error);
        void vscode.window.showErrorMessage(
            `The EvoAl editor did not start, so it checks no files. The output channel ${LANGUAGE_CHANNEL} says why.`);
    };
    clientStarted = restart().catch(reportFailure);

    const folderChanges = vscode.workspace.onDidChangeWorkspaceFolders(() => {
        clientStarted = clientStarted.then(restart).catch(reportFailure);
    });
    context.subscriptions.push(outputChannel, folderChanges);
}

/**
 * Stops the language server, if it runs, and its client for good. It never fails.
 */
async function stopLanguageClient(): Promise<void> {
    // a client starts a crashed server again, and it cannot be stopped before it has started
    while(client?.state === State.Starting) {
        await client.start().catch(() => undefined);
    }

    // it fails if the server does not run, but the client does not start it again then either
    await client?.dispose().catch(() => undefined);
}

/**
 * @param file A file on the disk.
 * @returns The run settings of the file with the settings that it has now, as the language server
 *   reads them, or why it has none.
 */
function runSettingsOfFile(file: vscode.Uri): RunSettings | RunSettingsProblem {
    const config = vscode.workspace.getConfiguration(undefined, file);
    const values = SETTINGS.map(setting => config.get(setting));
    const workspaceFolders = (vscode.workspace.workspaceFolders ?? []).filter(folder => folder.uri.scheme === 'file')
                                                                      .map(folder => folder.uri.fsPath);

    return runSettingsOf(values, workspaceFolders, file.fsPath);
}

/**
 * Says once that the run commands are in EvoAl Workbench, if it is not installed, and shows it in the
 *   Extensions view on request.
 */
async function showWorkbenchHint(context: vscode.ExtensionContext): Promise<void> {
    const workbench = vscode.extensions.getExtension(EXTENSION_IDS.workbench);
    const situation = {
        workbenchInstalled: workbench !== undefined,
        shownBefore: context.globalState.get<boolean>(WORKBENCH_HINT_KEY) === true
    };
    if(!showsWorkbenchHint(situation)) {
        return;
    }

    await context.globalState.update(WORKBENCH_HINT_KEY, true);
    const choice = await vscode.window.showInformationMessage(WORKBENCH_HINT, SHOW_WORKBENCH);
    if(choice === SHOW_WORKBENCH) {
        await vscode.commands.executeCommand('workbench.extensions.search', `@id:${EXTENSION_IDS.workbench}`);
    }
}
