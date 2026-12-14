/**
 * The tests that run in VS Code with the workspace of `run.ts`.
 */
import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import * as vscode from 'vscode';

/** How long a test waits for the extension, in milliseconds. */
const TIMEOUT = 60_000;

/** How long the language server may take for the other files of a build, in milliseconds. */
const SETTLE_TIME = 2_000;

const tests: Record<string, () => Promise<void>> = {
    async 'a wrong file has a message, an example that imports a file of a jar has none'() {
        await vscode.window.showTextDocument(fileOf('one', 'circle.dl'));

        const messages = await messagesOf(fileOf('one', 'wrong.dl'));
        await setTimeout(SETTLE_TIME);

        assert.match(messages[0], /'spiral'/);
        assert.deepEqual(vscode.languages.getDiagnostics(fileOf('one', 'circle.dl')), []);
    },

    async 'go to definition opens a file in a jar'() {
        const example = await vscode.workspace.openTextDocument(fileOf('one', 'circle.dl'));
        const name = example.positionAt(example.getText().indexOf("'shape'") + 1);

        const definitions = await vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>(
            'vscode.executeDefinitionProvider', example.uri, name);
        assert.equal(definitions.length, 1);
        const [definition] = definitions;
        const target = 'targetUri' in definition ? definition.targetUri : definition.uri;
        const { document } = await vscode.window.showTextDocument(target);

        assert.equal(target.scheme, 'evoal-jar');
        assert.equal(document.languageId, 'evoal-definition-language');
        assert.match(document.getText(), /^module 'de\.x\.shapes'/);
    },

    async 'a run starts in the folder that the settings of its workspace folder say'() {
        const home = vscode.workspace.getConfiguration('evoal').get<string>('home', '');
        const folderOfRun = async (file: vscode.Uri) => {
            await vscode.commands.executeCommand('evoal.runAlg', file);
            const [folder, ...args] = readFileSync(join(home, 'run.txt'), 'utf-8').split('\n');
            assert.ok(args.includes(`-Boptimisation:optimisation-configuration-file=${file.fsPath}`));

            return folder;
        };
        const one = fileOf('one', 'search.ol');
        const two = fileOf('two', 'runs/search.ol');

        assert.equal(await folderOfRun(one), dirname(one.fsPath));
        assert.equal(await folderOfRun(two), dirname(two.fsPath));
    },

    async 'a new workspace folder is checked'() {
        const folder = vscode.Uri.joinPath(vscode.workspace.workspaceFolders![0].uri, '../three');
        assert.ok(vscode.workspace.updateWorkspaceFolders(2, 0, { uri: folder }));

        const messages = await messagesOf(vscode.Uri.joinPath(folder, 'wrong.dl'));

        assert.match(messages[0], /'spiral'/);
    }
};

/**
 * Runs the tests one after another. VS Code calls it and ends with an error if it throws one.
 */
export async function run(): Promise<void> {
    console.log(`VS Code ${vscode.version}`);
    for (const [name, test] of Object.entries(tests)) {
        try {
            await test();
            console.log(`passed: ${name}`);
        } catch (error) {
            console.error(`failed: ${name}`);
            throw error;
        }
    }
}

/**
 * @returns The file in the workspace folder of this name.
 */
function fileOf(folderName: string, path: string): vscode.Uri {
    const folder = vscode.workspace.workspaceFolders?.find(candidate => candidate.name === folderName);
    assert.ok(folder);

    return vscode.Uri.joinPath(folder.uri, path);
}

/**
 * @returns The messages of the file, once it has some.
 */
async function messagesOf(file: vscode.Uri): Promise<string[]> {
    const end = Date.now() + TIMEOUT;
    while (Date.now() < end) {
        const diagnostics = vscode.languages.getDiagnostics(file);
        if (diagnostics.length > 0) {
            return diagnostics.map(diagnostic => diagnostic.message);
        }

        await setTimeout(100);
    }

    throw new Error(`${file} has no message after ${TIMEOUT} ms.`);
}
