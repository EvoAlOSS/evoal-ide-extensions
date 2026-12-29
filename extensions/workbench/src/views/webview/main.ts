/**
 * The script of the webview of a run: it starts the view of `@evoal/run-views/webview` with the API that VS
 *   Code gives the webview. It runs in the webview, so it imports neither Node nor VS Code.
 */
import { startRunView, type WebviewHost } from '@evoal/run-views/webview';

declare function acquireVsCodeApi(): WebviewHost;

startRunView(acquireVsCodeApi(), document.body);
