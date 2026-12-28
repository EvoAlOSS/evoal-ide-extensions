---
'evoal-languages': patch
---

The editor uses the language server of the EvoAl installation in `evoal.home` and starts it with the Node.js of the installation, so that it checks files as the runs of this installation do. If the installation has no language server or Node.js, or its server does not start, the editor uses the one of the extension, and a message says why once per installation and reason. A change of `evoal.home` starts the server of the new installation.
