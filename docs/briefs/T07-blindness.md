# Blindness suite

Read `docs/PLAN.md` sections 4 to 6 first. They are the contract.

Goal: Prove that each AI viewer looks at the scene, and combine the ones that do into a panel.

Done means:
- `node tools/blindness.mjs --viewers <names>` runs every probe in PLAN.md section 6 and writes a scorecard as JSON.
- A test shows that the rules baseline fails: the blank warm rectangle gets 10 out of 10, and the shuffled store photo gets the same score as the real one. This test must stay.
- The panel accepts only viewers with a passing scorecard for that exact model name and prompt version. It returns each viewer's distribution, the combined one, and how far they disagree. It never hides single results behind an average.
- One viewer from another family can be marked `held-out`. A test proves the Director's code cannot get its scores.
- Repeats are used to separate a model's own noise from real differences.

Limits: Model behavior is recorded, not forced. Do not tune prompts until a probe passes and then hide the earlier versions: each prompt change gets a new version. Live runs are started by the user.
Owns: `server/viewers/panel.mjs`, `server/viewers/probes/**`, `tools/blindness.mjs`, their tests.
Route type: backend. Depends on: T04.
