# Status

Updated 28 December 2026.

**In short:** the software is built and tested. No human study has run. Every human rating shown in the app is simulated. Nothing is hosted online, and no paid API calls were made.

| | State |
|---|---|
| **Built** | The Studio with two directors, the Guard, the scene library, region light, the AI viewer adapters, the blindness suite, the study tools for Study 1 and Study 2, the participant pages, the analysis lab, the Scout, the Results page, and the hosted version of the study (tested on one computer only) |
| **Real** | The blindness suite results of the rules baseline (failed, as it should) and of Groq (passed): [results/blindness](../results/blindness/README.md) |
| **Study media** | 9 of 12 scenes and all 6 tracks are in the library and approved, with [credits](../library/CREDITS.md) |
| **Simulated** | All people, ratings and study charts. Also the chances of finding an effect in Study 1 ([plan](PLAN.md#study-1-light-and-sound)) and Study 2 ([simulation](study-2-power/power.md)) |
| **Open** | Both human studies, 3 of the 12 scenes, the consent text, hosting, and the live runs of Gemini, Omni and the held-out viewer |

The app tests, the lab tests and the browser tests pass. The [README](../README.md#how-it-fits-together) has the commands.

## What is built

The T numbers are the tasks of [the plan](PLAN.md#7-tasks).

| Task | Commit |
|---|---|
| T01 Baseline checks | `150ea99` |
| T02 Contracts and split | `bc80ed9` |
| T03 Scene library | `a64a201` |
| T04 Viewer adapters, and fixes | `ebbf6fb`, `f055d59` |
| T05 Study engine | `8ec0202` |
| T06 Analysis lab | `f7b8697` |
| T07 Blindness suite | `a311829` |
| Attention check | `7ee8f10` |
| Recognition question | `8c235ff` |
| T08 Participant pages | `df4cf78` |
| Pair contract (needed by T11) | `f6443a6` |
| T12 Scout | `bde91dc` |
| T14 Hosted study (local only, nothing online) | `0f7cf33` |
| Scout to study | `b3de503` |
| T09 Region light | `4fe8cfe` |
| T13 Results page | `f01f13e` |
| Silent study text | `e4114cc` |
| Miss per viewer | `1f6dca2` |
| T11, first half: Pair study | `2cbfdf1` |
| Same side rule | `150a92f` |
| T10 Director v2 | `d9c1c83` |
| Studio clean-up | `3af0c91` |
| Study 2 power (simulated, `docs/study-2-power/power.md`) | `7b020f3` |
| T11, second half: Pressure tool, for both designs | `2853df7` |
| Study 2 design B as the default | `5e79ab7` |
| Retry after a server error (HTTP 503) | `9a96fb4` |
| T15, first half: README, license and demo script | `9edd7e2` |
| No place veto | `90cab13` |
| Nemotron viewers: Omni and a new held-out viewer | `05155e5` |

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
- Add and approve the last 3 of 12 scenes, planned as Cyberpunk 2077 screenshots. 9 photos of real places were approved on 26 December 2026. `store` and `coast` are demo scenes only.
- Study 1 is not frozen, and its AI scoring does not start, before all 12 scenes are in and Kushagra says go.
- The 3 calm and 3 tense tracks are in and approved. Sources and licenses: [credits](../library/CREDITS.md).

**Before the freeze**
- Set the final cut-offs in `lab/switchlab/exclusions.toml`.
- Decide whether the AI viewers also predict "bright". At 18 calls a day, Gemini needs at least 8 days for "inviting" alone and 16 for both.

**Later:** G3 (who takes part), G4 (hosting and a public address), G5 (final go).
