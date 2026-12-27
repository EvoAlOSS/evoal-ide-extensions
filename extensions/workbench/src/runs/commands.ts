/** The commands of the feature module `runs`, as `contributes.commands` of `package.json` declares them. */
export const COMMANDS: readonly string[] = ['evoal.runAlg', 'evoal.runEval', 'evoal.setSurrogateFolder'];

/**
 * @param registered The commands that VS Code knows already.
 * @returns The commands of `runs` that no other extension registers. EvoAl Languages 0.9.56 and earlier
 *   register the same commands, and VS Code refuses a second registration of a command.
 */
export function missingCommandsOf(registered: readonly string[]): readonly string[] {
    return COMMANDS.filter(command => !registered.includes(command));
}
