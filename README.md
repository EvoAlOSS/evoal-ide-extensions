# evoal-ide-extensions

The VS Code extension for EvoAl: an editor for EvoAl's languages (`.dl`, `.ddl`, `.ol`, `.mll` and `.generator`) with checks, completion and go to definition, and commands that run these files. It is in `src/evoal-vcs-extension`.

**The extension needs EvoAl 2027.4.0 or later** and VS Code 1.116 or later. It checks files with the languages of EvoAl 2027.4.0, so it reports errors in files for older versions.

## Installation

Download `artifacts.zip` of the job `package-vsix` from the latest successful pipeline of the branch `main`, extract the file `evoal-dsl-<version>.vsix` and install it in VS Code with "Extensions: Install from VSIX...".

The extension has version numbers of its own, which are not the ones of EvoAl. Each pipeline builds the version `0.9.<n>`, where `<n>` is the number of the pipeline. VS Code regards the old version 2026.4.1 as newer, so uninstall it first.

Then set `evoal.home` to the folder of your EvoAl installation.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `evoal.home` | `~/bin/evoal` | The folder of the EvoAl installation, as an absolute path or one that starts with `~`, your home folder. The jars in it hold EvoAl's modules. |
| `evoal.search-path.folders` | none | More folders in which imported files are searched. A relative folder belongs to the workspace folder, and a leading `~` is your home folder. |
| `evoal.search-path.ignore-root` | off | The workspace folder is not searched. See "Running EvoAl" for a difference in runs. |
| `evoal.search-path.main-file-directory` | off | The folder of the importing file is searched first, and a run starts in it. |
| `evoal.logging` | `ERROR` | The logging level of a run. |
| `evoal.debug` | off | A run waits for a Java debugger on port 1044. |
| `evoal.evaluations` | 10 | How often "Run Evaluations" repeats a search. |

`evoal.chartConfigs` and `evoal.chartColour` belong to the dashboard, which no command opens at the moment.

An imported file is searched in these folders, in this order: the folder of the importing file (only with `main-file-directory`), the workspace folder that contains it (not with `ignore-root`), the `folders`, and then the jars of `evoal.home`. Each folder of a workspace can have its own `evoal.search-path` settings.

**Configurations in subfolders:** if a configuration and the files that it imports are together in a subfolder of the workspace, as in EvoAl's examples, turn on `evoal.search-path.main-file-directory`. Otherwise the editor does not find these files.

**The old setting `evoal.search-path`:** it is no longer used. If it is in a `settings.json`, replace it by hand, since VS Code ignores the new settings next to it:

```json
"evoal.search-path": ["shared"]
```

becomes

```json
"evoal.search-path.folders": ["shared"]
```

## Running EvoAl

The command palette has all commands, for the file of the active editor. They are also in the context menu of a file in the explorer:

| Command | Context menu of | Use |
|---|---|---|
| "Run" | `.ol`, `.mll`, `.generator` | Runs the file. It is also in the status bar. |
| "Run Evaluations" | `.ol` | Repeats the search. |
| "Set Surrogate Folder" | `.mll` | Asks for a folder and chooses a `.mll` file, a `.pson` file with the trained surrogate and a data file in it. |
| "Run With Surrogate" | `.ol` | Runs the search of the `.ol` file with the files of the surrogate folder. |

"Run" and "Run Evaluations" of a `.ol` file also pass the data file of the surrogate folder to EvoAl, once it is chosen.

A run uses the search path of the editor. It starts in the workspace folder, or in the folder of the file if `evoal.search-path.main-file-directory` is on or if no workspace folder contains the file. Relative paths in the configuration, e.g. of CSV files, and the folder `output` with the results belong to the folder in which the run starts. A training (`.mll`) that writes into a folder, e.g. `output`, needs this folder to exist, since EvoAl does not create it.

EvoAl always searches imported files first in the folder in which it starts. Without `main-file-directory`, a run therefore differs from the editor in two cases, and with it in neither:

- With `evoal.search-path.ignore-root`, a run still searches the workspace folder.
- If no workspace folder contains a file, a run finds the files next to it, but the editor reports them as missing.

The output channel "EvoAL Output" shows the command, the output while EvoAl works, and the exit code at the end. The settings are read when a run starts. The runs need `bash` and Java. They do not work in VS Code on Windows itself, since they start a bash script.

## Development

You need Node.js 24 and VS Code 1.116 or later.

```bash
cd src/evoal-vcs-extension
npm ci
npm run build
```

Open `src/evoal-vcs-extension` in VS Code and press `F5` to open a window with the extension. `npm run watch` builds again after each change.

| Command | Use |
|---|---|
| `npm run build` | Checks the types, copies the TextMate grammars and bundles the extension and the language server. |
| `npm run lint` | Runs ESLint. |
| `npm test` | Tests the search path and the command lines of the runs, without VS Code. |
| `npm run test:vscode` | Tests the built extension in VS Code 1.116, which it downloads into `.vscode-test`. Without a screen, use `xvfb-run -a npm run test:vscode`. |
| `npx vsce package` | Builds the package `evoal-dsl-0.9.0.vsix`. CI sets the version of its packages. |

### Languages

The grammars, the checks and the language server come from the npm packages `@evoal/language` and `@evoal/language-node` of [evoal-core](https://gitlab.informatik.uni-bremen.de/evoal/source/evoal-core) (`src/languages-ts`), which are in core's public npm registry. A change of a language is made there. After each change of the packages, update the extension:

```bash
npm install --save-exact @evoal/language@<version> @evoal/language-node@<version>
```

Both packages have the same version. `langium` in `package.json` has the version that they use.
