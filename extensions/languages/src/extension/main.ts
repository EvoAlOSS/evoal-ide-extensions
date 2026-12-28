import { join } from 'node:path';

import { URI } from 'langium';
import * as vscode from 'vscode';
import {
    CloseAction,
    ErrorAction,
    LanguageClient,
    State,
    TransportKind,
    type ErrorHandler,
    type LanguageClientOptions,
    type ServerOptions
} from 'vscode-languageclient/node';

import { LocalInstallation, type EvoalInstallation, type ServerLaunch } from '@evoal/installation';
import { EvoalFileSystemProvider, SETTINGS } from '@evoal/language-node';
import {
    EXTENSION_IDS,
    LANGUAGE_IDS,
    LANGUAGES_API_VERSION,
    type EvoalLanguagesApi,
    type RunInstallation,
    type RunSettings,
    type RunSettingsProblem
} from '@evoal/languages-api';

import {
    bundledServerMessageOf,
    failedStartOf,
    isSameServer,
    logLineOf,
    OPEN_SETTINGS,
    serverOf,
    SHOWN_REASONS_KEY,
    type ServerChoice
} from '../language-server-choice.js';
import { homeOf, runSettingsOf } from '../run-settings.js';
import { SHOW_WORKBENCH, showsWorkbenchHint, WORKBENCH_HINT, WORKBENCH_HINT_KEY } from '../workbench-hint.js';

/** The scheme of the URI of a file in a jar, as the language server sends it. */
const JAR_SCHEME = 'evoal-jar';

/** The name of the log channel of the language client. */
const LANGUAGE_CHANNEL = 'evoal-language';

/** The setting of the installation. */
const HOME_SETTING = 'evoal.home';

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

    return { version: LANGUAGES_API_VERSION, runSettingsOf: runSettingsOfFile, installationProblemOf };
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
 * Starts the language server of the installation in `evoal.home` with its Node.js, or the bundled one
 *   if the installation has none that can start, and says why. The server asks the client for the
 *   settings of the search path itself, also when they change, but it does not notice a new or
 *   removed workspace folder, so it is started again then, and also when `evoal.home` names another
 *   server. A failed start goes into the log channel of the client and into a message.
 */
function startLanguageClient(context: vscode.ExtensionContext): void {
    const outputChannel = vscode.window.createOutputChannel(LANGUAGE_CHANNEL, { log: true });
    const documentSelector = ['file', JAR_SCHEME].flatMap(scheme => LANGUAGE_IDS.map(language => ({ scheme, language })));
    let current: ServerChoice | undefined;

    // always a new client, since one whose start failed cannot start again
    const startServer = async (choice: ServerChoice): Promise<void> => {
        await stopLanguageClient();
        current = choice;
        outputChannel.info(logLineOf(choice));
        const serverOptions = serverOptionsOf(context, choice);
        const startup = { done: false };
        const clientOptions: LanguageClientOptions = {
            documentSelector,
            outputChannel,
            // a failed start of the installation's server falls back to the bundled one, which says why
            initializationFailedHandler: error => {
                outputChannel.error('The language server did not initialise.', error);
                return false;
            },
            errorHandler: startupErrorHandlerOf(() => client, startup)
        };
        client = new LanguageClient(LANGUAGE_CHANNEL, LANGUAGE_CHANNEL, serverOptions, clientOptions);
        await client.start();
        startup.done = true;
    };
    const tell = (reason: string): void => {
        tellAboutBundledServer(context, reason).catch((error: unknown) => {
            outputChannel.error('The message about the language server failed.', error);
        });
    };
    const startWith = async (choice: ServerChoice): Promise<void> => {
        try {
            await startServer(choice);
        } catch(error) {
            if(choice.source !== 'installation') {
                throw error;
            }

            outputChannel.error(`The language server of ${choice.installation} did not start.`, error);
            await startServer(failedStartOf(choice.installation, error));
        }

        if(current?.source === 'bundled') {
            tell(current.reason);
        }
    };
    const restart = async (): Promise<void> => {
        const choice = await serverOf(installationOfSettings());
        await startWith(choice);
    };
    const restartIfOtherServer = async (): Promise<void> => {
        const choice = await serverOf(installationOfSettings());
        if(current === undefined || !isSameServer(current, choice)) {
            await startWith(choice);
            return;
        }

        // the same bundled server for another reason, e.g. another folder that is no installation
        const isOtherReason = choice.source === 'bundled' && current.source === 'bundled'
                              && choice.reason !== current.reason;
        if(isOtherReason) {
            current = choice;
            outputChannel.info(logLineOf(choice));
            tell(choice.reason);
        }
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
    const settingChanges = vscode.workspace.onDidChangeConfiguration(event => {
        if(event.affectsConfiguration(HOME_SETTING)) {
            clientStarted = clientStarted.then(restartIfOtherServer).catch(reportFailure);
        }
    });
    context.subscriptions.push(outputChannel, folderChanges, settingChanges);
}

/**
 * The error handler of a client: while the server starts, the client neither starts a server that
 *   stopped again nor shows a message, since the failed start falls back to the bundled server. After
 *   the start, the client handles errors as it does by default.
 *
 * @param clientOf The client, once it exists.
 * @param startup Whether the start is done.
 */
function startupErrorHandlerOf(clientOf: () => LanguageClient | undefined,
                               startup: { readonly done: boolean }): ErrorHandler {
    let defaultHandler: ErrorHandler | undefined;
    const afterStart = (): ErrorHandler | undefined => {
        defaultHandler ??= clientOf()?.createDefaultErrorHandler();
        return startup.done ? defaultHandler : undefined;
    };

    return {
        error: (error, message, count) =>
            afterStart()?.error(error, message, count) ?? { action: ErrorAction.Shutdown, handled: true },
        closed: () => afterStart()?.closed() ?? { action: CloseAction.DoNotRestart, handled: true }
    };
}

/**
 * @returns The installation in `evoal.home` of the window, or why the setting names none.
 */
function installationOfSettings(): EvoalInstallation | RunSettingsProblem {
    const config = vscode.workspace.getConfiguration();
    const values = SETTINGS.map(setting => config.get(setting));
    const home = homeOf(values);

    return 'problem' in home ? home : new LocalInstallation(home.home);
}

/**
 * @returns The options of the language client that start the chosen server: the module of the
 *   installation with its Node.js, or the bundled module with the Node.js of VS Code, both through
 *   Node's ipc channel, with the inspector when the extension is debugged.
 */
function serverOptionsOf(context: vscode.ExtensionContext, choice: ServerChoice): ServerOptions {
    const debugOptions = {
        execArgv: [
            '--nolazy',
            `--inspect${process.env.DEBUG_BREAK ? '-brk' : ''}=${process.env.DEBUG_SOCKET || '6009'}`
        ]
    };
    if(choice.source === 'installation') {
        return serverOptionsOfLaunch(choice.launch, debugOptions);
    }

    const serverPath = join('out', 'language', 'main.cjs');
    const serverModule = context.asAbsolutePath(serverPath);
    return {
        run:   { module: serverModule, transport: TransportKind.ipc },
        debug: { module: serverModule, transport: TransportKind.ipc, options: debugOptions }
    };
}

/**
 * @returns The options of the language client for the launch of an installation's server.
 */
function serverOptionsOfLaunch(launch: ServerLaunch, debugOptions: { execArgv: string[] }): ServerOptions {
    if(launch.kind === 'executable') {
        const executable = { command: launch.command, args: [...launch.args], transport: TransportKind.stdio };
        return { run: executable, debug: executable };
    }

    const { module, runtime } = launch;
    return {
        run:   { module, runtime, transport: TransportKind.ipc },
        debug: { module, runtime, transport: TransportKind.ipc, options: debugOptions }
    };
}

/**
 * Says once per reason that the editor uses the bundled server, with a button that opens the setting.
 */
async function tellAboutBundledServer(context: vscode.ExtensionContext, reason: string): Promise<void> {
    const shownReasons = context.globalState.get<string[]>(SHOWN_REASONS_KEY) ?? [];
    const message = bundledServerMessageOf(reason, shownReasons);
    if(message === undefined) {
        return;
    }

    await context.globalState.update(SHOWN_REASONS_KEY, [...shownReasons, reason]);
    const choice = await vscode.window.showWarningMessage(message, OPEN_SETTINGS);
    if(choice === OPEN_SETTINGS) {
        await vscode.commands.executeCommand('workbench.action.openSettings', HOME_SETTING);
    }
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
 * @param installation The installation of the run settings of a file.
 * @returns What keeps a run with the installation from starting, or `undefined` if a run can start.
 */
async function installationProblemOf(installation: RunInstallation): Promise<string | undefined> {
    const local = new LocalInstallation(installation.home);
    return local.problemForRuns();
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
