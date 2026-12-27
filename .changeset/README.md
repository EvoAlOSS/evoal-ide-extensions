# Change files

Each change that users of the extensions notice has a file here, which becomes an entry of the changelog of each extension that it names with the next version. `npx changeset` asks for the extensions and the text and writes the file, or write it yourself, e.g. `hover-of-units.md` for EvoAl Languages:

```markdown
---
'evoal-languages': patch
---

The hover text of a constant shows its unit.
```

A change of EvoAl Workbench names `'evoal-workbench': patch`, a change of both names both, each on a line of its own:

```markdown
---
'evoal-languages': patch
'evoal-workbench': patch
---

Both extensions need VS Code 1.120 or later.
```

The kind is always `patch`, see "Versions and releases" in the README of the repository. Both extensions get the next version, also the one that the change files do not name. [Changesets](https://changesets.dev) reads the files.
