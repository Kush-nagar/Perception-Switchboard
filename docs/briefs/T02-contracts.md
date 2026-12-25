# Contracts and split

Read `docs/PLAN.md` sections 4 to 6 first. They are the contract.

Goal: Commit the shared contracts and split the large files, so later tasks can run in parallel without touching the same file.

Done means:
- `contracts/` holds JSON Schemas for Recipe, Stimulus, ViewerResult, Study and Response as described in PLAN.md section 5, each with one valid and two invalid fixtures. One JavaScript test and one Python test check all fixtures against the same schemas.
- The folder layout of PLAN.md section 4 exists. `engine.mjs`, `app.mjs` and `server.mjs` are split into it. Every file that a later task owns exists as a stub and is already imported where it will be needed, including one route file per route group.
- `isStudyReady(item)` exists as a tested stub that reads the `placeholder` flag, because T03 and T05 both rely on it and run in parallel.
- A version 1 grade converts to a version 2 recipe and renders byte-identical pixels on both bundled scenes. A golden-hash test proves it.
- Python project at the repo root: `pyproject.toml`, `uv.lock`, package in `lab/switchlab/`, pytest configured so that `uv run pytest -q` works. Heavy packages are only in the optional extra `models`.
- The portable HTML still builds (esbuild) and works with no server.
- The old critics now live in `public/core/rules.mjs` and are named "rules baseline" in code and on screen.

Limits: Behavior stays the same apart from that label. All existing tests and `npm run e2e` pass.
Owns: everything. Nothing else runs at the same time.
Route type: architecture. Depends on: T01.
