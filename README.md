# evoal-ide-extensions

The VS Code extension for EvoAl: an editor for EvoAl's languages (`.dl`, `.ddl`, `.ol`, `.mll` and `.generator`) with checks, completion and go to definition, and commands that run these files. It is in `src/evoal-vcs-extension`.

The development takes place in [EvoAl's GitLab](https://gitlab.informatik.uni-bremen.de/evoal/source/evoal-ide-extensions) at the University of Bremen. The [repository on GitHub](https://github.com/EvoAlOSS/evoal-ide-extensions) is a mirror, where users [report problems](https://github.com/EvoAlOSS/evoal-ide-extensions/issues).

**The extension needs EvoAl 2027.4.0 or later** and VS Code 1.116 or later. It checks files with the languages of EvoAl 2027.4.0, so it reports errors in files for older versions.

## Installation

Install [EvoAl](https://marketplace.visualstudio.com/items?itemName=evoal.evoal-languages) from the Visual Studio Marketplace: search for "EvoAl" in the Extensions view of VS Code, or run

```bash
code --install-extension evoal.evoal-languages --pre-release
```

The extension has version numbers of its own, which are not the ones of EvoAl. Until EvoAl 2027.4.0, all versions are pre-releases with the number `0.9.<n>`.

Members of the GitLab project can also try a version before its release. These packages have the number `0.7.<n>`, where `<n>` is the number of the pipeline that built them. VS Code regards each version of the Marketplace as newer. Download `artifacts.zip` of the job `package-vsix` from a [pipeline](https://gitlab.informatik.uni-bremen.de/evoal/source/evoal-ide-extensions/-/pipelines?ref=develop&status=success), extract the file `evoal-languages-<version>.vsix` and install it in VS Code with "Extensions: Install from VSIX...".

Until 2026-12-19, the extension had the name `evoal-dsl`. VS Code regards it as another extension, so uninstall it first.

Then set `evoal.home` to the folder of your EvoAl installation. The [README of the extension](src/evoal-vcs-extension/README.md), which is also its page in the Marketplace, describes the settings, the commands and the runs.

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
| `npm run lint` | Checks the types and runs ESLint. CI runs it, too. |
| `npm test` | Tests the search path, the command lines of the runs, the run script, the check of the installation, the list of data files and the release scripts, without VS Code. |
| `npm run test:vscode` | Tests the built extension in VS Code 1.116, which it downloads into `.vscode-test`. Without a screen, use `xvfb-run -a npm run test:vscode`. |
| `npx changeset` | Asks for the text of a change and writes a change file, see [Versions and releases](#versions-and-releases). |
| `npx vsce package --pre-release` | Builds the package `evoal-languages-<version>.vsix`. CI sets another version for its packages. |

### Languages

The grammars, the checks and the language server come from the npm packages `@evoal/language` and `@evoal/language-node` of [evoal-core](https://gitlab.informatik.uni-bremen.de/evoal/source/evoal-core) (`src/languages-ts`), which are in core's public npm registry. A change of a language is made there. After each change of the packages, update the extension:

```bash
npm install --save-exact @evoal/language@<version> @evoal/language-node@<version>
```

Both packages have the same version. `langium` in `package.json` has the version that they use.

### Versions and releases

As VS Code recommends, an even second number is a release and an odd one a pre-release:

| Versions | Kind |
|---|---|
| `0.9.<n>` | Pre-releases until EvoAl 2027.4.0 |
| `202704.0.<n>` | Releases for EvoAl 2027.4.0 |
| `202704.1.<n>` | Pre-releases after it |
| `0.7.<n>` | Packages of CI, never in the Marketplace |

A release takes these steps:

1. Each change that users notice brings a [change file](src/evoal-vcs-extension/.changeset/README.md) with its merge request.
2. After each merge into `develop`, the job `release` opens or updates the merge request "Version ...". It has the next version and turns the change files into the changelog.
3. **Merge this merge request to release the version.** Nothing is published before. If it needs a rebase, do not rebase it: run the job `release` of the newest pipeline of `develop` again, which writes it again with all change files. A rebased version would contain changes that its changelog leaves out.
4. The job `release` creates the release on GitLab with its tag at the commit that set the version, which the mirror pushes to GitHub. It does so in every pipeline of `develop` until the version has its release, also when new change files have arrived. Until then, the merge request with the next version waits, so that no version is left out. A release that fails because a Developer merged needs a Maintainer to run the job again.
5. The workflow `publish.yml` on GitHub builds and tests the extension, publishes it in the Marketplace and creates the release on GitHub with the package.

If a step fails, run its job again: each job leaves out what is already there.

Change files only raise the last number. To change the first two numbers, e.g. to `202704.0.0`, do the same by hand in a merge request: run `node release/apply-changes.ts` in `src/evoal-vcs-extension`, or without change files write the section of the version in `CHANGELOG.md` by hand, then `npm version 202704.0.0 --no-git-tag-version`, and correct the heading of the version in `CHANGELOG.md`. After the merge, the job `release` creates this version, as it has no release yet.

The automation needs these settings:

| Where | Setting |
|---|---|
| GitLab, CI/CD variables | `RELEASE_TOKEN`, masked and protected: a project access token with the role Developer and the scope `api`. It opens the merge request and has to be renewed before it expires. |
| GitLab, general settings | "Releases" is on. |
| GitLab, protected tags | Only Maintainers create tags. |
| GitHub | Actions are on, and the environment `marketplace` allows only tags. |
| [Marketplace](https://marketplace.visualstudio.com/manage/publishers/evoal) | A policy under "Trusted Publishing" for the repository `EvoAlOSS/evoal-ide-extensions`, the workflow `publish.yml` and the environment `marketplace`. |
