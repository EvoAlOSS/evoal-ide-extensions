# Changelog

## 0.9.54

### Patch Changes

- A run saves the changed EvoAl files first, so that it uses what the editor shows.

## 0.9 (Preview)

The first version in the Marketplace, for EvoAl 2027.4.0 or later. The preview versions are numbered `0.9.<n>`.

- The editor checks `.ol`, `.ddl`, `.mll`, `.generator` and `.dl` files with the same language packages as EvoAl 2027.4.0.
- Completion, hover texts, go to definition, references, outline and folding work across files and into the modules of the EvoAl installation.
- The commands "Run", "Run Evaluations", "Run With Surrogate" and "Set Surrogate Folder" start EvoAl and show its output while it works.
- The settings `evoal.search-path.folders`, `evoal.search-path.ignore-root` and `evoal.search-path.main-file-directory` replace `evoal.search-path`.
- The extension is now called `evoal-languages`. It replaces `evoal-dsl`, which was never in the Marketplace and has to be uninstalled.
