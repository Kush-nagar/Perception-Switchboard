# Status

Paused on 25 December 2026, about 01:05. Nothing has been pushed. No paid calls were made.

## Merged into local `main`

| Task | Commit |
|---|---|
| T01 Baseline checks | `4226b94` |
| T02 Contracts and split | `946da1b` |
| Prompt and doc fixes | `df96610` |
| T03 Scene library | `beecb03` |
| T04 Viewer adapters | `16cd107` |
| Gemini cap: 18 a day, 4 a minute | `45a3dc3` |
| T06 Analysis lab | `3fa57b1` |
| Adapter fixes (key redaction, rate-limit pause) | `ecd3acb` |
| T05 Study engine | `6f952a4` |

## Unfinished

| Task | Branch | State |
|---|---|---|
| T07 Blindness suite | `task/blindness-suite-e0d200` at `0c3a203` | WIP commit. Probes, scorecards, panel and command are written. The new tests are missing, the panel and held-out protection have never run, and there is no review yet. |
| Attention check | `task/attention-check-e25640` at `6f952a4` | Design only, no code. |

Known problem: in the T07 checkout, Windows Application Control blocks `uv run pytest -q`. `uv run python -m pytest -q` works there, and the original command works on `main`. Solve this before merging T07, because the merge checks use the blocked command.

T07 also added a probe that is not in the plan: the real store photo must be recognized as a place. Without it, a viewer that always says "no place" would pass both picture probes.

## Next

1. Resume T07: write `test/blindness.test.mjs`, run the checks, review, merge.
2. Resume Attention check: build from its design, review, merge.
3. Start T08 Participant pages after Attention check has landed.
4. When T01 to T08 have landed: stop, short summary, and the command to try the app.

T09 to T15 have not started. T11's contract change is a separate task that lands before T11.

## Still open

**To decide**
- Places per list. The default is 10 in each of 4 lists, so at most 40 people. With any exclusion, 40 usable people is out of reach. Recommended: 15.

**Gate G1**
- Groq passed the live check. Retry Gemini (HTTP 503) and OpenRouter (provider rate limit) with `node tools/live-check.mjs gemini,openrouter`, after setting the keys in that window.
- Confirm the Gemini model. No Study 1 Gemini scoring before that.

**Gate G2**
- Add and approve 12 scenes. `store` and `coast` are demo scenes only.
- Choose 3 calm and 3 tense tracks with a license that allows this use. Save each license page. The six tracks in the library are placeholders.

**Before the freeze**
- Read the cut-offs in `lab/switchlab/exclusions.toml`. Decided on 25 December: the fastest allowed answer stays at 1.5 seconds for now. Set the final limit from the pilot's real answer times, before the freeze.
- Decide whether the AI viewers also predict "bright". At 18 calls a day, Gemini needs at least 8 days for "inviting" alone and 16 for both.
- Confirm when the answer timer starts. It must start with the scene and sound. Nothing measures it yet; Attention check defines it and T08 builds it.

**Later:** G3 (who takes part), G4 (push, hosting, public address), G5 (final go).
