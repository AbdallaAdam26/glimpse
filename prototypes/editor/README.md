# Glimpse editor study

Open [index.html](index.html) in a browser from this checkout. It loads the prebuilt bundle locally. Use Preview to see shortened implementations, the summary to reveal source, and the dots to inspect the sample. Try Suggest edit on createSession or validateSession. Export saves a copy of the active sample. Reloading discards changes.

The diagram uses the existing authored study embedded at build time. It represents the original sample only. Source links resolve by function name. Suggestions are fixed replacements. No model, Git or native file access is involved.

## Rebuild and test

Use the Node version in .nvmrc, then run these commands in this folder.

```sh
npm ci
npm run build
npx playwright install chromium webkit
npm test
ENGINE=webkit npm test
```

The browser tests cover the fixture, one deletion across folded lines, undo, suggestions, export, file switching, diagram jumps and theme settings. Expand the suite before treating the guard as production safe. See [third-party notices](NOTICES.txt).
