# EvoAl Workbench for Visual Studio Code

[EvoAl](https://evoal.de) makes optimisation usable: you describe data, problem and algorithm in domain-specific languages, and EvoAl checks and runs evolutionary algorithms, surrogate models and data generation. This extension runs EvoAl from VS Code: a search, an evaluation, the training of a surrogate or a data generation, with the output while EvoAl works.

It needs [EvoAl Languages](https://marketplace.visualstudio.com/items?itemName=evoal.evoal-languages), the editor for EvoAl's languages, which VS Code installs along with it. EvoAl Languages has the settings of the installation and the search path, which the runs use.

**This is a preview for EvoAl 2027.4.0 or later**, which is not released yet. Use it with a [development build of EvoAl](https://evoal.de/docs/user/installation/#development-builds) or with the image `nightly` of Docker.

## Getting Started

1. Choose the EvoAl installation in the settings of EvoAl Languages: with Docker, set `evoal.installation` to `docker` and `evoal.docker.tag` to `nightly`. Otherwise install [EvoAl](https://evoal.de/docs/user/installation/#evoal-installation), version 2027.4.0 or later or a development build, and Java 25, and set `evoal.home` to its folder.
2. Open a `.ol`, `.mll` or `.generator` file and click "Run" in the status bar.

## Known Limits

- Runs with an installation in a folder need `bash` and Java. Runs do not work in VS Code on Windows itself, with neither installation, nor in VS Code for the web. In WSL, they work.
- There is no command that stops a run.
- The extension needs a trusted workspace, since it runs EvoAl with the files of the workspace.
- The versions of EvoAl Workbench and EvoAl Languages have to fit. If they do not, the commands say which one to update.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `evoal.logging` | `ERROR` | The logging level of a run. |
| `evoal.debug` | off | A run waits for a Java debugger, on port 1044 or, with the image, on the port that the output names. |
| `evoal.evaluations` | 10 | How often "Run Evaluations" repeats a search. |

The settings of the installation, `evoal.installation`, `evoal.home` and `evoal.docker.*`, and the settings `evoal.search-path.*` belong to EvoAl Languages, whose README describes them.

## Commands

The command palette has the commands under "EvoAl": "Run" and "Run Evaluations" for the file of the active editor, if it is a file on the disk that they run, and "Set Surrogate Folder" always. Which files the commands run depends only on the file extension, not on the language mode of the editor or on `files.associations`. The commands are also in the context menu of a file in the explorer:

| Command | Context menu of | Use |
|---|---|---|
| "Run" | `.ol`, `.mll`, `.generator` | Runs the file. It is also in the status bar. |
| "Run Evaluations" | `.ol` | Repeats the search. |
| "Set Surrogate Folder" | `.mll` | Asks for a folder and for the file with the training data in it. It offers the files of the folder, without its subfolders and hidden files, and takes the only one without asking. |

"Run" and "Run Evaluations" of a `.ol` file pass this data file to EvoAl, once it is chosen. A `'training-population'` without `'training-file'` uses it. The trained surrogate is the `'model-file'` of the `.ol` file.

A run uses the installation and the search path of EvoAl Languages, as the editor does. It starts in the workspace folder, or in the folder of the file if `evoal.search-path.main-file-directory` is on or if no workspace folder contains the file. Relative paths in the configuration, e.g. of CSV files, and the folder `output` with the results belong to the folder in which the run starts. A training (`.mll`) that writes into a folder, e.g. `output`, needs this folder to exist, since EvoAl does not create it.

EvoAl always searches imported files first in the folder in which it starts. Without `main-file-directory`, a run therefore differs from the editor in two cases, and with it in neither:

- With `evoal.search-path.ignore-root`, a run still searches the workspace folder.
- If no workspace folder contains a file, a run finds the files next to it, but the editor reports them as missing.

A run first saves the changed EvoAl files, also the imported ones. If a file cannot be saved, the run does not start. A run does not start either if `evoal.home` is no EvoAl installation, that is a folder without `bin/paths.env`, or if the image cannot be used, for example since Docker does not run. EvoAl Languages checks this, and the message says why.

With the image, each run works in a container of its own, which Docker removes at its end. The folder in which the run starts, the search path, the folder of the data file and the run script of this extension are mounted at their own paths, so the paths in the configuration and in the output are the ones on your computer, and the results belong to your user. With `evoal.debug`, the debugger port of the container is published on `127.0.0.1` with a free port, which the output names. Attach the Java debugger to it.

The output channel "EvoAl Output" shows the command, the installation, the output while EvoAl works, and the exit code at the end. The settings are read when a run starts.

The extension starts when a file in the language mode of `.ol`, `.mll` or `.generator` files opens, or when one of its commands runs. A file that `files.associations` puts into another language mode does not show "Run" in the status bar, but the commands still run it by its file extension.

## Questions and Problems

Report problems with the extension as [issues on GitHub](https://github.com/EvoAlOSS/evoal-ide-extensions/issues). Please name the versions of the extension, of EvoAl and of VS Code. [evoal.de](https://evoal.de/about/#contact) says how to ask questions about EvoAl itself.

## Licence

[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
