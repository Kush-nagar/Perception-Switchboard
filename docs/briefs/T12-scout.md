# Scout

Read `docs/PLAN.md` sections 4 to 6 first. They are the contract.

Goal: Pick the next scenes to show people so that the project finds its own blind spots.

Done means:
- `node tools/scout.mjs --pick N` chooses from candidate edits: one third where viewers disagree most, one third where they agree strongly and predict a large effect, one third at random. Near-duplicates are left out.
- The reason is stored but never shown to participants.
- Error estimates for "how good is the viewer in general" use only the random third. The lab enforces this and labels the rest as targeted.
- A simulation with a planted shared mistake shows that the agreement third finds it and that picking by disagreement alone misses it.

Limits: Only predictions as input, never ratings of the running study. The picks are used from the second study on, not in Study 1.
Owns: `tools/scout.mjs`, `lab/switchlab/scout.py`, tests.
Route type: feature. Depends on: T06, T07.
