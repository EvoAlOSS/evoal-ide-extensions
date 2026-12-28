/**
 * The tests that run in VS Code with the workspace of `run.ts`.
 */
import * as assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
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

    async 'the editor uses the language server of the installation with its Node.js'() {
        const home = vscode.workspace.getConfiguration('evoal').get<string>('home', '');

        const starts = await readFile(join(home, 'server-started.txt'), 'utf-8');

        assert.match(starts, /language-server\/main\.cjs --node-ipc/);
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
    },

    async 'an installation without a language server gets the bundled one, and another evoal.home a new server'() {
        const config = vscode.workspace.getConfiguration('evoal');
        const home = config.get<string>('home', '');
        const startsFile = join(home, 'server-started.txt');
        rmSync(startsFile);

        await config.update('home', join(home, '../no server'), vscode.ConfigurationTarget.Workspace);
        // only the server that runs now can check a new file
        await setTimeout(SETTLE_TIME);
        const messagesOfBundledServer = await messagesOf(await newWrongFile('bundled.dl'));
        const startedInstallationServer = existsSync(startsFile);
        await config.update('home', home, vscode.ConfigurationTarget.Workspace);
        await setTimeout(SETTLE_TIME);
        await messagesOf(await newWrongFile('installation.dl'));

        assert.match(messagesOfBundledServer[0], /'spiral'/);
        assert.ok(!startedInstallationServer);
        assert.ok(existsSync(startsFile));
    },

    async 'a run does not start with a folder that is no installation'() {
        const config = vscode.workspace.getConfiguration('evoal');
        const home = config.get<string>('home', '');
        writeFileSync(join(home, 'run.txt'), 'no run');

        await config.update('home', join(home, '../not evoal'), vscode.ConfigurationTarget.Workspace);
        await vscode.commands.executeCommand('evoal.runAlg', fileOf('one', 'search.ol'));
        await config.update('home', home, vscode.ConfigurationTarget.Workspace);
        await setTimeout(SETTLE_TIME);

        assert.equal(readFileSync(join(home, 'run.txt'), 'utf-8'), 'no run');
    },

    async 'a language server of the installation that does not start is replaced by the bundled one'() {
        const config = vscode.workspace.getConfiguration('evoal');
        const home = config.get<string>('home', '');

        await config.update('home', join(home, '../broken node'), vscode.ConfigurationTarget.Workspace);
        // the start of the installation's server fails, and only the bundled one can check a new file
        await setTimeout(SETTLE_TIME);
        const messages = await messagesOf(await newWrongFile('fallback.dl'));
        await config.update('home', home, vscode.ConfigurationTarget.Workspace);
        await setTimeout(SETTLE_TIME);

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
 * Writes a file with a mistake into the workspace folder `one` and opens it.
 *
 * @returns The file.
 */
async function newWrongFile(name: string): Promise<vscode.Uri> {
    const file = fileOf('one', name);
    const wrong = readFileSync(fileOf('one', 'wrong.dl').fsPath, 'utf-8');
    writeFileSync(file.fsPath, wrong.replace("module 'wrong'", `module '${name}'`));
    await vscode.window.showTextDocument(file);

    return file;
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
