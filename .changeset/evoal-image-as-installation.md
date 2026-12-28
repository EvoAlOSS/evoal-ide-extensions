---
'evoal-languages': patch
---

The EvoAl image of Docker can be the installation: with `evoal.installation` set to `docker`, the language server works in a container of `evoal.docker.image` with the tag `evoal.docker.tag`, `latest`, `nightly` or a release, and VS Code stays on this computer. The workspace folders and the search path are mounted at their own paths. The command "EvoAl: Choose Docker Image Tag" lists the tags, and for `latest` and `nightly` the editor offers to update the image when a window opens, at most once a day, which "EvoAl: Update Docker Image" also does. Images before EvoAl 2027.4.0 get the language server of the extension.
