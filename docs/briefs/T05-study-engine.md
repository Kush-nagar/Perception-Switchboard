# Study engine

Read `docs/PLAN.md` sections 4 to 6 first. They are the contract.

Goal: A server-side study that assigns scenes fairly, cannot be changed after it starts, and never trusts the browser.

Done means:
- Create, freeze and close a study. Freezing needs predictions for every stimulus, no placeholder media, and stores a hash of the predictions. Any later change is refused.
- Four balanced lists for 12 scenes and 2 x 2 conditions: each person sees every scene once and each condition three times, in random order from a stored seed. A test proves the balance over 40 simulated people.
- `node tools/study.mjs create --design light-sound` builds the 48 Study 1 stimuli and four lists from the library and two named recipes. It writes the stimulus file that `tools/score.mjs` reads. `... import-predictions <file>` checks the resulting ViewerResults and attaches them before freezing. Test this with fixtures, since T03 and T04 may still be running.
- A participant gets a random code. The next free place in the emptiest list is given out safely when two people start together. A dropout frees the place.
- The participant endpoint returns only an opaque id, the image, the audio and the questions. A test proves that no goal, condition, prediction or track name can be read from any response, header or URL.
- Answers are saved one by one, once. Repeats of the same answer are fine, conflicting ones are refused. A participant can withdraw with their code, which deletes their answers.
- Export to CSV and JSON joins the stored predictions on the server.
- Storage sits behind a `StudyStore` interface with a SQLite version and a shared test suite that a second version can reuse.
- Old build 0.1 sessions stay readable as practice data and can never enter a study export.

Limits: No names, emails or IP addresses stored. Operator routes stay on localhost and separate from participant routes.
Owns: `server/study/**`, `tools/study.mjs`, study route files, their tests.
Route type: backend. Depends on: T02.
