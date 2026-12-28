import { dirname, resolve } from 'node:path';

import type { LauncherDescription, RunFolder, RunInstallation } from '@evoal/languages-api';

import type { LauncherOption } from './launcher-option.js';
import { LAUNCHER_CONTRACT, LAUNCHER_OPTIONS } from './launcher-options.generated.js';

/** The option of the launcher that a task writes as `debug`, whose address the installation adds. */
const DEBUG_OPTION = '--jdwp';

/** The property of a task that makes the run wait for a Java debugger. */
const DEBUG_PROPERTY = 'debug';

/** A positive integer as text, e.g. from `${input:…}`. */
const POSITIVE_DIGITS = /^[1-9][0-9]*$/;

/**
 * The call of `evoal run` for a task, without the launcher, its command and `--jdwp`, which the
 *   installation adds.
 */
export interface LauncherCall {
    /** The file, then the options of the task and one `--search-path` per folder of the search path. */
    readonly arguments: readonly string[];
    /** The `-B` arguments of the task, which go after `--`. */
    readonly applicationArguments: readonly string[];
    /**
     * The folders that the run reads or writes besides its start folder: the search path and the folders
     *   of the file, of the files of the options and the output folder, each with the property that names it.
     */
    readonly folders: readonly RunFolder[];
    /** The output folder, against the start folder, if the task names one. */
    readonly output?: string;
    /** Whether the run waits for a Java debugger. */
    readonly debug: boolean;
    /** The options of the launcher that the call uses, e.g. `--seed`, also `--jdwp` for `debug`. */
    readonly options: readonly string[];
}

/** Why a task cannot run, as a message for the user. */
export interface TaskProblem {
    readonly problem: string;
}

/**
 * Builds the call of the launcher for a task. A relative path of an option is relative to the start
 *   folder, as the launcher takes it.
 *
 * @param definition The task, with its variables resolved.
 * @param file The file that runs, with an absolute path.
 * @param searchPath The folders of the search path, from EvoAl Languages.
 * @param startFolder The folder in which the run starts.
 * @param settings The settings from which a command took properties of its task, by property, e.g.
 *   `evoal.evaluations` for `runs`, so that a message names the setting.
 * @param options The options that a task sets.
 * @returns The call, or what is wrong with a property of the task or a setting.
 */
export function launcherCallOf(definition: Readonly<Record<string, unknown>>,
                               file: string,
                               searchPath: readonly string[],
                               startFolder: string,
                               settings: ReadonlyMap<string, string> = new Map(),
                               options: readonly LauncherOption[] = LAUNCHER_OPTIONS): LauncherCall | TaskProblem {
    const optionArguments: string[] = [];
    const folders: RunFolder[] = [{ path: dirname(file), source: sourceOf('file', settings) }];
    const used: string[] = [];
    let output: string | undefined;
    for(const option of options) {
        const value = definition[option.property];
        if(value === undefined || value === null) {
            continue;
        }

        const values = valuesOf(option, value, settings);
        if('problem' in values) {
            return values;
        }

        used.push(option.name);
        const texts = values.map(text => `${option.name}=${text}`);
        optionArguments.push(...texts);
        if(option.kind === 'path') {
            const paths = values.map(path => resolve(startFolder, path));
            const isOutput = option.property === 'output';
            const source = sourceOf(option.property, settings);
            const optionFolders = isOutput ? paths : paths.map(path => dirname(path));
            const named = optionFolders.map(path => ({ path, source }));
            folders.push(...named);
            output = isOutput ? paths[0] : output;
        }
    }

    const debug = definition[DEBUG_PROPERTY] ?? false;
    if(typeof debug !== 'boolean') {
        return { problem: `${subjectOf(DEBUG_PROPERTY, settings)} needs true or false, not ${shown(debug)}.` };
    }

    const applicationArguments = definition.arguments ?? [];
    if(!isTextArray(applicationArguments)) {
        return { problem: 'The property arguments of the task needs a list of texts, e.g. ["-Bcore:override=..."].' };
    }

    const searchPathArguments = searchPath.map(folder => `--search-path=${folder}`);
    const searchPathOption = searchPath.length === 0 ? [] : ['--search-path'];
    const debugOption = debug ? [DEBUG_OPTION] : [];
    const searchPathFolders = searchPath.map(path => ({ path }));

    return {
        arguments: [file, ...optionArguments, ...searchPathArguments],
        applicationArguments,
        folders: withoutRepeatedPaths([...searchPathFolders, ...folders]),
        ...(output === undefined ? {} : { output }),
        debug,
        options: [...used, ...searchPathOption, ...debugOption]
    };
}

/**
 * @returns The values of the option as the launcher takes them, or what is wrong with the value.
 */
function valuesOf(option: LauncherOption,
                  value: unknown,
                  settings: ReadonlyMap<string, string>): readonly string[] | TaskProblem {
    const subject = subjectOf(option.property, settings);
    if(!option.repeatable) {
        const single = valueOf(option, value, subject);
        return typeof single === 'string' ? [single] : single;
    }

    if(!Array.isArray(value)) {
        return { problem: `${subject} needs a list, e.g. [${example(option)}].` };
    }

    const values: string[] = [];
    for(const entry of value as unknown[]) {
        const single = valueOf(option, entry, subject);
        if(typeof single !== 'string') {
            return single;
        }

        values.push(single);
    }

    return values;
}

/**
 * @param subject What has the value, for a message, e.g. "The property runs of the task".
 * @returns One value of the option as text, or what is wrong with it.
 */
function valueOf(option: LauncherOption, value: unknown, subject: string): string | TaskProblem {
    switch(option.kind) {
        case 'positive-integer':
            return positiveIntegerOf(value)
                   ?? { problem: `${subject} needs an integer from 1 on, not ${shown(value)}.` };
        case 'long':
            return longOf(option.property, value, subject);
        default:
            if(typeof value !== 'string' || value === '') {
                return { problem: `${subject} needs a text, e.g. ${example(option)}, not ${shown(value)}.` };
            }

            if(option.values !== undefined && !option.values.includes(value)) {
                const values = option.values.join(', ');
                return { problem: `${subject} is one of ${values}, not ${shown(value)}.` };
            }

            return value;
    }
}

/**
 * @returns A positive integer as text: an integer from 1 on, or a string of its digits, e.g. from
 *   `${input:…}`, or `undefined` for another value.
 */
function positiveIntegerOf(value: unknown): string | undefined {
    if(typeof value === 'string') {
        return POSITIVE_DIGITS.test(value) ? value : undefined;
    }

    return Number.isInteger(value) && (value as number) >= 1 ? String(value) : undefined;
}

/**
 * @returns A `long` as text: an integer, or a string of digits for one that JSON would round.
 */
function longOf(property: string, value: unknown, subject: string): string | TaskProblem {
    if(typeof value === 'string' && /^-?[0-9]+$/.test(value)) {
        return value;
    }

    if(Number.isSafeInteger(value)) {
        return String(value);
    }

    if(Number.isInteger(value)) {
        return { problem: `The ${property} ${String(value)} of the task is too large for a number of JSON and was`
                          + ` rounded. Write it in quotes, e.g. "${property}": "8964123456789012345".` };
    }

    return { problem: `${subject} needs an integer, not ${shown(value)}.` };
}

/**
 * @param description What the launcher of the installation says about itself.
 * @param call The call of the launcher for the task.
 * @param installation The installation of the run, for the messages.
 * @param settings The settings from which a command took properties of its task, by property.
 * @param contract The version of the contract that the Workbench is built for.
 * @returns Why the launcher of an installation does not fit the Workbench or the task, or `undefined` if it
 *   does: another major version of its contract, or an option of the task that it does not have.
 */
export function launcherProblemOf(description: LauncherDescription,
                                  call: LauncherCall,
                                  installation: RunInstallation,
                                  settings: ReadonlyMap<string, string> = new Map(),
                                  contract: string = LAUNCHER_CONTRACT): string | undefined {
    const [major] = description.contract.split('.');
    const [needed] = contract.split('.');
    const launcher = `The launcher of ${installationNameOf(installation)}`;
    if(major !== needed) {
        const update = Number(major) < Number(needed) ? newerReleaseOf(installation) : 'Update EvoAl Workbench';
        return `${launcher} has the contract ${description.contract}, and this EvoAl Workbench needs ${needed}.x.`
               + ` ${update}.`;
    }

    const names = description.options.map(option => option.name);
    const known = new Set(names);
    const missing = call.options.filter(option => !known.has(option));
    if(missing.length === 0) {
        return undefined;
    }

    const properties = missing.flatMap(option => propertiesOf(option));
    const fromTask = properties.filter(property => !settings.has(property));
    const fromSettings = properties.flatMap(property => settings.get(property) ?? []);
    const removals = [
        ...(fromTask.length === 0 ? [] : [`remove ${fromTask.join(', ')} from the task`]),
        ...(fromSettings.length === 0 ? [] : [`change ${fromSettings.join(', ')} in the settings`])
    ];
    const alternative = removals.length === 0 ? '' : `, or ${removals.join(' and ')}`;
    const options = missing.join(', ');

    return `${launcher} has no option ${options}, which the run uses. ${newerReleaseOf(installation)}${alternative}.`;
}

/**
 * @returns The installation for a message, with its release if it is an image.
 */
function installationNameOf(installation: RunInstallation): string {
    return installation.kind === 'local' ? `the installation ${installation.home}`
        : `the image ${installation.image}:${installation.tag}`;
}

/**
 * @returns What to set for an installation of a newer release of EvoAl, as a sentence without its full stop.
 */
function newerReleaseOf(installation: RunInstallation): string {
    return installation.kind === 'local' ? 'Set evoal.home to an installation of a newer release of EvoAl'
        : 'Set evoal.docker.tag to a newer release or to nightly';
}

/**
 * @returns The property of a task that uses the option of the launcher, or none for `--search-path`, which
 *   comes from the settings of EvoAl Languages.
 */
function propertiesOf(option: string): string[] {
    if(option === DEBUG_OPTION) {
        return [DEBUG_PROPERTY];
    }

    const launcherOption = LAUNCHER_OPTIONS.find(candidate => candidate.name === option);
    return launcherOption === undefined ? [] : [launcherOption.property];
}

/**
 * @returns What has the value of the property, for a message: the setting that a command took it from,
 *   or the property of the task.
 */
function subjectOf(property: string, settings: ReadonlyMap<string, string>): string {
    const setting = settings.get(property);
    return setting === undefined ? `The property ${property} of the task` : `The setting ${setting}`;
}

/**
 * @returns What names a folder of the property, for a message that says what to change.
 */
function sourceOf(property: string, settings: ReadonlyMap<string, string>): string {
    const setting = settings.get(property);
    return setting === undefined ? `the property ${property} of the task` : `the setting ${setting}`;
}

/**
 * @returns The folders without those whose path came before, so that each folder keeps what named it first.
 */
function withoutRepeatedPaths(folders: readonly RunFolder[]): RunFolder[] {
    const paths = new Set<string>();
    return folders.filter(folder => {
        const isNew = !paths.has(folder.path);
        paths.add(folder.path);
        return isNew;
    });
}

/**
 * @returns Whether the value is an array of texts.
 */
function isTextArray(value: unknown): value is string[] {
    return Array.isArray(value) && value.every(entry => typeof entry === 'string');
}

/**
 * @returns An example of a value of the option, for a message.
 */
function example(option: LauncherOption): string {
    if(option.values !== undefined) {
        return `"${option.values[0]}"`;
    }

    return option.kind === 'path' ? '"output"' : '"-Xmx4g"';
}

/**
 * @returns The value as JSON, for a message.
 */
function shown(value: unknown): string {
    return JSON.stringify(value) ?? String(value);
}
