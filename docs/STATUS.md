# Status

Updated 26 December 2026, about 01:25. All planned code (T01 to T14) is merged into local `main`. Nothing has been pushed, nothing is online, and no paid calls were made. All checks passed on `34be437`: build, type check, 170 app tests, 117 lab tests and the browser tests.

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
| T14 Hosted study (local only, nothing online) | `2624648` |
| Scout to study | `ee4aaff` |
| T09 Region light | `b06f23d` |
| T13 Results page | `cf73ee6` |
| Silent study text | `10402cc` |
| Miss per viewer | `ba3b43b` |
| T11, first half: Pair study | `38b3806` |
| Same side rule | `039f0de` |
| T10 Director v2 | `8a36ce6` |
| Studio clean-up | `9b2b446` |
| Study 2 power (simulated, `docs/study-2-power/power.md`) | `f5c58bf` |
| T11, second half: Pressure tool, for both designs | `34be437` |

Try the participant flow with `node e2e/demo-study.mjs`, or `node e2e/demo-study.mjs pairs` for Study 2. It uses demo material and deletes the answers when stopped with Ctrl+C.

## Next

T15 Report, README and demo. The final report needs real study data.

Groq passed the blindness suite on 26 December and the rules baseline failed it, as it should: `results/blindness/`. Gemini's run is not finished (HTTP 503). The two OpenRouter viewers have not been run. No scene is approved, and every human rating shown is simulated.

Changed on 26 December 2026: the held-out viewer is now `nvidia/nemotron-3.5-super-vl:free`. New is `omni` (`nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`), which also hears. It is scored in Study 1 and stays out of the Director and the panel, because both are from NVIDIA. They share one OpenRouter cap of 200 calls a day. Reasoning is off for both. What their documentation says is in section 9 of `docs/PLAN.md`.

Decided on 26 December 2026: the code is under the MIT license, with the name Kushagra. Photos, music and game screenshots are not covered and keep their own licenses, see `LICENSE-MEDIA.md`.

## Still open

**Before anyone takes part**
- Approve the consent text. It is marked as a draft in `public/study/study.mjs`, and in `public/study/pair.mjs` for the study of pairs, and names no contact.
- Listen to the demo: volume, and left and right.

**Gate G1**
- Groq passed the live check and the blindness suite. Finish Gemini's run with `node tools/blindness.mjs --viewers gemini`: 27 calls in all, two days.
- The two OpenRouter viewers, with `PS_OPENROUTER_API_KEY` set in that window. The account's privacy settings must allow free models that train on inputs.
  1. `node tools/live-check.mjs openrouter,omni`: 2 calls. "Heard sound" must be true for omni, and the reasoning tokens should be 0. A first try on 26 December got no answer: HTTP 503 for the held-out viewer, and omni did not answer within 2 minutes.
  2. `node tools/blindness.mjs --viewers openrouter,omni`: 36 calls, 9 for the held-out viewer and 27 for omni.
- See whether the OpenRouter account has ever bought 10 credits. If not, it gets 50 free calls a day instead of 1,000: enough for both steps on one day, but Study 1 then takes 5 days for these two instead of 2.
- Confirm the Gemini model. No Study 1 Gemini scoring before that.

**Gate G2**
- Add and approve 12 scenes. `store` and `coast` are demo scenes only.
- Choose 3 calm and 3 tense tracks with a license that allows this use. Save each license page. The six tracks in the library are placeholders.

**Before the freeze**
- Read the cut-offs in `lab/switchlab/exclusions.toml`. Decided on 25 December: the fastest allowed answer stays at 1.5 seconds for now. Set the final limit from the pilot's real answer times, before the freeze.
- Decide whether the AI viewers also predict "bright". At 18 calls a day, Gemini needs at least 8 days for "inviting" alone and 16 for both.

**Before Study 2 is frozen**
- Decided on 26 December: design B (4 versions, no budget of 8, no panel), 60 usable people and 12 scenes. Recruiting stops at 60 usable people, from counts only. With 12 scenes, Groq needs about 8 days. The simulated chances are in Study 2 of `docs/PLAN.md`.
- Decided on 26 December: anyone who picks the same side all 18 times is left out of the main analysis. Their data stays, and the result is shown with and without them.

**Later:** G3 (who takes part), G4 (push, hosting, public address), G5 (final go).
