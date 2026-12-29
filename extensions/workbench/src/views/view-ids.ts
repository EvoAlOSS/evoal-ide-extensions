/**
 * The ids of the views of the runs, as `package.json` declares them.
 */

/** The type of the webview panels of the runs, which the serializer and `onWebviewPanel` name. */
export const VIEW_TYPE = 'evoal.runView';

/** The command that opens the runs in a folder. */
export const OPEN_RUN = 'evoal.openRun';

/**
 * The command that gives the state of the panels, only for the tests of the extension, which registers it
 *   only in their mode. It is not in `package.json`.
 */
export const PANELS_STATE = 'evoal.views.panelsState';
