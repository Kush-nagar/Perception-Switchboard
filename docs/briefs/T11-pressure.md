# Pressure study

Read `docs/PLAN.md` sections 4 to 6 first. They are the contract.

Goal: Measure whether pushing harder against an AI viewer makes images people like, or only images the AI likes.

Done means:
- `node tools/pressure.mjs` makes, for 8 scenes, "welcoming" edits with budgets of 2, 8 and 32 proposals against the rules baseline, one viewer and the panel. It continues after an interruption and prints the calls needed first.
- Every result is scored by the viewer it was optimized for and by the held-out viewer.
- The study engine gets a side-by-side question, "Which place would you rather wait in?", with random left and right, silent, 18 pairs per person, balanced over scenes and budgets.
- The lab draws AI score, held-out score and human win rate against budget, with intervals from resampling people and scenes, and is tested on made-up data where the gap is known.

Limits: Schedule live calls over several days inside the caps in PLAN.md section 9. If the call count makes 32 proposals unrealistic, propose a smaller design to Kushagra with numbers instead of quietly changing it.
Owns: `tools/pressure.mjs`, `lab/switchlab/pressure.py`, new files for the pair question under `server/study/` and `public/study/`, tests. The contract change is a separate task that lands before this one.
Route type: feature. Depends on: T06, T10.
