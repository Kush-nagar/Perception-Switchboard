# Status

Updated 25 December 2026, about 16:00. Nothing has been pushed. No paid calls were made.

## Merged into local `main`

| Task | Commit |
|---|---|
| T01 Baseline checks | `4226b94` |
| T02 Contracts and split | `946da1b` |
| T03 Scene library | `beecb03` |
| T04 Viewer adapters, and fixes | `16cd107`, `ecd3acb` |
| T05 Study engine | `6f952a4` |
| T06 Analysis lab | `3fa57b1` |
| T07 Blindness suite | `17eedd6` |
| Attention check | `9dc91e9` |
| Recognition question | `c5404e4` |
| T08 Participant pages | `cad93f3` |
| Pair contract (needed by T11) | `b14dbce` |
| T12 Scout | `db64d25` |

Try the participant flow with `node e2e/demo-study.mjs`. It uses demo material and deletes the answers when stopped with Ctrl+C.

## In progress

| Task | Branch |
|---|---|
| T09 Region light | `task/region-light-00569e` |
| Scout to study (candidate edits, study from picks) | `task/scout-to-study-e3f700` |
| T13 Results page | `task/results-page-c977d2` |
| T14 Hosted study | `task/hosted-study-99c719` |

## Next

1. T10 Director v2, when T09 has landed.
2. T11 Pressure study, when T10 and T14 have landed. It should accept more than 8 scenes: with 18 pairs from 8 scenes the original keeps coming back. Kushagra chooses the number before Study 2 is frozen.
3. T15 Report, when there is real study data.

## Still open

**Before anyone takes part**
- Approve the consent text. It is marked as a draft in `public/study/study.mjs` and names no contact.
- Listen to the demo: volume, and left and right.

**Gate G1**
- Groq passed the live check. Retry Gemini (HTTP 503) and OpenRouter (provider rate limit) with `node tools/live-check.mjs gemini,openrouter`, after setting the keys in that window.
- Confirm the Gemini model. No Study 1 Gemini scoring before that.

**Gate G2**
- Add and approve 12 scenes. `store` and `coast` are demo scenes only.
- Choose 3 calm and 3 tense tracks with a license that allows this use. Save each license page. The six tracks in the library are placeholders.

**Before the freeze**
- Read the cut-offs in `lab/switchlab/exclusions.toml`. Decided on 25 December: the fastest allowed answer stays at 1.5 seconds for now. Set the final limit from the pilot's real answer times, before the freeze.
- Decide whether the AI viewers also predict "bright". At 18 calls a day, Gemini needs at least 8 days for "inviting" alone and 16 for both.

**Later:** G3 (who takes part), G4 (push, hosting, public address), G5 (final go).
