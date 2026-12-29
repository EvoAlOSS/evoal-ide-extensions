/**
 * The page of the webview of a run and its state, without VS Code.
 */

/**
 * @param cspSource The source of the resources of the webview, `webview.cspSource`.
 * @param nonce A new random text, which only the script of the page has.
 * @returns The content security policy of the page: no remote resources, scripts only with the nonce, styles
 *   only from the extension and from the constructed style sheets of Lit, no inline styles and no `eval`.
 */
export function contentSecurityPolicyOf(cspSource: string, nonce: string): string {
    return [
        "default-src 'none'",
        `img-src ${cspSource} data:`,
        `style-src ${cspSource}`,
        `font-src ${cspSource}`,
        `script-src 'nonce-${nonce}'`
    ].join('; ');
}

/**
 * @param title The title of the page.
 * @param script The URI of the script of the webview.
 * @returns The page of the webview, which only loads the script.
 */
export function webviewHtmlOf(title: string, script: string, cspSource: string, nonce: string): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="${escaped(contentSecurityPolicyOf(cspSource, nonce))}">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escaped(title)}</title>
</head>
<body>
    <script nonce="${escaped(nonce)}" src="${escaped(script)}"></script>
</body>
</html>
`;
}

/**
 * @param state The state that the webview kept, which VS Code gives the serializer after a reload.
 * @returns The folder of the view, or `undefined` if the state has none.
 */
export function restoredFolderOf(state: unknown): string | undefined {
    if(typeof state !== 'object' || state === null || !('folder' in state)) {
        return undefined;
    }

    return typeof state.folder === 'string' && state.folder !== '' ? state.folder : undefined;
}

/**
 * @returns The text with the characters of HTML escaped.
 */
function escaped(text: string): string {
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}
