/**
 * The tests that run in VS Code with the workspace of `run.ts`.
 */
import * as assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

import * as vscode from 'vscode';

import { EXTENSION_IDS, LANGUAGES_API_VERSION } from '@evoal/languages-api';

/** How long a test waits for the extension, in milliseconds. */
const TIMEOUT = 60_000;

/** How long the language server may take for the other files of a build, in milliseconds. */
const SETTLE_TIME = 2_000;

const tests: Record<string, () => Promise<void>> = {
    async 'the Workbench starts with the API of Languages, which it depends on'() {
        const workbench = vscode.extensions.getExtension(EXTENSION_IDS.workbench);
        const languages = vscode.extensions.getExtension<{ readonly version: unknown }>(EXTENSION_IDS.languages);

        await workbench?.activate();

        assert.ok(workbench?.isActive);
        assert.ok(languages?.isActive);
        assert.deepEqual(languages.exports.version, LANGUAGES_API_VERSION);
    },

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

    async 'a run saves the changed files first, also an imported one'() {
        const home = vscode.workspace.getConfiguration('evoal').get<string>('home', '');
        const main = await append(fileOf('one', 'search.ol'), '// changed main file\n');
        const imported = await append(fileOf('one', 'circle.dl'), '// changed imported file\n');

        await vscode.commands.executeCommand('evoal.runAlg', main.uri);

        assert.match(readFileSync(main.uri.fsPath, 'utf-8'), /changed main file/);
        assert.match(readFileSync(join(home, 'read.txt'), 'utf-8'), /changed imported file/);
        assert.ok(!main.isDirty && !imported.isDirty);
    },

    async 'a run does not start if a changed file cannot be saved'() {
        const home = vscode.workspace.getConfiguration('evoal').get<string>('home', '');
        const file = await append(fileOf('one', 'search.ol'), '// conflict in the editor\n');
        // VS Code does not overwrite a file that another program has changed
        writeFileSync(file.uri.fsPath, '// a longer text that another program has written\n');
        writeFileSync(join(home, 'run.txt'), 'no run');

        await vscode.commands.executeCommand('evoal.runAlg', file.uri);

        assert.ok(file.isDirty);
        assert.equal(readFileSync(join(home, 'run.txt'), 'utf-8'), 'no run');

        await vscode.window.showTextDocument(file);
        await vscode.commands.executeCommand('workbench.action.files.revert');
    },

    async 'Run Evaluations starts no run of an .mll file that Run runs'() {
        const home = vscode.workspace.getConfiguration('evoal').get<string>('home', '');
        const runFile = join(home, 'run.txt');
        const model = fileOf('one', 'model.mll');
        writeFileSync(runFile, 'no run');

        await vscode.commands.executeCommand('evoal.runEval', model);
        const runOfRunEvaluations = readFileSync(runFile, 'utf-8');
        await vscode.commands.executeCommand('evoal.runAlg', model);
        const runOfRun = readFileSync(runFile, 'utf-8');

        assert.equal(runOfRunEvaluations, 'no run');
        assert.ok(runOfRun.includes(model.fsPath));
    },

    async 'a new workspace folder is checked'() {
        const [first] = vscode.workspace.workspaceFolders ?? [];
        assert.ok(first);
        const folder = vscode.Uri.joinPath(first.uri, '../three');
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
    for(const [name, test] of Object.entries(tests)) {
        try {
            await test();
            console.log(`passed: ${name}`);
        } catch(error) {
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
 * Changes a file in the editor without saving it.
 */
async function append(file: vscode.Uri, text: string): Promise<vscode.TextDocument> {
    const document = await vscode.workspace.openTextDocument(file);
    const edit = new vscode.WorkspaceEdit();
    edit.insert(file, document.positionAt(document.getText().length), text);
    assert.ok(await vscode.workspace.applyEdit(edit));
    assert.ok(document.isDirty);

    return document;
}

/**
 * @returns The messages of the file, once it has some.
 */
async function messagesOf(file: vscode.Uri): Promise<string[]> {
    const end = Date.now() + TIMEOUT;
    while(Date.now() < end) {
        const diagnostics = vscode.languages.getDiagnostics(file);
        if(diagnostics.length > 0) {
            return diagnostics.map(diagnostic => diagnostic.message);
        }

        await setTimeout(100);
    }

    throw new Error(`${file} has no message after ${TIMEOUT} ms.`);
}
