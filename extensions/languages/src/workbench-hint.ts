/**
 * The hint that the run commands are in EvoAl Workbench, for the users of EvoAl Languages from before
 *   the split and for new users who install only Languages. It goes with the release 202704.0.0.
 *   Languages runs only in an extension host of Node, where the Workbench runs as well, also behind
 *   VS Code in the browser, e.g. in a workspace of GitLab. A web build of Languages does not show it.
 */

/** The text of the hint. */
export const WORKBENCH_HINT = 'The run commands of EvoAl are in the extension EvoAl Workbench.';

/** The button of the hint, which shows the Workbench in the Extensions view. */
export const SHOW_WORKBENCH = 'Show EvoAl Workbench';

/** The key in the global state that says that the hint was shown. */
export const WORKBENCH_HINT_KEY = 'workbenchHintShown';

/**
 * What decides whether Languages shows the hint.
 */
export interface HintSituation {
    /** Whether EvoAl Workbench is installed. */
    readonly workbenchInstalled: boolean;
    /** Whether the hint was shown before, in any workspace. */
    readonly shownBefore: boolean;
}

/**
 * @returns Whether Languages shows the hint: once, and only without the Workbench.
 */
export function showsWorkbenchHint(situation: HintSituation): boolean {
    return !situation.workbenchInstalled && !situation.shownBefore;
}
