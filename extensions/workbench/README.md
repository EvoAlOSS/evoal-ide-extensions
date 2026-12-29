# EvoAl Workbench for Visual Studio Code

[EvoAl](https://evoal.de) makes optimisation usable: you describe data, problem and algorithm in domain-specific languages, and EvoAl checks and runs evolutionary algorithms, surrogate models and data generation. This extension runs EvoAl from VS Code: a search, an evaluation, the training of a surrogate or a data generation, with the output while EvoAl works, and shows the progress, the populations and the memory model of a search while it runs.

It needs [EvoAl Languages](https://marketplace.visualstudio.com/items?itemName=evoal.evoal-languages), the editor for EvoAl's languages, which VS Code installs along with it. EvoAl Languages has the settings of the installation and the search path, which the runs use.

**This is a preview for EvoAl 2027.4.0 or later**, which is not released yet. Use it with a [development build of EvoAl](https://evoal.de/docs/user/installation/#development-builds) or with the image `nightly` of Docker.

## Getting Started

1. Choose the EvoAl installation in the settings of EvoAl Languages: with Docker, set `evoal.installation` to `docker` and `evoal.docker.tag` to `nightly`. Otherwise install [EvoAl](https://evoal.de/docs/user/installation/#evoal-installation), version 2027.4.0 or later or a development build, and Java 25, and set `evoal.home` to its folder.
2. Open a `.ol`, `.mll` or `.generator` file and click the run button in the editor title.

## Running a File

The run button in the editor title has "Run" for `.ol`, `.mll` and `.generator` files and "Run Evaluations" for `.ol` files. The command palette has both under "EvoAl" for the file of the active editor. Which files they run depends only on the file extension, not on the language mode of the editor or on `files.associations`.

| Command | Files | Runs |
|---|---|---|
| "Run" | `.ol` | a search, with the results in the folder `output` |
| "Run" | `.mll` | the training of a surrogate |
| "Run" | `.generator` | a data generation |
| "Run Evaluations" | `.ol` | the search `evoal.evaluations` times, with the results in `output` |

Each run is a VS Code task with a terminal of its own, which shows the call of the launcher `evoal run`, the installation, the output while EvoAl works and the exit code. Stop a run with the trash can of its terminal, with "Terminal > Terminate Task" or with Ctrl+C in the terminal. A run in a container stops its container as well, and a run that has not ended 10 seconds after the stop is killed. The run button of a file that still runs starts no second run: VS Code asks, as for every task that still runs, whether to terminate the run or to restart it.

A run needs a workspace folder that contains the file, since a task belongs to a workspace folder. For a file outside of every workspace folder, or in a window without a folder, the commands start no run and say to open the folder of the file, and "Run Task" offers no task for it.

A run uses the installation and the search path of EvoAl Languages, as the editor does. It starts in the workspace folder, or in the folder of the file if `evoal.search-path.main-file-directory` is on. Relative paths in the configuration, e.g. of CSV files, and the output folder belong to the folder in which the run starts. EvoAl always searches imported files first in that folder. Without `main-file-directory`, a run therefore differs from the editor in one case: with `evoal.search-path.ignore-root`, a run still searches the workspace folder.

A run first saves the changed EvoAl files, also the imported ones. It does not start if a file cannot be saved, if `evoal.home` is no EvoAl installation with the launcher `bin/evoal`, which EvoAl 2027.4.0 and later have, if the image cannot be used, for example since Docker does not run, or if the launcher of the installation does not fit this version of the extension. The terminal and a message say why. A stop during these checks ends the task at once, before anything is saved or created.

## Tasks

A task in `tasks.json` keeps a run with its options, for example:

```json
{
    "version": "2.0.0",
    "tasks": [
        {
            "type": "evoal",
            "label": "coffee, 30 runs",
            "file": "coffee.ol",
            "output": "output",
            "runs": 30,
            "seed": 42,
            "threads": 4
        }
    ]
}
```

"Terminal > Run Task" starts it, and offers "Run" and "Run Evaluations" for the file of the active editor as well. "Configure Task" copies one of these into `tasks.json` with only its file, relative to the workspace folder, its output folder and its number of runs.

| Property | Option of the launcher | Value |
|---|---|---|
| `file` | the file | The `.ol`, `.mll` or `.generator` file, relative to the workspace folder of the task. Required. |
| `output` | `--output` | The output folder of a search or an evaluation, which `.ol` files need. |
| `runs` | `--runs` | Repeats the search as an evaluation, from 1 on. Also a string of digits, e.g. from `"${input:runs}"`. |
| `targetPoints` | `--target-points` | A data file with one target per row, for which an evaluation runs the search. |
| `trainingData` | `--training-data` | The training data of a `'training-population'` without `'training-file'`. |
| `seed` | `--seed` | The seed of all random numbers. Write a seed above 9007199254740991 in quotes, e.g. `"seed": "8964123456789012345"`, since JSON rounds such a number. |
| `threads` | `--threads` | The number of threads, from 1 on. Also a string of digits, as for `runs`. |
| `logging` | `--logging` | `TRACE`, `DEBUG`, `INFO`, `WARN`, `ERROR` or `OFF`. |
| `jvm` | `--jvm` | A list of options of the Java virtual machine, e.g. `["-Xmx8g"]`. |
| `debug` | `--jdwp` | `true` waits for a Java debugger, see below. |
| `arguments` | after `--` | A list of `-B` arguments, which go to EvoAl unchanged, e.g. `["-Bcore:override=..."]`. |

`output`, `targetPoints` and `trainingData` are relative to the folder in which the run starts. Variables such as `${workspaceFolder}` work in every property. The settings below apply only to "Run" and "Run Evaluations", not to a task of `tasks.json`, so that a task runs with the same options on every computer. Since `debug` makes a run wait, leave it out of a `tasks.json` that others use.

With `debug`, or `evoal.debug` for the commands, a run waits for a Java debugger before EvoAl starts. The terminal names the address, a free port of `localhost` that only this computer reaches. Attach the Java debugger to it. In a container, the debugger listens on all network interfaces of the container, which the launcher warns about, and Docker publishes its port only on `127.0.0.1` of this computer, which the terminal names.

With the image, each run works in a container of its own, which Docker removes at its end. The folder in which the run starts, the search path, the folders of the file, of `targetPoints` and of `trainingData` and the output folder are mounted at their own paths, so the paths in the configuration and in the output are the ones on your computer, and the results belong to your user. The extension creates a missing output folder before the run, so that it is mounted. Paths in `jvm` and in `arguments` are not mounted.

## Views of a Run

A search writes its memory model if its OL file lists the writer `'memory-model'` once in the `document` list of the problem or the algorithm:

```
'memory-model' {}
```

A language server of EvoAl after 2027.4.0-dev.3617 adds it with the code action "Add the 'memory-model' writer", which the light bulb or "Refactor…" offers on the algorithm or on its problem in the editor.

The writer puts the files into `<output>/<name of the OL file>/memory-model/`, and EvoAl Workbench shows them in a panel with four tabs while the run writes them:

| Tab | Shows |
|---|---|
| Progress | Per component of the fitness, the population of each iteration as a band from the minimum to the maximum with the quartiles darker, its median, the best of the iteration and the best so far. A component whose goal minimises or maximises shows its objective in its own direction, every other one its fitness, and "Values" switches all of them to the minimised fitness. The x-axis is the iteration, an evaluation counter or the elapsed time. Below: the metrics of the iterations, the elapsed time and the duration of each iteration, the state of the run and its progress against the planned iterations and evaluations. |
| Population | The members of an iteration in two chosen numeric dimensions of the input, the output and the fitness, coloured by their ranks. |
| Correlation | The Pearson correlation and the covariance of the features of the search space with an interval or ratio scale (`cardinal` or `quotient`) in an iteration, if it has at least 3 members. |
| Memory model | The ranks and the individuals of an iteration, and the input, the output, the fitness, the properties, the texts and the relationships of the chosen individual, with links to its parents and its partner, and the steps of the iteration if the writer has `'steps' := true`. |

The population of an iteration is the members of its ranks. Values that are not finite are left out of the statistics, and the tab says how many. The slider of the Population, Correlation and Memory model tabs follows the newest iteration until you move it.

When a run of an `.ol` file writes its memory model, its panel opens beside the editor, unless `evoal.views.openOnRun` is off, and shows how the run ended: finished, stopped, failed, or ended without the end of its memory model. If a run ends with exit code 0 without a memory model, its terminal says how to add the writer, also with the code action. An evaluation with "Run Evaluations" has one panel for its `memory-model` folder, with a choice of the repetition and the target, which follows the newest one until you choose one.

"EvoAl: Open Run" in the command palette asks for a folder and opens the runs in it, e.g. an output folder or a `memory-model` folder of an earlier run. If the folder holds more than one run, a list with checkboxes asks which of them to open, by their folders relative to the chosen one, and an evaluation counts as one run there. The context menu of the explorer has it on `memory-model` folders. Such a run shows "No end recorded" until its memory model has its end. The panels open again after a reload of the window.

## Known Limits

- Runs with an installation in a folder need `bash` and Java. Runs do not work in VS Code on Windows itself, with neither installation, nor in VS Code for the web. In WSL, they work.
- The extension needs a trusted workspace, since it runs EvoAl with the files of the workspace.
- The versions of EvoAl Workbench and EvoAl Languages have to fit. If they do not, the commands say which one to update. "Open Run" and the panels of the runs also work when the versions do not fit.
- The views read the memory model of EvoAl 2027.4.0. A memory model of another format version is refused with a message.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `evoal.logging` | `ERROR` | The logging level of a run of "Run" and "Run Evaluations". |
| `evoal.debug` | off | A run of "Run" and "Run Evaluations" waits for a Java debugger on a free port, which the terminal names. |
| `evoal.evaluations` | 10 | How often "Run Evaluations" repeats a search, from 1 on. |
| `evoal.views.openOnRun` | on | The panel of a run of an `.ol` file opens beside the editor when the run writes its memory model. |

The settings of the installation, `evoal.installation`, `evoal.home` and `evoal.docker.*`, and the settings `evoal.search-path.*` belong to EvoAl Languages, whose README describes them. The settings are read when a run starts.

The extension starts when a file in the language mode of `.ol`, `.mll` or `.generator` files opens, when one of its commands runs, when VS Code lists the tasks, or when it opens a panel of a run again after a reload.

## Questions and Problems

Report problems with the extension as [issues on GitHub](https://github.com/EvoAlOSS/evoal-ide-extensions/issues). Please name the versions of the extension, of EvoAl and of VS Code. [evoal.de](https://evoal.de/about/#contact) says how to ask questions about EvoAl itself.

## Licence

[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
