# EvoAl Languages for Visual Studio Code

[EvoAl](https://evoal.de) makes optimisation usable: you describe data, problem and algorithm in domain-specific languages, and EvoAl checks and runs evolutionary algorithms, surrogate models and data generation. This extension is the editor for these languages. To run the files from VS Code, install [EvoAl Workbench](https://marketplace.visualstudio.com/items?itemName=evoal.evoal-workbench) as well, which brings this extension along.

**This is a preview for EvoAl 2027.4.0 or later**, which is not released yet. Use it with a [development build of EvoAl](https://evoal.de/docs/user/installation/#development-builds). The extension reports errors in files for EvoAl 2026.4.0 and older versions.

## Features

- **Checks while you type:** the same errors and warnings as EvoAl's own checks, also for imported files and the modules of your EvoAl installation.
- **Editing:** syntax highlighting, completion, hover texts, outline and folding.
- **Navigation:** go to definition and find references, also into the modules in EvoAl's jars.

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
4. To run a `.ol`, `.mll` or `.generator` file, install EvoAl Workbench and click "Run" in the status bar.

## The Language Server

The editor uses the language server of the installation in `evoal.home` and starts it with the Node.js of the installation (`language-server/main.cjs` and `node/bin/node`), so that it checks files as the runs of this installation do. The output channel `evoal-language` names the server and its version.

The extension also brings its own language server. It uses it if `evoal.home` is not set, names no installation, or names one without a language server or Node.js, for example EvoAl 2026.4.0 or a local build of evoal-core without `ci/create-release.sh --with-node`. It also uses it if the server of the installation does not start, for example because the installation is for another system or, on Linux, `libatomic1` is missing. A message says why once per installation and reason, with a button that opens the setting. Files are then checked with the languages of this extension, which may differ from those of your installation.

A change of `evoal.home` starts the server of the new installation. A new or replaced installation in the same folder is used after a reload of the window. On Windows, the server keeps the installation from being replaced or deleted while it runs.

Until version 0.9.56, this extension had the run commands itself. They are in EvoAl Workbench now, and a message says so once if it is not installed.

## Known Limits

- The extension needs a trusted workspace, since it starts the language server of the installation in `evoal.home` and reads the search path from the settings of the workspace.
- It reads the files from the disk, so it does not work in VS Code for the web.
- If the language server of the installation stops after it has started, the extension starts it again a few times and then gives up. The editor then checks no files until the window is reloaded or `evoal.home` changes.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `evoal.home` | `~/bin/evoal` | The folder of the EvoAl installation, as an absolute path or one that starts with `~`, your home folder. The jars in it hold EvoAl's modules, and the editor uses its language server. |
| `evoal.search-path.folders` | none | More folders in which imported files are searched. A relative folder belongs to the workspace folder, and a leading `~` is your home folder. |
| `evoal.search-path.ignore-root` | off | The workspace folder is not searched. The README of EvoAl Workbench says how runs differ. |
| `evoal.search-path.main-file-directory` | off | The folder of the importing file is searched first, and a run of EvoAl Workbench starts in it. |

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

## Runs

EvoAl Workbench runs the files with the installation and the search path that this extension resolves, so that a run finds the same imported files as the editor. Its README describes the commands and its settings.

## Questions and Problems

Report problems with the extension as [issues on GitHub](https://github.com/EvoAlOSS/evoal-ide-extensions/issues). Please name the versions of the extension, of EvoAl and of VS Code. [evoal.de](https://evoal.de/about/#contact) says how to ask questions about EvoAl itself.

## Licence

[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
