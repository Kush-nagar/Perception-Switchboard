# Status

Updated 26 December 2026.

**In short:** the software is built and tested. No human study has run. Every human rating shown in the app is simulated. Nothing is hosted online, and no paid API calls were made.

| | State |
|---|---|
| **Built** | The Studio with two directors, the Guard, the scene library, region light, the AI viewer adapters, the blindness suite, the study tools for Study 1 and Study 2, the participant pages, the analysis lab, the Scout, the Results page, and the hosted version of the study (tested on one computer only) |
| **Real** | The blindness suite results of the rules baseline (failed, as it should) and of Groq (passed): [results/blindness](../results/blindness/README.md) |
| **Simulated** | All people, ratings and study charts. Also the chances of finding an effect in Study 1 ([plan](PLAN.md#study-1-light-and-sound)) and Study 2 ([simulation](study-2-power/power.md)) |
| **Open** | Both human studies, 12 approved scenes, 6 real tracks, the consent text, hosting, and the live runs of Gemini, Omni and the held-out viewer |

The app tests, the lab tests and the browser tests pass. The [README](../README.md#tests-and-checks) has the commands.

## What is built

The T numbers are the tasks of [the plan](PLAN.md#7-tasks).

| Task | Commit |
|---|---|
| T01 Baseline checks | `cc00667` |
| T02 Contracts and split | `4d38584` |
| T03 Scene library | `ae62eff` |
| T04 Viewer adapters, and fixes | `fdcaf99`, `84422b1` |
| T05 Study engine | `89a0452` |
| T06 Analysis lab | `77d6f92` |
| T07 Blindness suite | `df1414d` |
| Attention check | `71744c6` |
| Recognition question | `c9a55df` |
| T08 Participant pages | `eb7b2aa` |
| Pair contract (needed by T11) | `df9258f` |
| T12 Scout | `ba501af` |
| T14 Hosted study (local only, nothing online) | `d201c7e` |
| Scout to study | `1d838cc` |
| T09 Region light | `2fba89f` |
| T13 Results page | `ca32ee0` |
| Silent study text | `47e95aa` |
| Miss per viewer | `e17e8fb` |
| T11, first half: Pair study | `66afa03` |
| Same side rule | `5ff0ef6` |
| T10 Director v2 | `fabab1f` |
| Studio clean-up | `77f5a59` |
| Study 2 power (simulated, `docs/study-2-power/power.md`) | `571ae0d` |
| T11, second half: Pressure tool, for both designs | `c9d94a9` |
| Study 2 design B as the default | `7c242a9` |
| Retry after a server error (HTTP 503) | `448a50f` |
| T15, first half: README, license and demo script | `148b64e` |
| No place veto | `b46ac33` |
| Nemotron viewers: Omni and a new held-out viewer | `880856a` |

Try the participant flow with `node e2e/demo-study.mjs`, or `node e2e/demo-study.mjs pairs` for Study 2. It uses demo material and deletes the answers when stopped with Ctrl+C.

The second half of T15, the final [report](../REPORT.md), needs real study data.

## The AI viewers

| Viewer | Blindness suite |
|---|---|
| Rules baseline, no AI | Failed on 26 December 2026, as it should |
| Groq | Passed the live check, and the suite on 26 December 2026 |
| Gemini | Started, not finished: the provider answered with HTTP 503 |
| Omni | Not run yet |
| Held-out viewer (`openrouter`) | Not run yet |

A first live check of the two OpenRouter viewers on 26 December got no answer: HTTP 503 for the held-out viewer, and Omni did not answer within 2 minutes.

## Decisions

- **25 December 2026:** the fastest allowed answer stays at 1.5 seconds for now. The final limit comes from the pilot's real answer times and is set before the freeze.
- **26 December 2026:** the held-out viewer is `nvidia/nemotron-3.5-super-vl:free`. A new viewer, `omni` (`nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`), also hears. It is scored in Study 1 and stays out of the Director and the panel, because both are from NVIDIA. They share one OpenRouter cap of 200 calls a day. Reasoning is off for both. What their documentation says is in [section 9 of the plan](PLAN.md#9-models-and-limits).
- **26 December 2026:** Study 2 uses design B (4 versions, no budget of 8, no panel), 60 usable people and 12 scenes. Recruiting stops at 60 usable people, from counts only. With 12 scenes, Groq needs about 8 days. The simulated chances are in [Study 2 of the plan](PLAN.md#study-2-does-optimizing-against-an-ai-viewer-fool-it).
- **26 December 2026:** anyone who picks the same side all 18 times is left out of the main analysis of Study 2. Their data stays, and the result is shown with and without them.
- **26 December 2026:** Study 2 also compares the AI viewer's change in win rate with that of the rules baseline, as a secondary result. This was fixed before any data was collected. The formula is in [Study 2 of the plan](PLAN.md#study-2-does-optimizing-against-an-ai-viewer-fool-it).
- **26 December 2026:** the code is under the MIT license, with the name Kush-nagar. Photos, music and game screenshots are not covered and keep their own licenses, see [LICENSE-MEDIA.md](../LICENSE-MEDIA.md).

## Still open

The gates G1 to G5 are explained in [section 8 of the plan](PLAN.md#8-gates-what-only-kushagra-decides).

**Before anyone takes part**
- Approve the consent text. It is marked as a draft in `public/study/study.mjs`, and in `public/study/pair.mjs` for the study of pairs, and names no contact.
- Listen to the demo: volume, and left and right.

**Gate G1: live runs of the AI viewers**

Each viewer needs its own API key: `PS_GEMINI_API_KEY`, `PS_GROQ_API_KEY` or `PS_OPENROUTER_API_KEY`.

- Finish Gemini's run with `node tools/blindness.mjs --viewers gemini`: 27 calls in all, two days.
- Run the two OpenRouter viewers. The account's privacy settings must allow free models that train on inputs.
  1. `node tools/live-check.mjs openrouter,omni`: 2 calls. "Heard sound" must be true for omni, and the reasoning tokens should be 0.
  2. `node tools/blindness.mjs --viewers openrouter,omni`: 36 calls, 9 for the held-out viewer and 27 for omni.
- Check whether the OpenRouter account has ever bought 10 credits. If not, it gets 50 free calls a day instead of 1,000: enough for both steps on one day, but Study 1 then takes 5 days for these two instead of 2.
- Confirm the Gemini model. No Study 1 Gemini scoring before that.

**Gate G2: scenes and tracks**
- Add and approve 12 scenes. None is approved yet. `store` and `coast` are demo scenes only.
- Choose 3 calm and 3 tense tracks with a license that allows this use, and save each license page. The six tracks in the library are placeholders.

**Before the freeze**
- Set the final cut-offs in `lab/switchlab/exclusions.toml`.
- Decide whether the AI viewers also predict "bright". At 18 calls a day, Gemini needs at least 8 days for "inviting" alone and 16 for both.

**Later:** G3 (who takes part), G4 (hosting and a public address), G5 (final go).
