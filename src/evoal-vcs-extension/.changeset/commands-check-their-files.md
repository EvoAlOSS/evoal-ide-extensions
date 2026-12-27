---
'evoal-languages': patch
---

"Run Evaluations" runs only `.ol` files, and the command palette offers "Run" and "Run Evaluations" only for the files that they run. A run that cannot start says why: for an `evoal.home` that is no EvoAl installation, the message names the folder and the setting. "Set Surrogate Folder" offers only the files of the folder, not its subfolders and hidden files, and reports its errors. When the editor does not start, a message says so and names the output channel `evoal-language` that says why. Tabs of files in EvoAl's jars show their text again after a reload of the window.
