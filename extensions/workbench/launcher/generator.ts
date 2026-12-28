/**
 * Generates the task type `evoal` and the table of the options of the launcher from what `evoal run
 *   --describe` prints (`describe.json`) and from what the Workbench adds to it (`additions.json`). It is
 *   pure, so that a test checks that the generated files are current.
 */
import type { LauncherDescription } from '@evoal/languages-api';

import type { LauncherOption, ValueKind } from '../src/runs/launcher-option.ts';
import { TASK_TYPE } from '../src/runs/task-type.ts';

/** The file of the generated table of options, relative to the folder of the Workbench. */
export const OPTIONS_MODULE = 'src/runs/launcher-options.generated.ts';

/**
 * What `additions.json` says.
 */
export interface Additions {
    /** The command of the launcher that the tasks run. */
    readonly command: string;
    /** The options that a task does not set, each with the reason. */
    readonly leftOut: Readonly<Record<string, string>>;
    /** The property, the kind of value and the values of the options that a task sets. */
    readonly options: Readonly<Record<string, OptionAddition>>;
}

/** What the Workbench adds to an option of the launcher. */
export interface OptionAddition {
    readonly property: string;
    readonly kind: ValueKind;
    readonly values?: readonly string[];
    /** The description of the property, if the help of the option does not fit a task, e.g. for an array. */
    readonly description?: string;
}

/** The longest line of the generated code. */
const MAX_LINE = 120;

/** The properties of a task that are no options of the launcher. */
const OWN_PROPERTIES = ['file', 'debug', 'arguments'];

/** A JSON schema of a property of a task. */
export type PropertySchema = Readonly<Record<string, unknown>>;

/** The contribution of the task type in `package.json`. */
export interface TaskDefinitionContribution {
    readonly type: string;
    readonly required: readonly string[];
    readonly properties: Readonly<Record<string, PropertySchema>>;
}

/**
 * @param description What `evoal run --describe` prints.
 * @param additions What `additions.json` says.
 * @returns The options of the command that a task sets, in the order of the launcher. An option without
 *   an addition takes text, under its name in camel case.
 * @throws Error If the description has no such command, an addition names an option that the launcher
 *   does not have, an option without an addition takes no value, or two properties have the same name or
 *   one has the name of a property that is no option.
 */
export function launcherOptionsOf(description: LauncherDescription, additions: Additions): LauncherOption[] {
    const applications = applicationsOf(description, additions);
    const launcherNames = description.options.map(option => option.name);
    const known = new Set(launcherNames);
    const named = [...Object.keys(additions.options), ...Object.keys(additions.leftOut)];
    const unknown = named.filter(name => !known.has(name));
    if(unknown.length > 0) {
        const names = unknown.join(', ');
        throw new Error(`additions.json names options that the launcher does not have: ${names}.`);
    }

    const options = description.options
        .filter(option => option.applications.some(application => applications.has(application)))
        .filter(option => !(option.name in additions.leftOut))
        .map(option => {
            const addition = additions.options[option.name];
            if(addition === undefined && !option.valueRequired) {
                throw new Error(`The option ${option.name} of the launcher takes no value, so it cannot become a`
                                + ' property of text. Add it to options or leftOut of additions.json.');
            }

            const { property, kind, values } = addition ?? { property: camelCaseOf(option.name), kind: 'text' };
            const allowed = values === undefined ? {} : { values };
            return { name: option.name, property, kind, repeatable: option.repeatable, ...allowed };
        });
    const properties = [...OWN_PROPERTIES];
    for(const option of options) {
        if(properties.includes(option.property)) {
            throw new Error(`The property ${option.property} of the option ${option.name} of the launcher is taken`
                            + ' already. Give the option another property in additions.json.');
        }

        properties.push(option.property);
    }

    return options;
}

/**
 * @returns The task type: the file that runs, the options of the launcher, `debug` and the `-B`
 *   arguments.
 */
export function taskDefinitionOf(description: LauncherDescription, additions: Additions): TaskDefinitionContribution {
    const options = launcherOptionsOf(description, additions);
    const entries = description.options.map(option => [option.name, option] as const);
    const descriptions = new Map(entries);
    const properties: Record<string, PropertySchema> = {
        file: {
            type: 'string',
            description: 'The OL, MLL or generator file that runs, relative to the workspace folder of the task.'
        }
    };
    for(const option of options) {
        const help = additions.options[option.name]?.description ?? descriptions.get(option.name)?.help ?? '';
        const needed = neededFor(option.name, description, additions, options);
        properties[option.property] = {
            ...schemaOf(option),
            description: `${help}${needed} The option ${option.name} of the launcher.`
        };
    }

    properties.debug = {
        type: 'boolean',
        description: 'Waits for a Java debugger before EvoAl starts, on a free port that the terminal of the run'
                     + ' shows. The option --jdwp of the launcher.'
    };
    properties.arguments = {
        type: 'array',
        items: { type: 'string' },
        description: 'The -B arguments, which go after -- to the application unchanged, e.g.'
                     + ' -Bcore:override=... They must not set a key that an option sets already.'
    };

    return { type: TASK_TYPE, required: ['file'], properties };
}

/**
 * @returns The text of {@link OPTIONS_MODULE}.
 */
export function optionsModuleOf(description: LauncherDescription, additions: Additions): string {
    const options = launcherOptionsOf(description, additions);
    const entries = options.map(option => {
        const start = `    { name: ${quoted(option.name)}, property: ${quoted(option.property)},`
                      + ` kind: ${quoted(option.kind)}, repeatable: ${option.repeatable}`;
        if(option.values === undefined) {
            return `${start} }`;
        }

        const values = `values: [${option.values.map(quoted).join(', ')}] }`;
        const line = `${start}, ${values}`;
        // the lines of the code stay within 120 characters
        return line.length <= MAX_LINE ? line : `${start},\n      ${values}`;
    });

    const command = `\`evoal ${additions.command}\``;
    const taskType = `\`${TASK_TYPE}\``;
    const optionsComment = `/** The options of ${command} that a task of the type ${taskType} sets, in the order of the`
                           + ' launcher. */';

    return `// Generated by launcher/generate.ts from launcher/describe.json and launcher/additions.json. Run
// npm run generate instead of changing it.
import type { LauncherOption } from './launcher-option.js';

/** The version of the contract of the launcher that the Workbench is built for. */
export const LAUNCHER_CONTRACT = ${quoted(description.contract)};

${optionsComment}
export const LAUNCHER_OPTIONS: readonly LauncherOption[] = [
${entries.join(',\n')}
];
`;
}

/**
 * @returns The names of the applications of the command.
 */
function applicationsOf(description: LauncherDescription, additions: Additions): Set<string> {
    const command = description.commands.find(candidate => candidate.name === additions.command);
    if(command === undefined) {
        throw new Error(`The launcher has no command ${additions.command}.`);
    }

    const names = command.applications.map(application => application.name);
    return new Set(names);
}

/**
 * @returns The JSON schema of the value of the option.
 */
function schemaOf(option: LauncherOption): PropertySchema {
    const value = valueSchemaOf(option);
    return option.repeatable ? { type: 'array', items: value } : value;
}

function valueSchemaOf(option: LauncherOption): PropertySchema {
    switch(option.kind) {
        case 'positive-integer':
            return { type: ['integer', 'string'], minimum: 1, pattern: '^[1-9][0-9]*$' };
        case 'long':
            return { type: ['integer', 'string'], pattern: '^-?[0-9]+$' };
        default:
            return option.values === undefined ? { type: 'string' } : { type: 'string', enum: option.values };
    }
}

/**
 * @returns Which files need the option, as a sentence with a leading space, e.g. " Needed for .ol files.",
 *   or an empty text.
 */
function neededFor(name: string,
                   description: LauncherDescription,
                   additions: Additions,
                   options: readonly LauncherOption[]): string {
    const command = description.commands.find(candidate => candidate.name === additions.command);
    const needing = (command?.applications ?? []).filter(application => application.requiredOptions.includes(name)
                                                                        && application.extension !== null);
    const alwaysNeeding = needing.filter(application => application.selectingOption === null)
                                 .map(application => application.extension);
    const always = new Set(alwaysNeeding);
    const phrases = needing.flatMap(application => {
        if(application.selectingOption === null) {
            return [`${application.extension} files`];
        }

        if(always.has(application.extension)) {
            return [];
        }

        const selecting = options.find(option => option.name === application.selectingOption);
        return [`${application.extension} files with ${selecting?.property ?? application.selectingOption}`];
    });
    const unique = [...new Set(phrases)];

    return unique.length === 0 ? '' : ` Needed for ${unique.join(' and ')}.`;
}

/**
 * @returns The name of an option in camel case, e.g. `targetPoints` for `--target-points`.
 */
export function camelCaseOf(name: string): string {
    return name.replace(/^-+/, '').replace(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
}

/**
 * @returns The text as a string literal of TypeScript in single quotes.
 */
function quoted(text: string): string {
    return `'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
}
