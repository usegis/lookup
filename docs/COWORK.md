# lookup - working notes

The page at lookup.usegis.org. This repo is public, so these notes cover only what it does.

- With the next change here, move the specs from `spec/javascript/` up into `spec/`, as street-ranges has them
  (Woodie, 2026-12-26). Only a repo with Ruby specs too needs the extra folder. Update the paths in `vitest.config.js`,
  `tsconfig.json` and the specs' own imports.
