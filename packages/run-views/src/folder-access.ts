/**
 * The port through which the views read the folder of a run, so that they work with every file system of
 *   the editor, also of a remote window, and the tests with a folder in memory.
 *
 * A folder or a file is a path whose parts are separated by `/`, e.g. a URI of VS Code as text or a path
 *   of a folder in memory. The views only append names to it and take its last part. Each name in a path,
 *   and each name that {@link RunFolderAccess.list} returns, is encoded as a segment of a URI path, as
 *   `encodeURIComponent` does it, e.g. `50%25%20%231` for `50% #1`. So a name never holds a `/`, `#`, `?`,
 *   `%` or space of its own, and a name from `list` appended to its folder with {@link childOf} is a path
 *   of the same kind. An adapter decodes the names when it reads a path, and encodes them when it lists a
 *   folder.
 */
export interface RunFolderAccess {
    /**
     * @param folder The folder.
     * @returns The names of the files and folders in the folder, encoded, or `undefined` if it does not exist.
     * @throws Error If the folder exists but cannot be read, e.g. without the permission.
     */
    list(folder: string): Promise<readonly string[] | undefined>;

    /**
     * @param file The file.
     * @returns The text of the file, or `undefined` if it does not exist.
     * @throws Error If the file exists but cannot be read, e.g. without the permission.
     */
    read(file: string): Promise<string | undefined>;

    /**
     * Calls `onChange` after a file or folder in the folder or below it was created, changed or deleted, and
     *   after the folder itself was created or deleted. A call is only a trigger: it says neither what
     *   changed nor in which order.
     *
     * @returns Ends the watching.
     */
    watch(folder: string, onChange: () => void): Disposable;
}

/**
 * Something that is released with `dispose`, e.g. a watcher.
 */
export interface Disposable {
    dispose(): void;
}

/**
 * @param name A name, encoded as a segment of a URI path.
 * @returns The path of the file or folder with this name in the folder.
 */
export function childOf(folder: string, name: string): string {
    return folder.endsWith('/') ? `${folder}${name}` : `${folder}/${name}`;
}

/**
 * @returns The folder that contains the file or folder, or `undefined` at the root.
 */
export function parentOf(path: string): string | undefined {
    const trimmed = path.replace(/\/+$/, '');
    const end = trimmed.lastIndexOf('/');

    return end <= 0 ? undefined : trimmed.slice(0, end);
}

/**
 * @returns The last part of the path, e.g. `memory-model`, still encoded.
 */
export function nameOf(path: string): string {
    const trimmed = path.replace(/\/+$/, '');

    return trimmed.slice(trimmed.lastIndexOf('/') + 1);
}
