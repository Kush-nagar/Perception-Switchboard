# Results page

Read `docs/PLAN.md` sections 4 to 6 first. They are the contract.

Goal: A page that lets a visitor understand the finding in one minute.

Done means:
- Opens with the beige rectangle next to the store photo and the score each viewer gives them, from the T07 scorecard.
- Then the shift chart: predicted against actual change for light and sound, with the human ceiling. Then spread. Then one failure with its image, sound, prediction, ratings and trace.
- Every number is read from the report files of T06. Nothing is typed in by hand. Sample size is beside each chart.
- Before real data exists, the page shows made-up data under a clear "simulated data" banner that cannot be switched off.
- Readable at 390 px and by keyboard. Charts have text versions.

Limits: Plain wording: "in this sample", "predicted", never "proves". No participant-level data on the page.
Owns: `public/results/**`, its e2e tests.
Route type: ui. Depends on: T06, T07, T08.
