# evoal-ide-extensions

The VS Code extensions for EvoAl:

| Extension | Folder | Use |
|---|---|---|
| [EvoAl Languages](https://marketplace.visualstudio.com/items?itemName=evoal.evoal-languages) | `extensions/languages` | The editor for EvoAl's languages (`.dl`, `.ddl`, `.ol`, `.mll` and `.generator`) with checks, completion and go to definition, and the settings of the installation and the search path. |
| [EvoAl Workbench](https://marketplace.visualstudio.com/items?itemName=evoal.evoal-workbench) | `extensions/workbench` | The commands that run these files, and the views of the progress, the populations and the memory model of a run. It depends on EvoAl Languages, which it gets the installation and the search path from. |

Three packages belong to them: `packages/languages-api`, the API that EvoAl Languages gives the Workbench, `packages/installation`, the installations of EvoAl with their checks and how their language server and their runs start, which runs in Node and so imports no VS Code, and `packages/run-views`, the views of a run from its memory model, which run in the browser and so import neither Node nor VS Code. All three are private. Both extensions bundle `packages/languages-api`, EvoAl Languages also `packages/installation`, and EvoAl Workbench `packages/run-views`.

The development takes place in [EvoAl's GitLab](https://gitlab.informatik.uni-bremen.de/evoal/source/evoal-ide-extensions) at the University of Bremen. The [repository on GitHub](https://github.com/EvoAlOSS/evoal-ide-extensions) is a mirror, where users [report problems](https://github.com/EvoAlOSS/evoal-ide-extensions/issues).

**The extensions need EvoAl 2027.4.0 or later** and VS Code 1.116 or later. They check files with the languages of EvoAl 2027.4.0, so they report errors in files for older versions.

## Installation

Install both extensions from the Visual Studio Marketplace: search for "EvoAl" in the Extensions view of VS Code, or run

```bash
code --install-extension evoal.evoal-workbench --pre-release
```

which installs EvoAl Languages along. For editing only, EvoAl Languages is enough.

The extensions have version numbers of their own, which are not the ones of EvoAl. Both always have the same version. Until EvoAl 2027.4.0, all versions are pre-releases with the number `0.9.<n>`.

Members of the GitLab project can also try a version before its release. These packages have the number `0.7.<n>`, where `<n>` is the number of the pipeline that built them. VS Code regards each version of the Marketplace as newer. Download `artifacts.zip` of the job `package-vsix` from a [pipeline](https://gitlab.informatik.uni-bremen.de/evoal/source/evoal-ide-extensions/-/pipelines?ref=develop&status=success), extract `evoal-languages-<version>.vsix` and `evoal-workbench-<version>.vsix` and install them in VS Code with "Extensions: Install from VSIX...", EvoAl Languages first.

Then set `evoal.home` to the folder of your EvoAl installation, or, with Docker, `evoal.installation` to `docker` and `evoal.docker.tag` to `nightly`. The READMEs of [EvoAl Languages](extensions/languages/README.md) and [EvoAl Workbench](extensions/workbench/README.md), which are also their pages in the Marketplace, describe the settings, the commands and the runs.

## Development

You need Node.js 24 and VS Code 1.116 or later.

The repository is an npm workspace with one `package-lock.json`. Run the commands at its root:

```bash
npm ci
npm run build
```

Open the repository in VS Code and press `F5` to open a window with both extensions. `npm run watch` builds them again after each change.

| Command | Use |
|---|---|
| `npm run build` | Checks the types, copies the TextMate grammars and bundles the extensions, the language server, the script of the webview of a run and `@evoal/run-views`, the last two for the browser, so that they fail if they import Node. |
| `npm run lint` | Checks the types and runs ESLint in all workspaces and the release scripts. CI runs it, too. |
| `npm test` | Tests the installations of `packages/installation`, the provider and the view models of `packages/run-views` with memory models of core's references, the run settings, the choice of the language server and the descriptions of the launchers of EvoAl Languages, the check of its API in the Workbench, the task type and the calls of the launcher, the order of the checks of a run, its process, the watch of its memory model and the release scripts, without VS Code. |
| `npm run describe -w extensions/workbench -- <folder of EvoAl>` | Writes what the launcher of an installation says about its options (`evoal run --describe`) into `extensions/workbench/launcher/describe.json`. |
| `npm run generate -w extensions/workbench` | Writes the task type `evoal` into the `package.json` of the Workbench and the table of options into `src/runs/launcher-options.generated.ts`, from `describe.json` and `additions.json`. A test checks that both are current. |
| `npm run test:vscode` | Tests both built extensions together in VS Code 1.116, which it downloads into `.vscode-test`. Without a screen, use `xvfb-run -a npm run test:vscode`. |
| `npx changeset` | Asks for the text of a change and writes a change file, see [Versions and releases](#versions-and-releases). |
| `npm run package -w extensions/languages -w extensions/workbench -- --pre-release` | Builds the packages `evoal-languages-<version>.vsix` and `evoal-workbench-<version>.vsix`. CI sets another version for its packages. |

### The API of EvoAl Languages

`activate` of EvoAl Languages returns the API of `packages/languages-api`, version 2.0: its version, `runSettingsOf(file)`, the installation, the search path and the folder in which a run of the file starts, as the editor resolves them, `runLaunchOf(installation, request)`, the command line, the environment and the folder with which the Workbench starts a run of the launcher `bin/evoal`, or what keeps it from starting, and `launcherOf(installation)`, what `evoal run --describe` of the installation says, kept until the installation changes. Both check the installation for runs first, so that the check and the run use the same one. The installation has a `kind`, `local` with its folder or `docker` with its image and tag, and the Workbench answers a kind it does not know with a message, so that a new kind is an addition. The Workbench builds the arguments of the launcher, and the installation adds the path of its launcher and the address of the debugger, so that the Workbench never knows how an installation runs. The Workbench checks the version before it registers its commands. An addition to the API raises `minor`, a removal or a change raises `major` and sets `minor` to 0. The Workbench needs the same `major` and at least the `minor` that it was built with, otherwise its commands only say which extension to update.

### Runs

A run is a task of the type `evoal` (`extensions/workbench/src/runs/`). Its `CustomExecution` gets the task with its variables resolved, checks it in the order of `run-plan.ts`, which does not import `vscode`, and runs the launcher in a pseudoterminal, which stops the run, also its container, when the task ends. The properties of the task type are the options of `evoal run`: `launcher/describe.json` is the output of `evoal run --describe` of the release that the extension is built for, and `launcher/additions.json` adds what the launcher does not say, the names of the properties, the kinds of values, the levels of `logging` and the options that a task does not set. After a new release of core, run `npm run describe` and `npm run generate`. A run refuses a launcher of another major version of the contract, and a task that uses an option that the launcher of the installation does not have.

### Views of a run

`packages/run-views` has two entry points. `@evoal/run-views` is for the host of a view, the extension host of VS Code: the port `RunFolderAccess` (`list`, `read`, `watch`), through which it reads a run folder, the provider `DirectoryProvider`, which delivers a run file by file in its order and keeps only a summary of each iteration, the view models of the four tabs, which describe each chart as data (`ChartDescription`), the messages to and from the webview (`ToWebview`, `FromWebview`) and `RunViewHost`, which sends the webview only what its tab shows. `@evoal/run-views/webview` is for the webview: Lit with VSCode Elements and the parts of Apache ECharts that the charts need, with the canvas renderer and a theme from the CSS variables of VS Code. The types, the schemas and the names of the files of the memory model come from `@evoal/models/memory-model` of core.

The Workbench implements the port with `vscode.workspace.fs` and file system watchers (`src/views/`), opens one webview panel per run folder or per `memory-model` folder of an evaluation, and bundles the script of the webview into `out/webview/main.js` (about 700 KB, mostly ECharts). The webview has a content security policy without remote resources, inline styles and `eval`, and its scripts need a nonce. The HTML tooltip of ECharts would break it, so the charts use the tooltip on the canvas. The webview reports violations of the policy and errors to the host, and the VS Code suite checks that a panel has none. The test fixtures in `packages/run-views/test/fixtures` are memory models of core's references and fit the schemas of `@evoal/models`, which a test checks.

### Installations

`packages/installation` has the port `EvoalInstallation` with two adapters. `LocalInstallation` is an installation in a folder: its language server runs with its Node.js, and a run runs its launcher `bin/evoal` with `EVOAL_HOME` on the host. `DockerInstallation` is an EvoAl image: it starts one container per window with `sleep infinity`, runs the language server in it with `docker exec` and reads the files of the jars with `unzip`, and gives each run of the launcher a container of its own with `docker run --rm`, which `RunLaunch.stop` ends with `docker stop`. It mounts the folders at their own paths, so no paths are translated, and runs the containers with the user and group of the host. The registry module lists the tags of an image and reads the digest of a tag, without Docker and without an account. EvoAl Languages keeps the current installation of the window and passes it to the language client and to `runLaunchOf`. A problem of `DockerInstallation` that may pass, such as a Docker that does not run yet, is not kept, so that the next use tries again. The key of the installation of the window, the check whether a run uses it and where a setting is written are in `extensions/languages/src/window-installation.ts`, which does not import `vscode`, so that vitest tests them.

The language client sends no `processId` to a server in a container, since the server cannot see the process of VS Code and would stop. Its end is the end of the connection. The VS Code suite tests the Docker mode with a fake `docker` (`test/vscode/fake-docker.ts`) that runs the commands of the containers on the host. The real image is not tested in CI yet.

### Languages

The editor uses the language server of the installation in `evoal.home`, and the one of EvoAl Languages if the installation has none that starts. The grammars, the checks and the bundled language server come from the npm packages `@evoal/language` and `@evoal/language-node` of [evoal-core](https://gitlab.informatik.uni-bremen.de/evoal/source/evoal-core) (`src/languages-ts`), which are in core's public npm registry. A change of a language is made there. After each change of the packages, update EvoAl Languages:

```bash
npm install --save-exact -w extensions/languages @evoal/language@<version> @evoal/language-node@<version>
```

Both packages have the same version. `langium` in `package.json` has the version that they use.

### Versions and releases

Both extensions always have the same version, so a version has one tag and one release. As VS Code recommends, an even second number is a release and an odd one a pre-release:

| Versions | Kind |
|---|---|
| `0.9.<n>` | Pre-releases until EvoAl 2027.4.0 |
| `202704.0.<n>` | Releases for EvoAl 2027.4.0 |
| `202704.1.<n>` | Pre-releases after it |
| `0.7.<n>` | Packages of CI, never in the Marketplace |

A release takes these steps:

1. Each change that users notice brings a [change file](.changeset/README.md) with its merge request. It names the extensions that the change concerns.
2. After each merge into `develop`, the job `release` opens or updates the merge request "Version ...". It has the next version of both extensions and turns the change files into their changelogs. An extension without changes gets the line "No changes, released together with ..." in its changelog.
3. **Merge this merge request to release the version.** Nothing is published before. If it needs a rebase, do not rebase it: run the job `release` of the newest pipeline of `develop` again, which writes it again with all change files. A rebased version would contain changes that its changelog leaves out.
4. The job `release` creates the release on GitLab with its tag at the commit that set the version, with a section for each extension that has changes, and the mirror pushes the tag to GitHub. It does so in every pipeline of `develop` until the version has its release, also when new change files have arrived. Until then, the merge request with the next version waits, so that no version is left out. A release that fails because a Developer merged needs a Maintainer to run the job again.
5. The workflow `publish.yml` on GitHub builds and tests the extensions, publishes both in the Marketplace, EvoAl Languages first, and creates the release on GitHub with both packages.

If a step fails, run its job again: each job leaves out what is already there.

Change files only raise the last number. To change the first two numbers, e.g. to `202704.0.0`, do the same by hand in a merge request: run `node release/apply-changes.ts`, or without change files write the section of the version in both `CHANGELOG.md` by hand, then `npm version 202704.0.0 --no-git-tag-version -w extensions/languages -w extensions/workbench`, and correct the heading of the version in both `CHANGELOG.md`. The job `release` fails while the two versions differ. After the merge, the job `release` creates this version, as it has no release yet.

The automation needs these settings:

| Where | Setting |
|---|---|
| GitLab, CI/CD variables | `RELEASE_TOKEN`, masked and protected: a project access token with the role Developer and the scope `api`. It opens the merge request and has to be renewed before it expires. |
| GitLab, general settings | "Releases" is on. |
| GitLab, protected tags | Only Maintainers create tags. |
| GitHub | Actions are on, and the environment `marketplace` allows only tags. |
| [Marketplace](https://marketplace.visualstudio.com/manage/publishers/evoal) | A policy under "Trusted Publishing" for the repository `EvoAlOSS/evoal-ide-extensions`, the workflow `publish.yml` and the environment `marketplace`, which covers both extensions. It also covers a new extension of the publisher: the workflow published the first version of EvoAl Workbench. |
