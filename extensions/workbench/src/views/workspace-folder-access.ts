import * as vscode from 'vscode';

import type { Disposable, RunFolderAccess } from '@evoal/run-views';

/**
 * Reads the folders of runs with the file system of VS Code, also in a remote window. A folder is a URI as
 *   text, whose names are encoded as `RunFolderAccess` says, and `vscode.Uri.parse` decodes them.
 */
export class WorkspaceFolderAccess implements RunFolderAccess {
    private readonly decoder = new TextDecoder();

    async list(folder: string): Promise<readonly string[] | undefined> {
        const entries = await absentIfNotFound(vscode.workspace.fs.readDirectory(vscode.Uri.parse(folder)));

        return entries?.map(([name]) => encodeURIComponent(name));
    }

    async read(file: string): Promise<string | undefined> {
        const bytes = await absentIfNotFound(vscode.workspace.fs.readFile(vscode.Uri.parse(file)));

        return bytes === undefined ? undefined : this.decoder.decode(bytes);
    }

    /**
     * Watches the folder from the folder above it, so that its creation and its deletion are seen as well.
     *   The pattern holds no name, since a name may hold characters of a glob pattern, e.g. `[` or `{`, and
     *   the events of other files of the folder above are left out here.
     */
    watch(folder: string, onChange: () => void): Disposable {
        const uri = vscode.Uri.parse(folder);
        const parent = vscode.Uri.joinPath(uri, '..');
        const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(parent, '**'));
        const changed = (event: vscode.Uri): void => {
            if(isAtOrBelow(event, uri)) {
                onChange();
            }
        };
        const subscriptions = [watcher.onDidCreate(changed), watcher.onDidChange(changed),
                               watcher.onDidDelete(changed)];

        return {
            dispose: () => {
                for(const subscription of subscriptions) {
                    subscription.dispose();
                }

                watcher.dispose();
            }
        };
    }
}

/**
 * @returns Whether the file or folder is the folder or below it, both decoded.
 */
export function isAtOrBelow(path: vscode.Uri, folder: vscode.Uri): boolean {
    const top = folder.path.replace(/\/+$/, '');

    return path.scheme === folder.scheme && path.authority === folder.authority
        && (path.path === top || path.path.startsWith(`${top}/`));
}

/** The codes of the errors of the file system that say that a file or folder does not exist. */
const ABSENT = ['FileNotFound', 'FileNotADirectory'];

/**
 * @returns The result of a read of the file system, or `undefined` if the file or folder does not exist.
 * @throws vscode.FileSystemError For every other error, e.g. a missing permission.
 */
export async function absentIfNotFound<T>(read: Thenable<T>): Promise<T | undefined> {
    try {
        return await read;
    } catch(error) {
        // a path through a file does not exist either
        if(error instanceof vscode.FileSystemError && ABSENT.includes(error.code)) {
            return undefined;
        }

        throw error;
    }
}
