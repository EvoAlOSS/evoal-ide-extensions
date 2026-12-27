# Changelog

## 0.9.57

- The extension is called EvoAl Languages and is the editor. The commands "Run", "Run Evaluations" and "Set Surrogate Folder", the item "Run" in the status bar and the settings `evoal.logging`, `evoal.debug` and `evoal.evaluations` are in the new extension [EvoAl Workbench](https://marketplace.visualstudio.com/items?itemName=evoal.evoal-workbench), which installs EvoAl Languages along. If it is not installed, a message says so once. The commands and settings keep their names, so key bindings and settings keep working. Only the data file of "Set Surrogate Folder" has to be chosen again in each workspace.

## 0.9.56

- "Run Evaluations" runs only `.ol` files, and the command palette offers "Run" and "Run Evaluations" only for the files that they run. A run that cannot start says why: for an `evoal.home` that is no EvoAl installation, the message names the folder and the setting. "Set Surrogate Folder" offers only the files of the folder, not its subfolders and hidden files, and reports its errors. When the editor does not start, a message says so and names the output channel `evoal-language` that says why. Tabs of files in EvoAl's jars show their text again after a reload of the window.

## 0.9.55

- The editor reports missing, repeated and unsuitable step sizes of `'moore-neighbourhood'`, and values of `'search-space-distance'` and `'candidate'` that do not fit their data.
- The editor reports mistakes in the use cases and steps of `.mll` files that gave wrong values without any message, for example different preparation steps in learning and predicting, or test data that is prepared twice.
- `.ol`, `.ddl`, `.generator` and `.mll` files can define constants directly after `module … {`, e.g. `const real limit := 5.12;`, and constraints of a `.ddl` file can use constants that are numbers. The editor reports constants that cannot be named and pipelines that are used as values. `const` and the names of the types, e.g. `real`, are keywords in all languages now, so a name like these needs quotes.
- An instance in a constant of a `.dl` file is checked in each place that uses the constant, so a mutation can be a constant, and a neighbourhood in a constant needs its step sizes. An entry of `document` and a `path` can be constants, too.
- The type of whole numbers in `.dl` files is written `integer`. The old name `int` still works, and the editor marks it as deprecated.
- The command "Run With Surrogate" is gone, use "Run". "Set Surrogate Folder" asks only for the file with the training data, since `'model-file'` in the `.ol` file names the trained surrogate.
- The editor supports the annotations `OneOf` and `WithinBoundariesOf`, with which objects of a model candidate refer to data of the problem and follow its boundaries.

## 0.9.54

- A run saves the changed EvoAl files first, so that it uses what the editor shows.

## 0.9 (Preview)

The first version in the Marketplace, for EvoAl 2027.4.0 or later. The preview versions are numbered `0.9.<n>`.

- The editor checks `.ol`, `.ddl`, `.mll`, `.generator` and `.dl` files with the same language packages as EvoAl 2027.4.0.
- Completion, hover texts, go to definition, references, outline and folding work across files and into the modules of the EvoAl installation.
- The commands "Run", "Run Evaluations", "Run With Surrogate" and "Set Surrogate Folder" start EvoAl and show its output while it works.
- The settings `evoal.search-path.folders`, `evoal.search-path.ignore-root` and `evoal.search-path.main-file-directory` replace `evoal.search-path`.
- The extension is now called `evoal-languages`. It replaces `evoal-dsl`, which was never in the Marketplace and has to be uninstalled.
