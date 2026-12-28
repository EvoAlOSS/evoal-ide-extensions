import type { EvoalInstallation, ServerLaunch } from '@evoal/installation';
import type { RunSettingsProblem } from '@evoal/languages-api';

/**
 * The language server that the editor uses: the one of the installation, so that the editor checks
 *   files as the runs of the installation do, or the one that EvoAl Languages bundles.
 */
export type ServerChoice = InstallationServer | BundledServer;

/** The language server of the installation, in `evoal.home` or in the Docker image. */
export interface InstallationServer {
    readonly source: 'installation';
    readonly launch: ServerLaunch;
    /** The installation, e.g. its folder. */
    readonly installation: string;
}

/** The language server that EvoAl Languages bundles, and why the editor uses it. */
export interface BundledServer {
    readonly source: 'bundled';
    /** Why the editor does not use the server of the installation, as a message for the user. */
    readonly reason: string;
    /**
     * Whether trying again may succeed without a change of the settings, e.g. after Docker was started,
     *   so that the message offers it every time.
     */
    readonly canRetry?: boolean;
}

/** The button of the message about the bundled server that tries the installation again. */
export const TRY_AGAIN = 'Try Again';

/** The key in the global state of the reasons whose message the user has seen. */
export const SHOWN_REASONS_KEY = 'bundledServerReasons';

/** The button of the message about the bundled server that opens the setting. */
export const OPEN_SETTINGS = 'Open Settings';

/**
 * Chooses the language server of the editor. It does not use VS Code, so that its tests run without
 *   it.
 *
 * @param installation The installation of the settings, or why they name none.
 * @returns The server of the installation if it has one that can start, otherwise the bundled server
 *   and the reason.
 */
export async function serverOf(installation: EvoalInstallation | RunSettingsProblem): Promise<ServerChoice> {
    if('problem' in installation) {
        return { source: 'bundled', reason: installation.problem };
    }

    const server = await installation.languageServer();
    if('problem' in server) {
        return server.canRetry ? { source: 'bundled', reason: server.problem, canRetry: true }
                               : { source: 'bundled', reason: server.problem };
    }

    return { source: 'installation', launch: server, installation: installation.description };
}

/**
 * @param installation The installation whose server did not start, e.g. its folder.
 * @param error Why it did not start.
 * @returns The bundled server, with the reason.
 */
export function failedStartOf(installation: string, error: unknown): BundledServer {
    const message = error instanceof Error ? error.message : String(error);
    const cause = message.replace(/\.$/, '');
    return { source: 'bundled', reason: `The language server of ${installation} did not start: ${cause}.` };
}

/**
 * @returns Whether two choices start the same server, so that the client need not start again.
 */
export function isSameServer(first: ServerChoice, second: ServerChoice): boolean {
    return JSON.stringify(serverOfChoice(first)) === JSON.stringify(serverOfChoice(second));
}

/**
 * @returns What starts for a choice: the launch of the installation, or nothing for the bundled server.
 */
function serverOfChoice(choice: ServerChoice): ServerLaunch | undefined {
    return choice.source === 'installation' ? choice.launch : undefined;
}

/**
 * @returns The line of the log channel about the server that the editor uses.
 */
export function logLineOf(choice: ServerChoice): string {
    if(choice.source === 'installation') {
        return `The editor uses the language server of the installation ${choice.installation}.`;
    }

    return `The editor uses the language server of EvoAl Languages. ${choice.reason}`;
}

/**
 * @param reason Why the editor uses the bundled server.
 * @param shownReasons The reasons whose message the user has seen.
 * @returns The message about the bundled server if the user has not seen it for this reason, which
 *   names the installation, otherwise `undefined`.
 */
export function bundledServerMessageOf(reason: string, shownReasons: readonly string[]): string | undefined {
    if(shownReasons.includes(reason)) {
        return undefined;
    }

    return `${reason} The editor therefore uses the language server of EvoAl Languages, which may check files`
           + ' differently from the runs of your installation.';
}
