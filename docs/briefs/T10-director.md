# Director v2

Read `docs/PLAN.md` sections 4 to 6 first. They are the contract.

Goal: Directors that learn from what viewers say, and a Contrarian mode worth showing in a demo.

Done means:
- One Director with a goal, a budget and an engine: `rules`, `single viewer` or `panel`. Optimist and Pessimist are that Director with two goals.
- Each pass records the proposal, veto reason, viewer scores and reasons, what changed because of them, calls used and time. The Studio shows this as a readable story, newest pass open.
- Goals are reached by comparison with the source, "more inviting than the original", not by a fixed number such as 2.0 that may be impossible. The hand-written preset is only a starting point and is no longer part of the score.
- The Guard gives reasons in plain words and also protects detail: a candidate that hides most of a region's edges is refused.
- A switch turns feedback off while keeping the same number of proposals, so its value can be measured.
- Cancel works in the middle of a run. If a viewer fails, the finished passes are kept and the run is marked incomplete.
- Without any key, Contrarian still works on the rules engine and is labeled "rules baseline, does not see the scene".

Limits: A Contrarian run uses at most 12 live calls. The Director never sees the held-out viewer or human ratings.
Owns: `public/core/search.mjs`, `public/core/guard.mjs`, `public/studio/**`, tests.
Route type: feature. Depends on: T07, T09.
