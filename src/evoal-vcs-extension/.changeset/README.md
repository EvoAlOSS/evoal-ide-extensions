# Change files

Each change that users of the extension notice has a file here, which becomes an entry of the changelog with the next version. `npx changeset` asks for the text and writes the file, or write it yourself, e.g. `hover-of-units.md`:

```markdown
---
'evoal-languages': patch
---

The hover text of a constant shows its unit.
```

The kind is always `patch`, see "Versions and releases" in the README of the repository. [Changesets](https://changesets.dev) reads the files.
