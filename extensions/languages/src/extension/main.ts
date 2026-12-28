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
    type InitializeParams,
    type LanguageClientOptions,
    type Middleware,
    type ServerOptions
} from 'vscode-languageclient/node';

import { DockerInstallation, type EvoalInstallation, type ServerLaunch } from '@evoal/installation';
import { EvoalFileSystemProvider, jarEntryOf, SETTINGS } from '@evoal/language-node';
import {
    EXTENSION_IDS,
    LANGUAGE_IDS,
    LANGUAGES_API_VERSION,
    type EvoalLanguagesApi,
    type RunInstallation,
    type RunLaunch,
    type RunRequest,
    type RunSettings,
    type RunSettingsProblem
} from '@evoal/languages-api';

import { INSTALLATION_SETTINGS, valuesForImage } from '../installation-settings.js';
import {
    bundledServerMessageOf,
    failedStartOf,
    isSameServer,
    logLineOf,
    OPEN_SETTINGS,
    serverOf,
    SHOWN_REASONS_KEY,
    TRY_AGAIN,
    type BundledServer,
    type ServerChoice
} from '../language-server-choice.js';
import { runSettingsOf } from '../run-settings.js';
import { SHOW_WORKBENCH, showsWorkbenchHint, WORKBENCH_HINT, WORKBENCH_HINT_KEY } from '../workbench-hint.js';
import { installationSettingsOfFile, Installations, windowInstallationSettings } from './installations.js';

/** The scheme of the URI of a file in a jar, as the language server sends it. */
const JAR_SCHEME = 'evoal-jar';

/** The name of the log channel of the language client. */
const LANGUAGE_CHANNEL = 'evoal-language';

/** The setting of the installation in a folder. */
const HOME_SETTING = 'evoal.home';

/** The settings of the Docker image, as the settings editor finds them. */
const DOCKER_SETTINGS = 'evoal.docker';

/** The setting of the folders of the search path, which the container of an image mounts. */
const FOLDERS_SETTING = 'evoal.search-path.folders';

/**
 * A language client for a server whose system has other process ids, e.g. in a container. It sends no
 *   process id, since the server ends when it cannot find the process of the id.
 */
class ContainerLanguageClient extends LanguageClient {
    protected override fillInitializeParams(params: InitializeParams): void {
        super.fillInitializeParams(params);
        params.processId = null;
    }
}

let client: LanguageClient | undefined;

/** The installations of the window, created by {@link activate}. */
let installations: Installations | undefined;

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
    const outputChannel = vscode.window.createOutputChannel(LANGUAGE_CHANNEL, { log: true });
    const windowInstallations = new Installations(outputChannel);
    installations = windowInstallations;
    context.subscriptions.push(outputChannel);
    // first, since a restored tab of a file in a jar needs it at once
    registerJarContentProvider(context, windowInstallations);
    void windowInstallations.removeLeftovers().catch((error: unknown) => {
        outputChannel.warn('The containers that other windows left behind cannot be removed.', error);
    });
    startLanguageClient(context, outputChannel, windowInstallations);
    void showWorkbenchHint(context);

    return {
        version: LANGUAGES_API_VERSION,
        runSettingsOf: runSettingsOfFile,
        installationProblemOf: installation => installationProblemOf(windowInstallations, installation),
        runLaunchOf: (installation, run) => runLaunchOf(windowInstallations, installation, run)
    };
}

/**
 * Stops the language server and releases the installations, e.g. their containers. VS Code calls it
 *   when the extension stops.
 */
export async function deactivate(): Promise<void> {
    await clientStarted;
    await stopLanguageClient();
    await installations?.dispose();
}

/**
 * Shows the files in jars, which the language server names, e.g. as the target of a definition: through
 *   the installation of the editor, which reads those of an image in its container, or from the disk
 *   if it cannot read them, e.g. while the bundled server reads the jars of `evoal.home`. If neither
 *   can read a file, the error of the container is shown, e.g. a container that is gone.
 */
function registerJarContentProvider(context: vscode.ExtensionContext, windowInstallations: Installations): void {
    const files = new EvoalFileSystemProvider();
    const decoder = new TextDecoder();
    const contentOf = async (uri: vscode.Uri): Promise<string> => {
        const text = uri.toString();
        const jarFile = URI.parse(text);
        const entry = jarEntryOf(jarFile);
        const installation = windowInstallations.currentInstallation;
        let containerError: unknown;
        if(entry !== undefined && installation instanceof DockerInstallation) {
            try {
                const content = await installation.readJarEntry(entry.jar, entry.entry);
                return decoder.decode(content);
            } catch(error) {
                // a jar on the disk, which the bundled server names, is read below
                containerError = error;
            }
        }

        try {
            return await files.readFile(jarFile);
        } catch(diskError) {
            throw containerError ?? diskError;
        }
    };
    const provider: vscode.TextDocumentContentProvider = { provideTextDocumentContent: contentOf };
    const registration = vscode.workspace.registerTextDocumentContentProvider(JAR_SCHEME, provider);
    context.subscriptions.push(registration);
}

/**
 * Starts the language server of the installation, in `evoal.home` with its Node.js or in a container
 *   of the Docker image, or the bundled one if the installation has none that can start, and says why.
 *   The server asks the client for the settings of the search path itself, also when they change, but
 *   it does not notice a new or removed workspace folder, so it is started again then, and also when
 *   the settings name another server, e.g. another image or folders that its container does not mount.
 *   A failed start goes into the log channel of the client and into a message.
 */
function startLanguageClient(context: vscode.ExtensionContext,
                             outputChannel: vscode.LogOutputChannel,
                             windowInstallations: Installations): void {
    const documentSelector = ['file', JAR_SCHEME].flatMap(scheme => LANGUAGE_IDS.map(language => ({ scheme, language })));
    let current: ServerChoice | undefined;

    // always a new client, since one whose start failed cannot start again
    const startServer = async (choice: ServerChoice,
                               installation: EvoalInstallation | undefined): Promise<void> => {
        await stopLanguageClient();
        await windowInstallations.disposeRetired();
        current = choice;
        outputChannel.info(logLineOf(choice));
        const serverOptions = serverOptionsOf(context, choice);
        const startup = { done: false };
        const clientOptions: LanguageClientOptions = {
            documentSelector,
            outputChannel,
            middleware: await middlewareOf(choice, installation),
            // a failed start of the installation's server falls back to the bundled one, which says why
            initializationFailedHandler: error => {
                outputChannel.error('The language server did not initialise.', error);
                return false;
            },
            errorHandler: startupErrorHandlerOf(() => client, startup, () => tellAboutStop(choice))
        };
        const isInContainer = choice.source === 'installation' && choice.launch.kind === 'executable'
                              && choice.launch.otherProcessIds;
        client = isInContainer
                 ? new ContainerLanguageClient(LANGUAGE_CHANNEL, LANGUAGE_CHANNEL, serverOptions, clientOptions)
                 : new LanguageClient(LANGUAGE_CHANNEL, LANGUAGE_CHANNEL, serverOptions, clientOptions);
        await client.start();
        startup.done = true;
    };
    // forgets the installation only once no other start runs, since that start may be about to use it
    const forgetAndRestart = async (): Promise<void> => {
        windowInstallations.forget();
        await restart();
    };
    const retry = (): void => {
        clientStarted = clientStarted.then(forgetAndRestart).catch(reportFailure);
    };
    const tellAboutStop = (choice: ServerChoice): void => {
        const message = `The language server of ${serverNameOf(choice)} stopped, so the EvoAl editor checks no files.`
                        + ` The output channel ${LANGUAGE_CHANNEL} says why.`;
        void vscode.window.showErrorMessage(message, TRY_AGAIN).then(button => {
            if(button === TRY_AGAIN) {
                retry();
            }
        });
    };
    const tell = (choice: BundledServer): void => {
        tellAboutBundledServer(context, choice, retry).catch((error: unknown) => {
            outputChannel.error('The message about the language server failed.', error);
        });
    };
    const startWith = async (choice: ServerChoice, installation: EvoalInstallation | undefined): Promise<void> => {
        try {
            await startServer(choice, installation);
        } catch(error) {
            if(choice.source !== 'installation') {
                throw error;
            }

            outputChannel.error(`The language server of ${choice.installation} did not start.`, error);
            await startServer(failedStartOf(choice.installation, error), installation);
        }

        if(current?.source === 'bundled') {
            tell(current);
        }
    };
    const restart = async (): Promise<void> => {
        const installation = windowInstallations.installationOfSettings();
        const choice = await serverOf(installation);
        await startWith(choice, installationOrNone(installation));
    };
    const restartIfOtherServer = async (): Promise<void> => {
        const installation = windowInstallations.installationOfSettings();
        const choice = await serverOf(installation);
        if(current === undefined || !isSameServer(current, choice)) {
            await startWith(choice, installationOrNone(installation));
            return;
        }

        // the settings chose another installation, but the client keeps the server, e.g. the bundled one
        await windowInstallations.disposeRetired();

        // the same bundled server for another reason, e.g. another folder that is no installation
        const isOtherReason = choice.source === 'bundled' && current.source === 'bundled'
                              && choice.reason !== current.reason;
        if(isOtherReason) {
            current = choice;
            outputChannel.info(logLineOf(choice));
            tell(choice);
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
        const settings = [HOME_SETTING, FOLDERS_SETTING, ...INSTALLATION_SETTINGS];
        if(settings.some(setting => event.affectsConfiguration(setting))) {
            clientStarted = clientStarted.then(restartIfOtherServer).catch(reportFailure);
        }
    });
    const restartWithNewImage = async (): Promise<void> => {
        clientStarted = clientStarted.then(forgetAndRestart).catch(reportFailure);
        await clientStarted;
    };
    const chooseTag = vscode.commands.registerCommand('evoal.chooseDockerTag', () => windowInstallations.chooseTag());
    const updateImage = vscode.commands.registerCommand(
        'evoal.updateDockerImage', () => windowInstallations.updateImage(restartWithNewImage));
    const checkForNewerImage = (): Promise<void> =>
        windowInstallations.checkForNewerImage(context.globalState, restartWithNewImage);
    void clientStarted.then(checkForNewerImage)
                      .catch((error: unknown) => outputChannel.warn('The check for a newer image failed.', error));
    context.subscriptions.push(folderChanges, settingChanges, chooseTag, updateImage);
}

/**
 * @returns The installation, `undefined` for a problem of the settings.
 */
function installationOrNone(installation: EvoalInstallation | RunSettingsProblem): EvoalInstallation | undefined {
    return 'problem' in installation ? undefined : installation;
}

/**
 * @returns The server for messages: its installation, or the bundled server.
 */
function serverNameOf(choice: ServerChoice): string {
    return choice.source === 'installation' ? `the installation ${choice.installation}` : 'EvoAl Languages';
}

/**
 * @param installation The installation whose server the client starts, the same object as the one that
 *   chose it, so that a forgotten installation cannot change the middleware.
 * @returns The middleware of the client: for the server of an image, the settings that it asks for
 *   are changed so that they are right in its container, see {@link valuesForImage}.
 */
async function middlewareOf(choice: ServerChoice, installation: EvoalInstallation | undefined): Promise<Middleware> {
    if(choice.source !== 'installation' || !(installation instanceof DockerInstallation)) {
        return {};
    }

    const image = await installation.image();
    if('problem' in image) {
        return {};
    }

    return {
        workspace: {
            configuration: async (params, token, next) => {
                const values: unknown = await next(params, token);
                if(!Array.isArray(values)) {
                    return values as ReturnType<typeof next>;
                }

                const sections = params.items.map(item => item.section);
                return valuesForImage(sections, values, image.home);
            }
        }
    };
}

/**
 * The error handler of a client: while the server starts, the client neither starts a server that
 *   stopped again nor shows a message, since the failed start falls back to the bundled server. After
 *   the start, the client starts a server that stopped again as it does by default, e.g. a few times
 *   within some minutes. When it stops trying, the handler says so with a button that tries again,
 *   e.g. after a restart of Docker removed the container of the server.
 *
 * @param clientOf The client, once it exists.
 * @param startup Whether the start is done.
 * @param stopped Says that the server stopped for good, instead of the message of the client.
 */
function startupErrorHandlerOf(clientOf: () => LanguageClient | undefined,
                               startup: { readonly done: boolean },
                               stopped: () => void): ErrorHandler {
    let defaultHandler: ErrorHandler | undefined;
    const afterStart = (): ErrorHandler | undefined => {
        defaultHandler ??= clientOf()?.createDefaultErrorHandler();
        return startup.done ? defaultHandler : undefined;
    };

    return {
        error: (error, message, count) =>
            afterStart()?.error(error, message, count) ?? { action: ErrorAction.Shutdown, handled: true },
        closed: async () => {
            const handler = afterStart();
            if(handler === undefined) {
                return { action: CloseAction.DoNotRestart, handled: true };
            }

            const result = await handler.closed();
            if(result.action !== CloseAction.DoNotRestart) {
                return result;
            }

            stopped();
            return { action: CloseAction.DoNotRestart, handled: true };
        }
    };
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
 * Says that the editor uses the bundled server, with a button that opens the settings of the
 *   installation: once per reason, or every time with a button that tries again if trying again may
 *   succeed, e.g. after Docker was started.
 *
 * @param retry Tries the installation again.
 */
async function tellAboutBundledServer(context: vscode.ExtensionContext,
                                      bundled: BundledServer,
                                      retry: () => void): Promise<void> {
    const shownReasons = context.globalState.get<string[]>(SHOWN_REASONS_KEY) ?? [];
    const message = bundledServerMessageOf(bundled.reason, bundled.canRetry ? [] : shownReasons);
    if(message === undefined) {
        return;
    }

    if(!bundled.canRetry) {
        await context.globalState.update(SHOWN_REASONS_KEY, [...shownReasons, bundled.reason]);
    }

    const buttons = bundled.canRetry ? [TRY_AGAIN, OPEN_SETTINGS] : [OPEN_SETTINGS];
    const choice = await vscode.window.showWarningMessage(message, ...buttons);
    if(choice === TRY_AGAIN) {
        retry();
        return;
    }

    if(choice === OPEN_SETTINGS) {
        const settings = windowInstallationSettings();
        const setting = settings.kind === 'docker' ? DOCKER_SETTINGS : HOME_SETTING;
        await vscode.commands.executeCommand('workbench.action.openSettings', setting);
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

    const installationSettings = installationSettingsOfFile(file);

    return runSettingsOf(values, workspaceFolders, file.fsPath, installationSettings);
}

/**
 * @param installation The installation of the run settings of a file.
 * @returns What keeps a run with the installation from starting, or `undefined` if a run can start.
 */
function installationProblemOf(windowInstallations: Installations,
                               installation: RunInstallation): Promise<string | undefined> {
    return windowInstallations.withRunInstallation(installation, value => value.problemForRuns());
}

/**
 * @param installation The installation of the run settings of a file.
 * @param run The program, its arguments, its start folder and the folders that it uses.
 * @returns How the run starts in the installation, or what keeps it from starting.
 */
async function runLaunchOf(windowInstallations: Installations,
                           installation: RunInstallation,
                           run: RunRequest): Promise<RunLaunch | RunSettingsProblem> {
    const launch = await windowInstallations.withRunInstallation(installation, value => value.runLaunch(run));
    return 'problem' in launch ? { problem: launch.problem } : launch;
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
