# EvoAl Languages for Visual Studio Code

[EvoAl](https://evoal.de) makes optimisation usable: you describe data, problem and algorithm in domain-specific languages, and EvoAl checks and runs evolutionary algorithms, surrogate models and data generation. This extension is the editor for these languages. To run the files from VS Code, install [EvoAl Workbench](https://marketplace.visualstudio.com/items?itemName=evoal.evoal-workbench) as well, which brings this extension along.

**This is a preview for EvoAl 2027.4.0 or later**, which is not released yet. Use it with a [development build of EvoAl](https://evoal.de/docs/user/installation/#development-builds) or with the image `nightly` of Docker. The extension reports errors in files for EvoAl 2026.4.0 and older versions.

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

1. Choose the EvoAl installation:
   - **The image of Docker**, the quickest way to try EvoAl: with Docker on Linux or macOS or in WSL, set `evoal.installation` to `docker` and `evoal.docker.tag` to `nightly`. Until EvoAl 2027.4.0 is released, `latest` is too old.
   - **An installation in a folder**: install [EvoAl](https://evoal.de/docs/user/installation/#evoal-installation), version 2027.4.0 or later or a development build, and Java 25, and set `evoal.home` to its folder.
2. Open a folder with EvoAl files. If the imported files are next to the importing ones in a subfolder, as in EvoAl's examples, turn on `evoal.search-path.main-file-directory`.
3. To run a `.ol`, `.mll` or `.generator` file, install EvoAl Workbench and click "Run" in the status bar.

## The Language Server

The editor uses the language server of the installation and starts it with the Node.js of the installation (`language-server/main.cjs` and `node/bin/node`), so that it checks files as the runs of this installation do. The output channel `evoal-language` names the installation, the server and its version.

The extension also brings its own language server. It uses it if `evoal.home` is not set, names no installation, or names one without a language server or Node.js, for example EvoAl 2026.4.0 or a local build of evoal-core without `ci/create-release.sh --with-node`. It also uses it if the server of the installation does not start, for example because the installation is for another system or, on Linux, `libatomic1` is missing. A message says why once per installation and reason, with a button that opens the setting. Files are then checked with the languages of this extension, which may differ from those of your installation. With the image, a message that has the button "Try Again" comes each time, since Docker may just not run yet.

A change of `evoal.home` starts the server of the new installation. A new or replaced installation in the same folder is used after a reload of the window. On Windows, the server keeps the installation from being replaced or deleted while it runs.

## The EvoAl Image

With `evoal.installation` set to `docker`, the image `evoal.docker.image` with the tag `evoal.docker.tag` is the installation: its language server and the runs of EvoAl Workbench work in containers, and VS Code stays on your computer. The first use downloads the image, which a notification shows. The image needs no Java and no EvoAl on your computer, only Docker.

- **Tags:** `latest` is the newest release, `nightly` the nightly build of the next release, and a release such as `2027.4.0` stays as it is. The command "EvoAl: Choose Docker Image Tag" lists the tags of the image. The editor and the runs need EvoAl 2027.4.0 or later. An older image is downloaded before its version is known. It then gets the language server of the extension, and the message offers `nightly`.
- **Updates:** for `latest` and `nightly`, the editor asks when a window opens, at most once a day, whether there is a newer image and offers to update it. The command "EvoAl: Update Docker Image" updates it at once. An update starts the language server in a container of the new image and then removes the image that it replaced, unless a run still uses it.
- **Folders:** the workspace folders and the folders of `evoal.search-path.folders` are mounted at their own paths, so that paths in the files and in the messages are the same in the container and on your computer. A folder that does not exist is left out. A folder that would hide the installation, the Java of the image or a folder of the system, such as `/` or `/usr`, or a part of one of them, is refused.
- **Containers:** each window has one container for the language server, which it replaces when the folders or the image change, and each run has a container of its own, which Docker removes at its end. Containers of a window that has crashed are removed the next time the extension starts. The containers run as your user, so the files of a run belong to you.
- **Modules:** go to definition reads the files of EvoAl's jars in the container, and `evoal.home` is not used.

Until version 0.9.56, this extension had the run commands itself. They are in EvoAl Workbench now, and a message says so once if it is not installed.

## Known Limits

- The extension needs a trusted workspace, since it starts the language server of the installation, in `evoal.home` or in the image, and reads the search path from the settings of the workspace.
- It reads the files from the disk, so it does not work in VS Code for the web.
- If the language server stops after it has started, the extension starts it again a few times and then gives up, with a message that offers to try again. A restart of Docker removes the container of the server, and "Try Again" starts a new one.
- The image cannot be the installation in VS Code on Windows itself, since the folders of Windows cannot be mounted at their paths. Open the folder in WSL ("WSL: Open Folder in WSL").
- The image needs Docker on this computer. A Docker on another computer (`DOCKER_HOST`) cannot mount the folders. Docker Desktop, Colima and Rancher Desktop mount only the folders in their file sharing, and a message says so.
- Podman and Docker without root map the user, so the files of a run may not belong to you (Podman needs `--userns=keep-id`). SELinux, e.g. on Fedora, may refuse the mounts. Both are not tested.
- A symbolic link that points outside the mounted folders does not work in the container.
- With the image, the language server sees only the workspace folders and the folders of `evoal.search-path.folders` of the workspace folders. The imports of a file outside them, e.g. of a file opened without a workspace folder, are not found in the editor, although a run of the file works, since a run mounts its own folder.
- Two systems with the same host name and the same user, e.g. two WSL distributions, may take the containers of each other for those of a crashed window and remove them when a window starts.
- Java takes its memory and processors from what Docker gives the container. Docker Desktop and Colima run the containers in a virtual machine, whose memory limits the runs, and a run with too little memory ends. Give the virtual machine more memory for large runs.
- An image for another processor runs emulated and slowly. The output channel says "emulated". The public image is built for amd64 and arm64. Results on amd64, on arm64 and under emulation may differ in the last digits.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `evoal.installation` | `folder` | The installation: `folder`, the one in `evoal.home`, or `docker`, the image of `evoal.docker.image` and `evoal.docker.tag`. |
| `evoal.home` | `~/bin/evoal` | The folder of the EvoAl installation, as an absolute path or one that starts with `~`, your home folder. The jars in it hold EvoAl's modules, and the editor uses its language server. |
| `evoal.docker.image` | `ghcr.io/evoaloss/evoal` | The EvoAl image without its tag, the public one or one built on this computer. |
| `evoal.docker.tag` | `latest` | The tag of the image: `latest`, `nightly` or a release such as `2027.4.0`. |
| `evoal.docker.command` | `docker` | The Docker command, a name or a path. |
| `evoal.search-path.folders` | none | More folders in which imported files are searched. A relative folder belongs to the workspace folder, and a leading `~` is your home folder. |
| `evoal.search-path.ignore-root` | off | The workspace folder is not searched. The README of EvoAl Workbench says how runs differ. |
| `evoal.search-path.main-file-directory` | off | The folder of the importing file is searched first, and a run of EvoAl Workbench starts in it. |

An imported file is searched in these folders, in this order: the folder of the importing file (only with `main-file-directory`), the workspace folder that contains it (not with `ignore-root`), the `folders`, and then the jars of the installation, in `evoal.home` or in the image. Each folder of a workspace can have its own `evoal.search-path.*` settings. The settings of the installation hold for the whole window, in the settings of the user or of the workspace.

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
