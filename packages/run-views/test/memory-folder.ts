/**
 * A folder in memory for the tests, and the fixtures: the memory model folders of core's references below
 *   `fixtures/`, copied from `src/evoal/plugins/<plugin>/src/{main/examples,test/regressions}/<case>/expected/search/`
 *   of evoal-core, and `non-finite-values`, written by hand with values that are not finite, the times and
 *   the plan of the run, an individual without fitness and an iteration without ranks.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import type { ExecutionInformation, Iteration } from '@evoal/models/memory-model';

import type { Disposable, RunFolderAccess } from '../src/folder-access.ts';

/** The folder of the fixtures. */
export const FIXTURES = join(import.meta.dirname, 'fixtures');

/**
 * A folder in memory whose watchers the test triggers.
 */
export class MemoryFolder implements RunFolderAccess {
    readonly files = new Map<string, string>();
    private readonly watchers = new Set<{ folder: string, onChange: () => void }>();
    /** The number of the reads of each file. */
    readonly reads = new Map<string, number>();
    /** The errors of the folders and files that cannot be read, e.g. without the permission. */
    readonly failures = new Map<string, Error>();
    /** How long a read of a file takes, in milliseconds, with the timers of the test. */
    readDelay = 0;

    /**
     * Writes a file, which creates the folders above it, and tells the watchers unless `quiet`.
     */
    write(path: string, text: string, quiet = false): void {
        this.files.set(path, text);
        if(!quiet) {
            this.changed();
        }
    }

    /**
     * Deletes the files at or below the path and tells the watchers.
     */
    delete(path: string): void {
        for(const file of [...this.files.keys()]) {
            if(file === path || file.startsWith(`${path}/`)) {
                this.files.delete(file);
            }
        }

        this.changed();
    }

    /** Tells every watcher, as a file system does with merged events. */
    changed(): void {
        for(const watcher of [...this.watchers]) {
            watcher.onChange();
        }
    }

    list(folder: string): Promise<readonly string[] | undefined> {
        const failure = this.failures.get(folder);
        if(failure !== undefined) {
            return Promise.reject(failure);
        }

        const prefix = `${folder}/`;
        const names = new Set<string>();
        for(const file of this.files.keys()) {
            if(file.startsWith(prefix)) {
                names.add(file.slice(prefix.length).split('/')[0]);
            }
        }

        return Promise.resolve(names.size === 0 ? undefined : [...names]);
    }

    async read(file: string): Promise<string | undefined> {
        this.reads.set(file, (this.reads.get(file) ?? 0) + 1);
        if(this.readDelay > 0) {
            await new Promise(resolve => setTimeout(resolve, this.readDelay));
        }

        const failure = this.failures.get(file);
        if(failure !== undefined) {
            throw failure;
        }

        return this.files.get(file);
    }

    watch(folder: string, onChange: () => void): Disposable {
        const watcher = { folder, onChange };
        this.watchers.add(watcher);
        return { dispose: () => this.watchers.delete(watcher) };
    }

    /** The number of watchers that have not been disposed. */
    get watcherCount(): number {
        return this.watchers.size;
    }
}

/**
 * @param name The name of a fixture.
 * @returns Its files by their paths relative to the fixture, e.g. `memory-model/iteration-0.json`.
 */
export function fixtureFiles(name: string): Map<string, string> {
    const root = join(FIXTURES, name);
    const files = new Map<string, string>();
    const visit = (folder: string): void => {
        for(const entry of readdirSync(folder)) {
            const path = join(folder, entry);
            if(statSync(path).isDirectory()) {
                visit(path);
            } else {
                files.set(relative(root, path).split(sep).join('/'), readFileSync(path, 'utf-8'));
            }
        }
    };
    visit(root);

    return files;
}

/**
 * @param target The folder in memory below which the files of the fixture are written.
 * @returns A folder in memory with all files of the fixture below the target.
 */
export function memoryFolderOf(name: string, target = '/runs'): MemoryFolder {
    const folder = new MemoryFolder();
    for(const [path, text] of fixtureFiles(name)) {
        folder.write(`${target}/${path}`, text, true);
    }

    return folder;
}

/**
 * @param path The file relative to the fixture.
 * @returns The content of a JSON file of a fixture.
 */
export function fixtureJson(name: string, path: string): unknown {
    return JSON.parse(readFileSync(join(FIXTURES, name, path), 'utf-8'));
}

/**
 * @returns The description of the run of a fixture with one run folder.
 */
export function informationOf(name: string, folder = 'memory-model'): ExecutionInformation {
    return fixtureJson(name, `${folder}/execution-information.json`) as ExecutionInformation;
}

/**
 * @returns An iteration of a fixture with one run folder.
 */
export function iterationOf(name: string, number: number, folder = 'memory-model'): Iteration {
    return fixtureJson(name, `${folder}/iteration-${String(number)}.json`) as Iteration;
}
