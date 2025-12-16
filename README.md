# evoal-ide-extensions

## Edit and Run VCS Extension Locally

- install node version 20+ 
- install Visual Studio Code 1.94.0+
- clone this git repository
- `cd ./src/evoal-vcs-extension/ && npm i` 

To start the EvoAl-extension project from within the Visual Studio Code editor, you should first generate the language with `npm run langium:generate`, then build the project with `npm run build`. Pressing `F5` should open a new window with the EvoAl-extension activated. 


## Install EvoAl VCS-Extension via Packaged .vsix File

Check the Builds/Artifacts tab in this repository, and download the `artifacts.zip` from the most recent successful pipeline. After extracting `evoal-[version].vsix` from the zip archive, you can install the extension manually in Visual Studio Code. The extension should activate when projects containing EvoAl DSL's are opened. 

**EvoAl Home:** In order to successfully execute `.ol`, `.mll` and `.generator` files, you must set the `EvoAl Home` path in your Visual Studio Code settings. This is a path to your EvoAl release. For example: `/home/david/Documents/EvoAl-2024.10.0/`.

**Known Issue:** In order to allow imports from EvoAl definition files not currently open in the workspace, a (currently hardcoded) path in the `loadAdditionalDocuments` method, located in `./src/evoal-vcs-extension/src/language/EvoalWorkspaceManager.ts`. Currently, you should change this path by hand to point to the definitions folder in your EvoAl release. 
