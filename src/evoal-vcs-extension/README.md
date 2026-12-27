# EvoAl for Visual Studio Code

[EvoAl](https://evoal.de) makes optimisation usable: you describe data, problem and algorithm in domain-specific languages, and EvoAl checks and runs evolutionary algorithms, surrogate models and data generation. This extension is the editor for these languages and starts EvoAl from VS Code.

**This is a preview for EvoAl 2027.4.0 or later**, which is not released yet. Use it with a [development build of EvoAl](https://evoal.de/docs/user/installation/#development-builds). The extension reports errors in files for EvoAl 2026.4.0 and older versions.

## Features

- **Checks while you type:** the same errors and warnings as EvoAl's own checks, also for imported files and the modules of your EvoAl installation.
- **Editing:** syntax highlighting, completion, hover texts, outline and folding.
- **Navigation:** go to definition and find references, also into the modules in EvoAl's jars.
- **Runs:** commands that run a search, an evaluation, a training or a data generation and show the output.

| Files | Language |
|---|---|
| `.ol` | Optimisation Language: the problem and the algorithms that solve it |
| `.ddl` | Data Definition Language: the data of a domain |
| `.mll` | Machine Learning Language: the training of surrogate models |
| `.generator` | Generator Language: pipelines that generate, transform and write data |
| `.dl` | Definition Language: the components of EvoAl and its plugins |

The [documentation](https://evoal.de/docs/user/dsl/overview/) describes the languages.

## Getting Started

1. Install [EvoAl](https://evoal.de/docs/user/installation/#evoal-installation), version 2027.4.0 or later or a development build, and Java 25.
2. Set `evoal.home` to the folder of the EvoAl installation.
3. Open a folder with EvoAl files. If the imported files are next to the importing ones in a subfolder, as in EvoAl's examples, turn on `evoal.search-path.main-file-directory`.
4. Open a `.ol`, `.mll` or `.generator` file and click "Run" in the status bar.

If you have the older extension `evoal-dsl`, uninstall it first. Otherwise both extensions handle the same files.

## Known Limits

- Runs need `bash` and Java. They do not work in VS Code on Windows itself.
- There is no command that stops a run.
- The extension needs a trusted workspace, since it runs EvoAl with the files of the workspace.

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

An imported file is searched in these folders, in this order: the folder of the importing file (only with `main-file-directory`), the workspace folder that contains it (not with `ignore-root`), the `folders`, and then the jars of `evoal.home`. Each folder of a workspace can have its own `evoal.search-path.*` settings.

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

The command palette has the commands under "EvoAl": "Run" and "Run Evaluations" for the file of the active editor, if it is a file on the disk that they run, and "Set Surrogate Folder" always. Which files the commands run depends only on the extension, not on the language mode of the editor or on `files.associations`. The commands are also in the context menu of a file in the explorer:

| Command | Context menu of | Use |
|---|---|---|
| "Run" | `.ol`, `.mll`, `.generator` | Runs the file. It is also in the status bar. |
| "Run Evaluations" | `.ol` | Repeats the search. |
| "Set Surrogate Folder" | `.mll` | Asks for a folder and for the file with the training data in it. It offers the files of the folder, without its subfolders and hidden files, and takes the only one without asking. |

"Run" and "Run Evaluations" of a `.ol` file pass this data file to EvoAl, once it is chosen. A `'training-population'` without `'training-file'` uses it. The trained surrogate is the `'model-file'` of the `.ol` file.

A run uses the search path of the editor. It starts in the workspace folder, or in the folder of the file if `evoal.search-path.main-file-directory` is on or if no workspace folder contains the file. Relative paths in the configuration, e.g. of CSV files, and the folder `output` with the results belong to the folder in which the run starts. A training (`.mll`) that writes into a folder, e.g. `output`, needs this folder to exist, since EvoAl does not create it.

EvoAl always searches imported files first in the folder in which it starts. Without `main-file-directory`, a run therefore differs from the editor in two cases, and with it in neither:

- With `evoal.search-path.ignore-root`, a run still searches the workspace folder.
- If no workspace folder contains a file, a run finds the files next to it, but the editor reports them as missing.

A run first saves the changed EvoAl files, also the imported ones. If a file cannot be saved, the run does not start. A run does not start either if `evoal.home` is no EvoAl installation, that is a folder without `bin/paths.env`. The message names the folder.

The output channel "EvoAl Output" shows the command, the output while EvoAl works, and the exit code at the end. The settings are read when a run starts.

## Questions and Problems

Report problems with the extension as [issues on GitHub](https://github.com/EvoAlOSS/evoal-ide-extensions/issues). Please name the versions of the extension, of EvoAl and of VS Code. [evoal.de](https://evoal.de/about/#contact) says how to ask questions about EvoAl itself.

## Licence

[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
