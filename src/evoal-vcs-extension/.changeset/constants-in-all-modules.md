---
'evoal-languages': patch
---

`.ol`, `.ddl`, `.generator` and `.mll` files can define constants directly after `module … {`, e.g. `const real limit := 5.12;`, and constraints of a `.ddl` file can use constants that are numbers. The editor reports constants that cannot be named and pipelines that are used as values. `const` and the names of the types, e.g. `real`, are keywords in all languages now, so a name like these needs quotes.
