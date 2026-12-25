# Analysis lab

Read `docs/PLAN.md` sections 4 to 6 first. They are the contract.

Goal: The full analysis, working on made-up data, before any real person takes part.

Done means:
- `uv run python -m switchlab simulate` creates fake participants with a planted sound effect, light effect, per-person and per-scene variation.
- `uv run python -m switchlab analyze <export>` gives the effects of light, sound and both on each question, tested across people and across scenes. Both must hold before the report says "found". Intervals come from resampling people and scenes, not single ratings.
- `... models <export>` scores each viewer on shift, level and spread as in PLAN.md section 6, next to three baselines (overall mean, rules baseline, image-embedding ridge tested on unseen scenes) and the split-half human ceiling. The embedding baseline is skipped with a clear note when the `models` extra is not installed.
- `... power` rebuilds the table in PLAN.md section 6 and accepts noise values from a pilot.
- Tests: planted effects are recovered, and with no effect planted the false alarm rate stays near 5% or below.
- One command writes a report folder with charts and a machine-readable summary, stamped with data hash and commit.

Limits: Exclusion rules live in one config file so they can be frozen. The report prints sample sizes beside every number and refuses single-picture claims with fewer than 20 ratings.
Owns: `lab/**`, its tests. Dependencies in `pyproject.toml` may be added.
Route type: backend. Depends on: T02.
