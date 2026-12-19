# evoal-ide-extensions

The VS Code extension for EvoAl: an editor for EvoAl's languages (`.dl`, `.ddl`, `.ol`, `.mll` and `.generator`) with checks, completion and go to definition, and commands that run these files. It is in `src/evoal-vcs-extension`.

The development takes place in [EvoAl's GitLab](https://gitlab.informatik.uni-bremen.de/evoal/source/evoal-ide-extensions) at the University of Bremen. The [repository on GitHub](https://github.com/EvoAlOSS/evoal-ide-extensions) is a mirror, where users [report problems](https://github.com/EvoAlOSS/evoal-ide-extensions/issues).

**The extension needs EvoAl 2027.4.0 or later** and VS Code 1.116 or later. It checks files with the languages of EvoAl 2027.4.0, so it reports errors in files for older versions.

## Installation

Install [EvoAl](https://marketplace.visualstudio.com/items?itemName=evoal.evoal-languages) from the Visual Studio Marketplace: search for "EvoAl" in the Extensions view of VS Code, or run

```bash
code --install-extension evoal.evoal-languages --pre-release
```

The extension has version numbers of its own, which are not the ones of EvoAl. Until EvoAl 2027.4.0, all versions are pre-releases with the number `0.9.<n>`, where `<n>` is the number of the pipeline on GitLab that built them.

Members of the GitLab project can also install a version that is not in the Marketplace: download `artifacts.zip` of the job `package-vsix` from a [pipeline](https://gitlab.informatik.uni-bremen.de/evoal/source/evoal-ide-extensions/-/pipelines?ref=develop&status=success), extract the file `evoal-languages-<version>.vsix` and install it in VS Code with "Extensions: Install from VSIX...".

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
| `npm run lint` | Runs ESLint. |
| `npm test` | Tests the search path and the command lines of the runs, without VS Code. |
| `npm run test:vscode` | Tests the built extension in VS Code 1.116, which it downloads into `.vscode-test`. Without a screen, use `xvfb-run -a npm run test:vscode`. |
| `npx vsce package` | Builds the package `evoal-languages-0.9.0.vsix`. CI sets the version of its packages. |

### Languages

The grammars, the checks and the language server come from the npm packages `@evoal/language` and `@evoal/language-node` of [evoal-core](https://gitlab.informatik.uni-bremen.de/evoal/source/evoal-core) (`src/languages-ts`), which are in core's public npm registry. A change of a language is made there. After each change of the packages, update the extension:

```bash
npm install --save-exact @evoal/language@<version> @evoal/language-node@<version>
```

Both packages have the same version. `langium` in `package.json` has the version that they use.
