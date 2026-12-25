# Baseline checks

Read `docs/PLAN.md` sections 4 to 6 first. They are the contract.

Goal: Turn the uploaded build 0.1 into a safe base for parallel work, without changing how the app behaves.

Done means:
- `package.json` has scripts named exactly `build`, `typecheck` and `test`, so that the automatic checks find them. `build` is today's bundle step. `typecheck` runs TypeScript over the JavaScript files with JSDoc, loose at first.
- `package-lock.json` is committed, so that installs use `npm ci`. Everything added is a dev dependency.
- `npm run e2e` is a separate Playwright script using an installed browser (Edge or Chrome channel, no download). It covers: a Contrarian run, a full blind test saved to a temporary database, reload keeps the result, cancel saves nothing, sound-only with two short generated tones, and 390 px width without sideways scroll.
- The browser console is clean. Today it logs 404s; find the missing file and fix it.
- `.gitignore` no longer hides fixtures and library media. Today `*.csv`, `*.wav` and `*.mp3` are ignored everywhere. Participant exports, databases and `.env*` stay ignored.
- `.gitattributes` keeps text files on LF and marks media as binary, so file hashes match on Windows and in CI.
- CI runs build, typecheck and test. The 12 existing tests still pass, unchanged.

Limits: No visual redesign, no new features. `e2e` stays out of the default checks because workers may have no browser.
Owns: package files, `.gitignore`, `.github/`, `e2e/`, `tsconfig.json`. App files only for the 404 fix.
Route type: tests. Depends on: nothing.
