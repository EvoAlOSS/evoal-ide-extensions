# evoal-ide-extensions

## Edit and Run VCS Extension Locally

- install node version 20+ 
- install Visual Studio Code 1.94.0+
- clone this git repository
- `cd ./src/evoal-vcs-extension/ && npm i` 

After opening the VCS-extension project in VSC, pressing `F5` should open a new window with the EvoAl-extension activated. 


## Install EvoAl VCS-Extension via Packaged .vsix File

Check the Builds/Artifacts tab in this repository, and download the `artifacts.zip` from the most recent successful pipeline. After extracting `evoal-[version].vsix` from the zip archive, you can install the extension manually in Visual Studio Code. The extension should activate when projects containing EvoAl DSL's are opened. 

**EvoAl Home:** In order to successfully execute `.ol`, `.mll` and `.generator` files, you must set the `EvoAl Home` path in your Visual Studio Code settings. This is a path to your EvoAl release. For example: `/home/david/Documents/EvoAl-2024.10.0/`.
