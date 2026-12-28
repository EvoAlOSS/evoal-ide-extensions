/**
 * The kind of the value of an option of the launcher, which the launcher does not describe itself:
 *   - `path`: a file or a folder, relative to the folder in which the run starts
 *   - `text`: any text
 *   - `positive-integer`: an integer from 1 on, in a task also as a string of digits, e.g. from `${input:…}`
 *   - `long`: an integer of Java's `long`, in a task also as a string of digits, since JSON rounds an
 *     integer above 2^53
 */
export type ValueKind = 'path' | 'text' | 'positive-integer' | 'long';

/**
 * An option of `evoal run` that a task of the type `evoal` sets, e.g. `--seed` as `seed`.
 */
export interface LauncherOption {
    /** The name of the option with its dashes, e.g. `--seed`. */
    readonly name: string;
    /** The name of the property of a task, e.g. `seed`. */
    readonly property: string;
    readonly kind: ValueKind;
    /** Whether the option may be given several times, which a task writes as an array. */
    readonly repeatable: boolean;
    /** The values that the option takes, if there are only some. */
    readonly values?: readonly string[];
}
