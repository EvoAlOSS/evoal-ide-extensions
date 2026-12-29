/**
 * The tests that run in VS Code with the workspace of `run.ts`.
 */
import * as assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

import * as vscode from 'vscode';

import { EXTENSION_IDS, LANGUAGES_API_VERSION } from '@evoal/languages-api';
import type { RunViewSnapshot } from '@evoal/run-views';

/** How long a test waits for the extension, in milliseconds. */
const TIMEOUT = 60_000;

/** How long the language server may take for the other files of a build, in milliseconds. */
const SETTLE_TIME = 2_000;

/** The name of an OL file with characters that URIs encode and that glob patterns use, as in `run.ts`. */
const ODD_NAME = 'odd [1]{a,b} #2 50%';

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
            await runTask(() => vscode.commands.executeCommand('evoal.runAlg', file));
            const [folder, command, runFile] = readFileSync(join(home, 'run.txt'), 'utf-8').split('\n');
            assert.equal(command, 'run');
            assert.equal(runFile, file.fsPath);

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

        await runTask(() => vscode.commands.executeCommand('evoal.runAlg', main.uri));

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

        await runTask(() => vscode.commands.executeCommand('evoal.runAlg', file.uri));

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

        // no task starts, so there is no end of one to wait for
        await vscode.commands.executeCommand('evoal.runEval', model);
        await setTimeout(SETTLE_TIME);
        const runOfRunEvaluations = readFileSync(runFile, 'utf-8');
        await runTask(() => vscode.commands.executeCommand('evoal.runAlg', model));
        const runOfRun = readFileSync(runFile, 'utf-8');

        assert.equal(runOfRunEvaluations, 'no run');
        assert.ok(runOfRun.includes(model.fsPath));
    },

    async 'the run button offers the tasks of the file of the editor, with only the file, the output and the runs'() {
        const offeredFor = async (file: vscode.Uri) => {
            await vscode.window.showTextDocument(file);
            const tasks = await vscode.tasks.fetchTasks({ type: 'evoal' });
            return tasks.filter(task => task.source === 'EvoAl').map(task => [task.name, task.definition]);
        };

        const one = await offeredFor(fileOf('one', 'search.ol'));
        const two = await offeredFor(fileOf('two', 'runs/search.ol'));

        // relative to the workspace folder, so that a copy in tasks.json works on every computer
        assert.deepEqual(one, [
            ['Run search.ol', { type: 'evoal', file: 'search.ol', output: 'output' }],
            ['Run Evaluations search.ol', { type: 'evoal', file: 'search.ol', output: 'output', runs: 10 }]
        ]);
        assert.deepEqual(two.map(([, definition]) => definition), [
            { type: 'evoal', file: 'runs/search.ol', output: 'output' },
            { type: 'evoal', file: 'runs/search.ol', output: 'output', runs: 10 }
        ]);
    },

    async 'a file that no workspace folder contains is not run, and no task is offered for it'() {
        const home = vscode.workspace.getConfiguration('evoal').get<string>('home', '');
        const outside = vscode.Uri.file(join(dirname(home), 'outside/search.ol'));
        writeFileSync(join(home, 'run.txt'), 'no run');
        await vscode.window.showTextDocument(outside);

        const tasks = await vscode.tasks.fetchTasks({ type: 'evoal' });
        // no task starts, so there is no end of one to wait for
        await vscode.commands.executeCommand('evoal.runAlg', outside);
        await setTimeout(SETTLE_TIME);

        assert.deepEqual(tasks.filter(task => task.source === 'EvoAl'), []);
        assert.equal(readFileSync(join(home, 'run.txt'), 'utf-8'), 'no run');
    },

    async 'a task of tasks.json runs its file with its variables resolved and its options'() {
        const home = vscode.workspace.getConfiguration('evoal').get<string>('home', '');
        const task = await taskNamed('search with a seed');

        await runTask(() => vscode.tasks.executeTask(task));

        const [folder, , file, ...options] = readFileSync(join(home, 'run.txt'), 'utf-8').trim().split('\n');
        const one = fileOf('one', '').fsPath;
        assert.equal(folder, one);
        assert.equal(file, join(one, 'search.ol'));
        assert.deepEqual(options, ['--output=output', '--seed=8964123456789012345', '--threads=2',
                                   `--search-path=${one}`]);
        assert.ok(existsSync(join(one, 'output')));
    },

    async 'a terminated task stops its run'() {
        const task = await taskNamed('long search');
        const started = Date.now();

        await runTask(async () => {
            const execution = await vscode.tasks.executeTask(task);
            await setTimeout(SETTLE_TIME);
            execution.terminate();
        });

        assert.ok(Date.now() - started < 30_000, 'The run did not stop.');
    },

    async '"Open Run" on a folder opens the panel of its run once, and a second call reveals it'() {
        const results = fileOf('one', 'results');

        await vscode.commands.executeCommand('evoal.openRun', results);
        await vscode.commands.executeCommand('evoal.openRun', results);

        const folder = fileOf('one', 'results/fixture/memory-model').toString();
        const panels = await panelsState();
        assert.deepEqual(panels.map(panel => panel.folder), [folder]);
        await eventually(async () => (await panelOf(folder))?.iterations === 11);
        assert.equal((await panelOf(folder))?.state, 'finished');
    },

    async 'the panel of a run renders under its content security policy without problems'() {
        const folder = fileOf('one', 'results/fixture/memory-model').toString();

        await eventually(async () => (await panelOf(folder))?.rendered.includes('progress') === true);
        // the charts draw after the first update of the page
        await setTimeout(SETTLE_TIME);

        assert.deepEqual((await panelOf(folder))?.problems, []);
        await vscode.commands.executeCommand('workbench.action.closeAllEditors');
        await eventually(async () => (await panelsState()).length === 0);
    },

    async 'a run that writes its memory model opens its panel, which shows the run until it is finished'() {
        const task = await taskNamed('search with a memory model');
        const folder = fileOf('one', 'output/search/memory-model').toString();

        await runTask(() => vscode.tasks.executeTask(task));

        await eventually(async () => (await panelOf(folder))?.state === 'finished');
        assert.equal((await panelOf(folder))?.iterations, 11);
        await vscode.commands.executeCommand('workbench.action.closeAllEditors');
        await eventually(async () => (await panelsState()).length === 0);
    },

    async 'a terminated run ends its panel as stopped'() {
        const task = await taskNamed('long search with a memory model');
        const folder = fileOf('one', 'output/search/memory-model').toString();

        await runTask(async () => {
            const execution = await vscode.tasks.executeTask(task);
            await eventually(async () => (await panelOf(folder))?.state === 'running');
            execution.terminate();
        });

        await eventually(async () => (await panelOf(folder))?.state === 'stopped');
        await vscode.commands.executeCommand('workbench.action.closeAllEditors');
        await eventually(async () => (await panelsState()).length === 0);
    },

    async 'a run of a file whose name has characters of URIs and globs opens one panel, named as the file'() {
        const task = await taskNamed('search with an odd name');
        const folder = fileOf('one', `output/${ODD_NAME}/memory-model`).toString();

        await runTask(() => vscode.tasks.executeTask(task));
        await eventually(async () => (await panelOf(folder))?.state === 'finished');
        await vscode.commands.executeCommand('evoal.openRun', fileOf('one', `output/${ODD_NAME}`));

        assert.deepEqual((await panelsState()).map(panel => panel.folder), [folder]);
        assert.equal((await panelOf(folder))?.iterations, 11);
        const labels = vscode.window.tabGroups.all.flatMap(group => group.tabs.map(tab => tab.label));
        assert.ok(labels.includes(`Run ${ODD_NAME}`), labels.join(', '));
        await vscode.commands.executeCommand('workbench.action.closeAllEditors');
        await eventually(async () => (await panelsState()).length === 0);
    },

    async '"Open Run" on a folder of several runs opens only the picked ones, and none when cancelled'() {
        const output = fileOf('one', 'output');
        const odd = fileOf('one', `output/${ODD_NAME}/memory-model`).toString();

        // the quick pick lists the runs in the order of their folders, the odd name first
        const cancelled = vscode.commands.executeCommand('evoal.openRun', output);
        await setTimeout(SETTLE_TIME);
        await vscode.commands.executeCommand('workbench.action.closeQuickOpen');
        await cancelled;
        const afterCancel = await panelsState();
        const picked = vscode.commands.executeCommand('evoal.openRun', output);
        await setTimeout(SETTLE_TIME);
        // a list with checkboxes focuses no item by itself
        await vscode.commands.executeCommand('quickInput.first');
        await vscode.commands.executeCommand('workbench.action.quickPickManyToggle');
        await vscode.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
        await picked;

        assert.deepEqual(afterCancel, []);
        assert.deepEqual((await panelsState()).map(panel => panel.folder), [odd]);
        await vscode.commands.executeCommand('workbench.action.closeAllEditors');
        await eventually(async () => (await panelsState()).length === 0);
    },

    async '"Open Run" reads a run below folders whose names have such characters'() {
        const folder = fileOf('one', `odd results/${ODD_NAME}/memory-model`).toString();

        await vscode.commands.executeCommand('evoal.openRun', fileOf('one', 'odd results'));

        await eventually(async () => (await panelOf(folder))?.state === 'finished');
        assert.equal((await panelOf(folder))?.iterations, 11);
        assert.deepEqual((await panelOf(folder))?.problems, []);
        await vscode.commands.executeCommand('workbench.action.closeAllEditors');
        await eventually(async () => (await panelsState()).length === 0);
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
        await runTask(() => vscode.commands.executeCommand('evoal.runAlg', fileOf('one', 'search.ol')));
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
    },

    async 'with the image, the editor uses its language server in a container and sends no process id'() {
        const { docker, root, startsFile } = dockerFiles();
        rmSync(startsFile, { force: true });

        // the server in the container reads the jars of the image, whatever evoal.home says, see the next test
        await useImage(root, 'nightly', join(root, 'no installation'));
        const messages = await messagesOf(await newWrongFile('image.dl'));

        assert.match(messages[0], /'spiral'/);
        const starts = readFileSync(startsFile, 'utf-8');
        assert.match(starts, /language-server\/main\.cjs --stdio$/m);
        assert.equal(readFileSync(join(docker, 'process-ids.txt'), 'utf-8').trim().split('\n').at(-1), 'null');
        const [container] = callsOf(docker, 'run', '--detach').slice(-1);
        const one = fileOf('one', '').fsPath;
        assert.ok(container.some(arg => arg.includes(`source=${one},target=${one}`)));
    },

    async 'with the image, go to definition reads a file of a jar of the image in the container'() {
        const { docker } = dockerFiles();
        const example = await vscode.workspace.openTextDocument(fileOf('one', 'circle.dl'));
        const name = example.positionAt(example.getText().indexOf("'shape'") + 1);

        const definitions = await vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>(
            'vscode.executeDefinitionProvider', example.uri, name);
        // none if the server got evoal.home, which names no installation, instead of the home of the image
        assert.equal(definitions.length, 1);
        const [definition] = definitions;
        const target = 'targetUri' in definition ? definition.targetUri : definition.uri;
        // another URI of the same entry, since VS Code keeps the document that an earlier test opened
        const document = await vscode.workspace.openTextDocument(target.with({ fragment: 'image' }));

        assert.match(document.getText(), /^module 'de\.x\.shapes'/);
        assert.ok(callsOf(docker, 'exec').some(call => call.includes('unzip')));
    },

    async 'with the image, a run starts the launcher in a container of its own with its folders'() {
        const { docker, home } = dockerFiles();
        writeFileSync(join(home, 'run.txt'), 'no run');
        const file = fileOf('one', 'search.ol');

        await runTask(() => vscode.commands.executeCommand('evoal.runAlg', file));

        const [folder] = readFileSync(join(home, 'run.txt'), 'utf-8').split('\n');
        assert.equal(folder, dirname(file.fsPath));
        const [run] = callsOf(docker, 'run', '--rm').slice(-1);
        assert.ok(run.includes('--workdir') && run.includes(dirname(file.fsPath)));
        assert.ok(run.includes(join(home, 'bin/evoal')) && run.includes(file.fsPath));
        assert.ok(!run.some(arg => arg.includes('extensions/workbench')));
        assert.ok(run.includes(`EVOAL_HOME=${home}`));
        assert.ok(callsOf(docker, 'exec').some(call => call.includes('--describe')));
    },

    async 'with the image, a terminated task also stops its container'() {
        const { docker } = dockerFiles();
        const task = await taskNamed('long search');

        await runTask(async () => {
            const execution = await vscode.tasks.executeTask(task);
            await setTimeout(SETTLE_TIME);
            execution.terminate();
        });

        const [run] = callsOf(docker, 'run', '--rm').slice(-1);
        const name = run[run.indexOf('--name') + 1];
        assert.deepEqual(callsOf(docker, 'stop').at(-1), ['stop', '--time', '10', name]);
    },

    async 'with the image, a run with evoal.debug publishes the port of the debugger on the loopback'() {
        const { docker } = dockerFiles();
        const config = vscode.workspace.getConfiguration('evoal');

        await config.update('debug', true, vscode.ConfigurationTarget.Workspace);
        await runTask(() => vscode.commands.executeCommand('evoal.runAlg', fileOf('one', 'search.ol')));
        await config.update('debug', undefined, vscode.ConfigurationTarget.Workspace);

        const [run] = callsOf(docker, 'run', '--rm').slice(-1);
        const published = run.find(arg => /^127\.0\.0\.1::\d+$/.test(arg));
        assert.ok(published);
        assert.ok(run.includes(`--jdwp=*:${published.split('::')[1]}`));
        // the question for the port starts with the run, and the fake Docker logs it once it runs
        await eventually(() => callsOf(docker, 'port').length > 0);
    },

    async 'with the image, a new folder of the search path gets a new container, and the old one is removed'() {
        const { docker, root } = dockerFiles();
        const config = vscode.workspace.getConfiguration('evoal');
        const shared = join(root, 'shared');
        const containersBefore = callsOf(docker, 'run', '--detach').length;

        await config.update('search-path.folders', [shared], vscode.ConfigurationTarget.Workspace);
        await setTimeout(SETTLE_TIME);
        await messagesOf(await newWrongFile('shared.dl'));
        await config.update('search-path.folders', undefined, vscode.ConfigurationTarget.Workspace);
        await setTimeout(SETTLE_TIME);

        const containers = callsOf(docker, 'run', '--detach');
        assert.ok(containers.length >= containersBefore + 2);
        assert.ok(containers[containersBefore].some(arg => arg.includes(`source=${shared},target=${shared}`)));
        assert.equal(containerFiles(docker).length, 1);
    },

    async 'an image before EvoAl 2027.4.0 gets the bundled server, and the folder again removes the container'() {
        const { docker, root, home, startsFile } = dockerFiles();
        rmSync(startsFile, { force: true });

        await useImage(root, 'old');
        const messages = await messagesOf(await newWrongFile('old.dl'));
        const startedInstallationServer = existsSync(startsFile);
        const config = vscode.workspace.getConfiguration('evoal');
        await config.update('home', home, vscode.ConfigurationTarget.Workspace);
        for(const setting of ['installation', 'docker.tag', 'docker.image', 'docker.command']) {
            await config.update(setting, undefined, vscode.ConfigurationTarget.Workspace);
        }

        await setTimeout(SETTLE_TIME);
        await messagesOf(await newWrongFile('folder-again.dl'));

        assert.match(messages[0], /'spiral'/);
        assert.ok(!startedInstallationServer);
        assert.equal(containerFiles(docker).length, 0);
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
 * @returns The files of the fake Docker of `run.ts`: its folder, the temporary folder, the installation
 *   of the image and the file in which its Node.js notes each start of the language server.
 */
function dockerFiles(): { docker: string, root: string, home: string, startsFile: string } {
    // not from evoal.home, which a test changes while it uses the image
    const folderOne = dirname(fileOf('one', 'wrong.dl').fsPath);
    const root = dirname(folderOne);
    const home = join(root, 'home');

    return { docker: join(root, 'docker'), root, home, startsFile: join(home, 'server-started.txt') };
}

/**
 * Chooses the image of the fake Docker with this tag as the installation, the kind of installation
 *   last, so that the server in the container starts once, and waits for the server.
 *
 * @param home Becomes `evoal.home` before the server in the container starts, if it is given.
 */
async function useImage(root: string, tag: string, home?: string): Promise<void> {
    const config = vscode.workspace.getConfiguration('evoal');
    await config.update('docker.command', join(root, 'fake-docker'), vscode.ConfigurationTarget.Workspace);
    await config.update('docker.image', 'evoal-fake', vscode.ConfigurationTarget.Workspace);
    await config.update('docker.tag', tag, vscode.ConfigurationTarget.Workspace);
    if(home !== undefined) {
        await config.update('home', home, vscode.ConfigurationTarget.Workspace);
        await setTimeout(SETTLE_TIME);
    }

    await config.update('installation', 'docker', vscode.ConfigurationTarget.Workspace);
    await setTimeout(SETTLE_TIME);
}

/**
 * @returns The calls of the fake Docker whose arguments start with the words, in their order.
 */
function callsOf(docker: string, ...words: string[]): string[][] {
    const lines = readFileSync(join(docker, 'calls.txt'), 'utf-8').split('\n').filter(line => line !== '');
    const calls = lines.map(line => JSON.parse(line) as string[]);

    return calls.filter(call => words.every((word, i) => call[i] === word));
}

/**
 * Starts something that starts a task of EvoAl and waits until that task ends, at most {@link TIMEOUT}.
 */
async function runTask(start: () => Thenable<unknown> | Promise<unknown>): Promise<void> {
    let ended = false;
    const listener = vscode.tasks.onDidEndTask(event => {
        ended ||= event.execution.task.definition.type === 'evoal';
    });
    try {
        await start();
        await eventually(() => ended);
    } finally {
        listener.dispose();
    }
}

/**
 * @returns The task of `tasks.json` with this label.
 */
async function taskNamed(label: string): Promise<vscode.Task> {
    const tasks = await vscode.tasks.fetchTasks({ type: 'evoal' });
    const task = tasks.find(candidate => candidate.name === label);
    assert.ok(task, `There is no task ${label}.`);

    return task;
}

/**
 * @returns The state of the panels of the runs, from the command of the Workbench for the tests.
 */
async function panelsState(): Promise<RunViewSnapshot[]> {
    return await vscode.commands.executeCommand<RunViewSnapshot[]>('evoal.views.panelsState');
}

/**
 * @param folder The folder of a panel as a URI.
 * @returns The state of its panel, if it is open.
 */
async function panelOf(folder: string): Promise<RunViewSnapshot | undefined> {
    return (await panelsState()).find(panel => panel.folder === folder);
}

/**
 * Waits until the check holds, at most {@link TIMEOUT}.
 */
async function eventually(check: () => boolean | Promise<boolean>): Promise<void> {
    const end = Date.now() + TIMEOUT;
    while(!await check()) {
        assert.ok(Date.now() < end, `The check does not hold after ${TIMEOUT} ms.`);
        await setTimeout(100);
    }
}

/**
 * @returns The containers of the fake Docker that have not been removed.
 */
function containerFiles(docker: string): string[] {
    return readdirSync(docker).filter(name => name.endsWith('.container'));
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

    throw new Error(`${file.toString()} has no message after ${String(TIMEOUT)} ms.`);
}
