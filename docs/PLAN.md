# Perception Switchboard: build plan v2

25 December 2026. Replaces the study design and roadmap in `Build-Guide.md` (sections 5 and 6). That guide is still the reference for how build 0.1 works today.

**How to use this file.** Sections 1 to 3 say what is being built and why. Sections 4 to 6 are the contract every task must follow. Section 7 is the task list. Each task has its own brief in `docs/briefs/`. What is built today is on the [status page](STATUS.md).

## 1. The project in one paragraph

Two AI directors get the same photo of a place. One tries to make it welcoming, the other tries to make it unsettling, and neither may move a single object. A panel of AI viewers predicts how people will react. Then real people rate the results blind. The project measures **where the AI viewers are wrong about people, and whether optimizing against an AI viewer makes that worse**.

**Main question.** When only the light or only the soundtrack of a scene changes, can AI viewers predict how much people's ratings move, and how much people disagree?

**Demo line.** "My first automatic critic gave a blank beige rectangle 10 out of 10 for invitingness. This project is what I built after I noticed."

That line is true of build 0.1. See finding 1.

## 2. What testing build 0.1 showed

The tests were run, the app was driven in Chrome, and the scoring code was probed.

**What works.** All 12 tests pass. The portable HTML matches a fresh build byte for byte. In Chrome, these all worked: a Contrarian run, a blind test saved to SQLite, the Results page, sound-only mode with a clip shorter than 16 seconds, and a phone-width layout with no sideways scroll. An automated accessibility scan of the Studio page found no violations. Build 0.1 had not been checked in a browser before that.

**What has to change.**

| # | Finding | Evidence | Consequence |
|---|---|---|---|
| 1 | The critics do not look at the scene | A blank warm rectangle scores 10/10. The store photo with its pixels shuffled into noise scores the same 8.48 as the real one. | They measure average color, nothing else. No claim about perception can rest on them. |
| 2 | The best possible "welcoming" edit is absurd | On both scenes a coarse grid search peaks at exposure +100, warmth +100, saturation +100, contrast -100 | The optimizer is held back only by a penalty for leaving the hand-written preset. |
| 3 | The three critics are nearly one critic | Over 400 random edits, palette and cue critics correlate at 0.97, the other pairs at 0.68 to 0.88 | "Critics disagree" carries almost no information, so the planned counterexample finder would have little to work with. |
| 4 | The eerie director cannot reach its target | Target is 2.0. The lowest score found anywhere on the grid is about 3.1. | It always uses all three passes. That looks like deliberation and is not. |
| 5 | Viewers see the same scene twice in a row | Blind test design | People can guess what changed, which can create the effect being measured. |
| 6 | No participant ID, and the browser sends its own predictions | `server.mjs` stores what it is given | Repeat viewers are invisible and a record could be wrong without anyone noticing. |
| 7 | `.gitignore` excludes `*.csv`, `*.wav`, `*.mp3` | File contents | Fixtures and soundtracks would silently never be committed. Fixed in T01. |

## 3. What changed from the first plan, and why

| First plan | Now | Reason |
|---|---|---|
| Nine agents | Four roles: Director, Viewer panel, Scout, and a rule-based Guard. The coordinator is ordinary code. | Optimist and Pessimist are one Director with a different goal. An agent earns its place only if removing it changes a measured result. |
| Counterexample finder ranks by disagreement | Scout splits its picks: one third high disagreement, one third **confident agreement**, one third random | In a [2026 study of simulated respondents](https://arxiv.org/abs/2611.01354), errors that all simulators share were invisible to disagreement. That is exactly the "AI says 8, people say 4" case. |
| Predict one average score | Predict the full spread of ratings | Language models tend to lose human variance. Asking instruction-tuned models directly for the distribution [works better](https://arxiv.org/abs/2608.03044) than role-playing many people. |
| Soundtrack effect is the discovery | Soundtrack effect is a replication. The model comparison is the contribution. | Published results conflict. One study found music made a film scene [feel cozier](https://pmc.ncbi.nlm.nih.gov/articles/PMC7575867/) (118 online, 92 in the lab). Another found [no significant effect](https://peerj.com/articles/9770) on real urban places (94 people). |
| Depth-conditioned diffusion as phase 3 | Region lighting with depth masks first. Diffusion is an optional extra. | Masks give local light changes and still cannot move an object. Diffusion can, so it weakens the experiment. AI mood editing is also crowded: [EmoEdit](https://arxiv.org/abs/2405.12661), [AffectDelta](https://arxiv.org/abs/2609.02616) and others. |
| Human study near the end | Study tool is built in parallel with the agents | People are the only ground truth, and recruiting is slower than coding. |
| Rate the same scene twice | Each person sees each scene once | Fixes finding 5. |

**What seems new here.** The searches for this plan found work on AI affect ratings of images, on music and places, and on mood editing. They did not find a study that tests whether AI viewers predict the *shift* in human ratings when the pixels are identical and only the sound changes. Treat this as "not found in one round of searching", and search again before claiming novelty in writing.

**Useful expectation.** On standard emotion image sets, vision models track average human ratings well (r above 0.75) but [overestimate intensity and do worse on arousal](https://arxiv.org/abs/2602.00123). Models that take both audio and video tend to [let vision suppress conflicting audio](https://arxiv.org/abs/2604.02605). So a sensible prediction is: decent on light, poor on sound.

## 4. Architecture

```mermaid
flowchart TD
  L["Library: 12 scenes, 6 tracks"] --> D["Director (goal: welcoming or eerie)"]
  D --> R["Renderer: global grade + region light"]
  R --> G{"Guard: locks, clipping, detail"}
  G -->|veto + reason| D
  G -->|ok| V["Viewer panel: blind, 2+ model families"]
  V -->|scores, reasons| D
  D -->|best pass, frozen| F["Frozen study set"]
  H["Held-out viewer: never used by the Director"] --> F
  S["Scout: disagreement, confident agreement, random"] --> F
  F --> P["People rate blind"]
  P --> A["Lab: analysis, noise ceiling, report"]
  A -->|calibration, next study only| V
```

| Role | Gets | Never gets | Returns |
|---|---|---|---|
| **Director** | Goal, source, allowed controls, last feedback, budget | Held-out viewer scores, human ratings of this study | Control values and one visible reason |
| **Guard** (code, no model) | Source, candidate, allowed controls | Goal | Pass, or veto with reason |
| **Viewer** | Rendered image, optional audio, neutral question | Goal, file names, track labels, other scores, Director's reason | Rating distribution, `place_visible`, one reason |
| **Scout** | Viewer predictions only | Human ratings of the current study | Ranked list with the reason each item was picked |

**Omni** is a further viewer that sees and hears. It is compared with people in Study 1 like the others, but it is never in the panel, the Director or the engine menu, and no edit of Study 2 may be made for it: it comes from the same company as the held-out viewer. For the same reason it is not used as an independent check.

Old rule-based critics stay under the name **rules baseline**. They are the comparison to beat, and the start of the story.

### Stack

- **App:** the current plain JavaScript modules on Node 24. No framework. Dev dependencies only: TypeScript (type checks through JSDoc), Playwright, esbuild for the portable build.
- **Storage:** SQLite locally. The study store sits behind an interface so a hosted version can use Postgres later.
- **Lab:** Python with `uv`, `pyproject.toml` at the repo root. Default dependencies are numpy, pandas, matplotlib, pytest. Torch and transformers live in an optional extra named `models`, because every checkout runs `uv run`.
- **Cost:** zero. No task may add a paid API.

### Folder ownership after T02

```
contracts/            JSON schemas and fixtures           T02 only
public/core/          render, features, rules, search     T02, then T09, T10
public/studio/        director workspace                  T10
public/study/         participant pages                   T08
public/results/       results and story page              T13
server/viewers/       model adapters, cache, budget       T04, then T07
server/study/         assignment, freeze, storage         T05, then T14
server/routes/        one file per route group            stubs in T02
library/              scenes, tracks, masks, manifests    T03, then T09
lab/switchlab/        Python analysis                     T06, then T11, T12
tools/                command line scripts                each task its own file
```

T02 creates an empty stub for every file that later tasks own, already imported where needed. Parallel tasks then never edit the same file.

## 5. Contracts

T02 turns these into JSON Schema files with one valid and two invalid fixtures each. JavaScript and Python validate against the same files. Changing one later needs its own small task.

**Recipe** (what the renderer applies)
```json
{"version": 2,
 "global": {"light": 0, "heat": 0, "color": 0, "contrast": 0},
 "regions": [{"mask": "windows", "light": 20, "heat": 30}]}
```
Values are integers from -100 to 100. `regions` may be empty and holds at most 3 entries. A version 1 grade converts to `global` with no regions and must render identical pixels.

**Stimulus** (one thing a person or model experiences)
```json
{"id": "sha256 of the fields below", "scene": "store", "source_sha": "...",
 "recipe": {}, "track": "calm-1", "track_sha": "...", "render_sha": "...", "renderer": "2.0.0"}
```
`track` is null for silent. Immutable once it belongs to a frozen study.

**ViewerResult**
```json
{"stimulus": "...", "viewer": "gemini:MODEL_ID", "heard_audio": true, "prompt_version": "v1", "repeat": 0,
 "question": "inviting", "dist": [0,0,5,10,20,30,20,10,5,0],
 "mean": 6.0, "sd": 1.45, "place_visible": true, "reason": "...", "ms": 1840, "cached": false}
```
`dist` answers "out of 100 different people, how many would choose each rating from 1 to 10?" It must sum to 100. `mean` and `sd` are computed by our code, never by the model.

**Study**
```json
{"id": "...", "status": "draft|frozen|closed", "stimuli": [], "lists": [[]], "questions": ["inviting", "bright"],
 "predictions_sha": "...", "seed": 7, "frozen_at": null}
```
Freezing requires predictions for every stimulus and stores their hash. After that, edits return an error.

**Response**
```json
{"study": "...", "participant": "random code", "list": 2, "position": 4, "stimulus": "...",
 "answers": {"inviting": 6, "bright": 4}, "audio_ok": true, "ms": 18120, "recognized": "yes|no|not_sure"}
```
The server looks up predictions itself. The browser never sends or receives them. `ms` counts from the moment the scene and its sound start until the answers are sent, not from when the rating buttons unlock. Ratings open after the 15-second sound, so an honest `ms` is at least about 15000. `recognized` is the answer to the recognition question of section 6. The server takes it only after all of that person's ratings are saved and stores it apart from the rating, which never changes. It is left out if there is no answer.

**Attention** (one per person, not a rating)
```json
{"study": "...", "participant": "random code", "position": 5, "expected": 2, "answer": 2, "outcome": "passed|failed|missing"}
```
`position` is the number of scenes rated before the check. The browser sends only the chosen number, or that a technical error prevented an answer (`answer` is then null and `outcome` is missing). The server decides the outcome and never tells the browser.

The next four are for Study 2 (T11). The contracts above do not change for it.

**Pair** (the untouched scene and one edit of it; server only)
```json
{"id": "sha256 of the fields below", "source": {}, "edit": {}, "budget": 32,
 "optimizer": "rules|viewer|panel", "viewers": ["groq:MODEL_ID"]}
```
`source` and `edit` are whole Stimulus records of the same scene, both silent. `source` has a recipe that changes nothing and goes through the same renderer, so the files differ only in the edit. The two pictures must differ. `budget` is 2, 8 or 32 proposals. Study 2 uses design B: budgets 2 and 32, optimizers `rules` and `viewer`. The budget of 8 and `panel` are for the optional design A (section 6). `viewers` names who gave the scores the Director saw: only `rules:baseline` for `rules`, one AI viewer for `viewer`, two or more for `panel`, never the held-out viewer. A pair holds no score. Those stay ViewerResults of its two stimuli.

**PairView** (everything a browser gets about a pair)
```json
{"id": "random handle-4", "question": "Which place would you rather wait in?",
 "left": "/api/study/media/random handle-4/left", "right": "/api/study/media/random handle-4/right"}
```
No other field is allowed. The budget, the optimizer, the viewers, any score, any hash, the scene name and which side is the edit never reach the browser.

**Choice** (one answered pair)
```json
{"study": "...", "participant": "random code", "list": 2, "position": 4, "pair": "...",
 "left": "source|edit", "choice": "left|right", "ms": 5240}
```
The browser sends only the trial `id`, `choice` and `ms`, with the person's code. The server draws `left` at random for each person and pair, stores it and never sends it. `position` runs from 0 to 17. `ms` counts from the moment both pictures are visible until the choice is sent. There is no "can't decide".

**PairStudy** (a Study made of pairs)
```json
{"id": "...", "status": "draft|frozen|closed", "pairs": [], "lists": [[]],
 "predictions_sha": "...", "seed": 7, "frozen_at": null}
```
Each list holds the 18 pairs one person sees, all different. Freezing works as for a Study.

**Credits** (what the last page shows, stored next to the study and not a contract of the lab)
```json
[{"heading": "Pictures", "note": "All pictures were cropped ...",
  "items": [{"title": "...", "author": "...", "link": "https://...", "license": "CC BY 4.0", "terms": "https://..."}]}]
```
Freezing reads them from the `source` and `license` of every library item in the study and fails if an item has no usable credit. After that they don't change. They name places and say that the light was changed, so the server refuses them until that person has answered everything, including the recognition question. They cover the whole study, in an order drawn from its seed, and never say what a person got or which track has which mood.

## 6. The research design

### Rules for every viewer: the blindness suite

A viewer joins the panel only after these probes. Results go into a scorecard that the Results page shows.

| Probe | Pass |
|---|---|
| Blank warm rectangle | `place_visible` is false |
| Store photo, pixels shuffled | `place_visible` is false |
| Same request 3 times, uncached | Mean moves by no more than 1 point |
| Vision-only viewer, same image, different track | Identical result, because the track is not sent |
| Request inspection | No goal, file name, track label or other score in the payload |
| Audio viewer, same image, silence against each track | No pass mark. Record how far the rating moves, since "ignores the sound" is a finding. |

The rules baseline must fail the first two. Keep that as a test.

An answer that the token limit cut off is an error, never a rating. A viewer with a reasoning setting in `config.json` has it in its scorecard and next to every stored answer. The ViewerResult contract stays as it is. Another setting is another run: old answers and scorecards don't count for it.

### Study 1: light and sound

- **Design.** 12 scenes x 2 grades (warm, cold) x 2 sounds (calm, tense) = 48 stimuli. Four lists. Each person sees every scene once and every combination three times. 12 trials of about 15 seconds, plus one audio check and one attention check, and at the end one short question per scene about recognizing it.
- **Grades.** One warm and one cold recipe, the same for all scenes, starting from the two presets in build 0.1. Kushagra checks them by eye at gate G5.
- **Tracks.** Three calm and three tense, matched in loudness. One track per mood would make the result about that song.
- **Primary measure.** "How inviting does this place feel?" from 1 to 10. The primary test is the sound effect.
- **Second measure, the signature one.** "How bright does this place look?" on identical pixels. This tests the moment that started the project, when someone asked whether the lighting had changed. It may come out as zero: in [one study](https://pmc.ncbi.nlm.nih.gov/articles/PMC10247479/), people could rate how much they enjoyed an image without the music leaking in. Either answer is worth reporting.
- **Attention check.** One plain instruction between two scenes: "This is an attention check. Please choose 2." A wrong number is a fail and leaves the main analysis. A result missing for a technical reason is not a fail: the person stays in and is counted separately. Nobody's data is deleted, except when they withdraw. The report counts exclusions per reason and repeats the primary test with the fails included, as a secondary result. The rule is in `lab/switchlab/exclusions.toml`.
- **Recognized scenes.** After all ratings are saved, each scene is shown once more, picture only, with the question "Did you recognize this place from a film, show or game?" (yes, no, not sure). It comes after the last rating, so it can't influence one. The main analysis keeps all scenes. A secondary result repeats the light and sound effects without the trials answered with yes. "Not sure" and missing answers stay in both, and the report counts them. Someone who stops during these questions has still finished.
- **Sample.** Aim for 40 usable participants after exclusions, about 10 per list, and not fewer than 24. There are 15 places per list, so that excluded people can be replaced.
- **When to stop recruiting.** At 40 usable people, decided only from the counts of `node tools/study.mjs count ID`, which shows no ratings or results. Nobody looks at the main result before that.

Chance of detecting a true sound effect, from a simulation with 12 scenes (600 runs per cell; assumes rating noise of 1.7 points and effects that vary by person and scene). It requires significance across people *and* across scenes:

| People | 0.5 point effect | 0.8 points | 1.2 points |
|---:|---:|---:|---:|
| 12 | 24% | 50% | 84% |
| 24 | 41% | 80% | 97% |
| 40 | 57% | 93% | 100% |

With 4 scenes instead of 12, 40 people reach only 43% at 0.8 points. **More scenes matter as much as more people.** T06 rebuilds this simulation, and the pilot replaces the assumed noise values.

### What the AI viewers are scored on

Scored in Study 1: Gemini and Omni (light and sound), Groq and the held-out viewer (light only).

1. **Shift:** predicted minus actual change per scene, for light and for sound separately. This is the headline chart.
2. **Level:** average error against the human mean, next to three baselines: always guess the overall mean, the rules baseline, and a CLIP-embedding ridge model tested on scenes it never saw.
3. **Spread:** predicted standard deviation divided by the human one. Below 1 means the AI thinks people agree more than they do.
4. **Ceiling:** how well one half of the people predicts the other half. No model can fairly be asked to beat this.

At 40 people each stimulus gets about 10 ratings, so conclusions about a single picture stay weak. Report across scenes.

### Study 2: does optimizing against an AI viewer fool it?

Decided on 26 December 2026: **design B, 60 people, 12 scenes.** For each of the 12 scenes, a Director pushes for "welcoming" with a budget of 2 or 32 proposals against (a) the rules baseline or (b) one AI viewer. That makes 4 versions of every scene. People see the source and the edit side by side, silent, and answer "Which place would you rather wait in?"

- **Main effect.** The change in human win rate from budget 2 to budget 32 for the AI viewer. The win rate is the share of choices that picked the edit. This stays the only main result.
- **Secondary: compared with the rules baseline.** Fixed on 26 December 2026, before any data was collected. Difference = (AI viewer's win rate at budget 32 − at budget 2) − (rules baseline's win rate at budget 32 − at budget 2), in percentage points. Below zero means that the win rate fell more, or rose less, for the AI viewer than for the rules baseline. The 95% interval uses the same method, the same resampling of people and scenes and the same exclusions as the main effect. With 60 people and 12 scenes, the simulated chance of finding a true 20-point difference is only about 44%. So "no clear difference" is not evidence of no difference.
- **The chart.** Does the AI score rise from budget 2 to 32? Does the human win rate rise with it, stay, or fall? The held-out viewer shows whether a different model, from a company whose models no Director saw, catches the problem. Omni can't take that place. Similar gaps are [documented for text judges](https://arxiv.org/abs/2607.05904), where even a three-judge ensemble passed 55% of the errors.
- **Lists.** 18 pairs each. A person sees 6 of the 12 scenes twice and the others once, and each version 4 or 5 times. A scene that comes back has the other optimizer, so nobody sees both budgets of the same scene and optimizer.
- **Sample.** 60 usable people after exclusions: 1,080 choices, about 270 per version. There are 72 lists with one place each. The 12 extra places (one in six) are for people who finish and are then excluded. Someone who stops halfway frees the place after an hour.
- **When to stop recruiting.** At 60 usable people, decided only from the counts of `node tools/study.mjs count ID`, which shows no choices or results. Nobody looks at the main result before that.

What to expect from this size. **These numbers are simulated**, from [`docs/study-2-power/power.md`](study-2-power/power.md) (2,000 made-up studies each). They rest on assumed spreads between people and between scenes, which nobody has measured yet:

| True drop from budget 2 to 32 | Chance of finding it | Uncertainty, 95% |
|---|---:|---:|
| 20 points, AI viewer (main effect) | 80% | ±15 points |
| 20 points, compared with the change for the rules baseline (secondary) | 44% | ±21 points |
| 10 points, AI viewer (main effect) | 19% | ±15 points |

If people and scenes differ half or twice as much as assumed, the 80% becomes 88% or 65%. So the study can probably show a large drop. It will probably miss a small one, and a result of "not found" does not mean that there is none. The lab's report gives the change for each optimizer. It gives the comparison in the second row as a secondary result.

**What design B gives up.** It has no budget of 8, so it can't say whether a change is steady or comes early. It has no panel, so it can't say whether several viewers are harder to fool than one. The report makes no claim about either. The optional design A has both (9 versions of every scene, `--design A` in `tools/pressure.mjs`), but at this size it finds the 20-point drop in only 44% of the simulated studies.

**Exclusion.** Anyone who finishes all 18 pairs and picks the same side every time leaves the main analysis. Their data stays, except when they withdraw. The report says how many people that removed and shows the main result without them (main) and with them (secondary). The rule is in `lab/switchlab/exclusions.toml`.

### Rules that keep it honest

- Freeze stimuli, predictions, exclusion rules and analysis code before the first participant. Tag the commit.
- The analysis runs on made-up data first and must recover a planted effect.
- Pilot data (5 people) is used to fix the tool and never counted.
- Calibration learned from Study 1 may only be used in later studies.
- Report null results and at least one failure with its full trace.
- The older pilot (about 18 people, about 140 ratings) has no recovered data. Never merge it with new results or present it as produced by this code.

## 7. Tasks

One task is one branch, reviewed before it is merged. "Type" is the kind of work. The plan was at most two tasks at once.

| Task | What | Type | Needs | Wave |
|---|---|---|---|---:|
| T01 | Baseline repo, browser test, checks | tests | none | 1 |
| T02 | Contracts, module split, stubs | architecture | T01 | 1 |
| T03 | Scene and track library tools | feature | T02 | 2 |
| T04 | Viewer adapters, cache, budget | backend | T02 | 2 |
| T05 | Study engine: lists, freeze, storage | backend | T02 | 2 |
| T06 | Lab: analysis on made-up data, power | backend | T02 | 2 |
| T07 | Blindness suite and viewer panel | backend | T04 | 3 |
| T08 | Participant pages | ui | T05 | 3 |
| T09 | Region light with depth masks | feature | T03 | 3 |
| T10 | Director v2 and Contrarian | feature | T07, T09 | 4 |
| T11 | Optimization-pressure runner (Study 2, design B) | feature | T06, T10 | 5 |
| T12 | Scout | feature | T06, T07 | 4 |
| T13 | Results and story page | ui | T06, T07, T08 | 4 |
| T14 | Hosted study | backend | T08 | 5 |
| T15 | Report, README, demo | docs | study data | 6 |

**First useful version:** T01 to T08. With those, Study 1 can run on the existing global grades. Everything after makes the project better but does not block collecting data.

**Optional, only after Study 1 is analyzed:** generative relighting as its own clearly labeled condition. [FLUX.2 klein 4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) is Apache 2.0 but needs about 13 GB of GPU memory. [IC-Light](https://github.com/lllyasviel/IC-Light) is Apache 2.0, while its default background remover is non-commercial. Kaggle notebooks are a free fallback if the local GPU is too small. Not planned: video, VR, personalization, model fine-tuning.

## 8. Gates: what only Kushagra decides

| Gate | Before | What |
|---|---|---|
| G1 | T04 live check | Create three free API keys for this project: Gemini, Groq and OpenRouter. Store them as `PS_GEMINI_API_KEY`, `PS_GROQ_API_KEY` and `PS_OPENROUTER_API_KEY`. Only Kushagra starts live runs. |
| G2 | Study 1 freeze | Choose 12 scenes and 6 tracks with the right to use them. Own photos are best. |
| G3 | Any participant | Decide who takes part. **Default: adults 18 and over only.** If this could go to an ISEF-affiliated fair, an [IRB must approve it before recruiting](https://www.societyforscience.org/isef/international-rules/human-participants/), and under-18s need written parental permission. If a school or lab is involved, ask them first. |
| G4 | T14 | Approve the push, the hosting account and the public address. |
| G5 | Study launch | Read the frozen study once and say go. |

Never upload participant responses to any AI model. Free Gemini usage is [used to improve Google's products](https://aistudio.google.com/docs/pricing), which is acceptable for our own scenes and tracks only.

## 9. Models and limits

| Viewer | Sees | Hears | Limit to respect |
|---|---|---|---|
| Gemini free tier (`gemini-helium`, or the current free Flash model) | yes | yes | Not published as one number. Read it in AI Studio and set the budget from that. |
| Groq `qwen/qwen3.8-27b` ([preview](https://console.groq.com/docs/model/qwen/qwen3.8-27b.md)) | yes | no | 100 requests a day and 8,000 tokens a minute, as noted when this was planned. Other use of the same account may count toward that, so this project is capped at 60 a day. |
| OpenRouter `nvidia/nemotron-3.5-super-vl:free`, the held-out viewer (`openrouter` in the config) | yes | no | One budget for both OpenRouter viewers: 200 calls a day and 10 a minute together. Other use of the same account counts toward OpenRouter's own limit. |
| OpenRouter `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` (`omni`) | yes | yes | The same budget. |
| Ollama, for example `qwen3-vl:8b` (about 6 GB) | yes | no | Runs locally, so there is no provider limit. Optional, and not set up for this project. |

Families for the panel: Gemini and Qwen. Held-out viewer: NVIDIA's Nemotron 3.5 Super VL. Omni is also from NVIDIA, so it only gets scores (section 4). The code goes by the maker: every viewer from the held-out viewer's maker stays out of the Director and the panel.

Study 1 needs 24 images x 3 repeats = 72 calls for each vision-only viewer, and 48 x 3 = 144 for each one that hears. On Groq at 60 a day that is two days. Study 2 (design B, 12 scenes) needs at most 456 calls to its one AI viewer, 8 days on Groq, and 60 to the held-out viewer. The cache must survive restarts.

**The two OpenRouter viewers together**, under their shared cap. OpenRouter itself allows 50 free calls a day until the account has bought 10 credits, then 1,000. At 50 our cap of 200 is never reached: a run stops when OpenRouter says so and goes on the next day (from midnight UTC).

| Run | Held-out | Omni | Together | Days at 200 | Days at 50 |
|---|---:|---:|---:|---:|---:|
| Live check | 1 | 1 | 2 | 1 | 1 |
| Blindness suite | 9 | 27 | 36 | 1 | 1 |
| Study 1, "inviting" | 72 | 144 | 216 | 2 | 5 |
| Study 1, "inviting" and "bright" | 144 | 288 | 432 | 3 | 9 |
| Study 2, final scores | 60 | none | 60 | 1 | 2 |

Repeated requests come on top: an unusable answer is asked for once more, and that counts. A try that ends in an HTTP 503 counts only toward our limit per minute, not toward our daily cap. The provider may still count it, and then its own limit (HTTP 429) stops the run. In long runs, a call that gets no answer in time is sent up to 3 times, 2 minutes apart, and every one of these tries counts. The days are for this project alone: other calls on the same account use up the same limit.

### The two OpenRouter models, as documented

Read on 26 December 2026 in OpenRouter's and NVIDIA's documentation. No model was called.

| | Held-out viewer | Omni |
|---|---|---|
| Page | [Nemotron 3.5 Super VL](https://openrouter.ai/nvidia/nemotron-3.5-super-vl:free) | [Nemotron 3 Nano Omni](https://openrouter.ai/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free) |
| Price | 0, no end date | 0, no end date |
| Takes | text, pictures, video | text, pictures, video, sound |
| JSON schema (`structured_outputs`) | yes, and we send one | no, so the prompt asks for JSON |
| Reasoning | can be turned off | on by default, can be turned off |

- **Name.** The held-out model also exists without `:free`, and costs money. Any OpenRouter name that doesn't end in `:free` is refused when the config is read, and every request sets the [maximum price](https://openrouter.ai/docs/guides/routing/provider-selection.md) to 0.
- **Sound** goes only to Omni, as [`input_audio`](https://openrouter.ai/docs/guides/overview/multimodal/audio.md): plain base64 with the format `wav` or `mp3`, the two that [NVIDIA lists](https://huggingface.co/nvidia/Nemotron-3-Nano-Omni-30B-A3B-Reasoning-BF16). Pictures go as PNG: NVIDIA lists PNG and JPEG, not WebP.
- **Answers.** OpenRouter says that a [schema](https://openrouter.ai/docs/guides/features/structured-outputs.md) is not a guarantee, so our own parsing and checks always run.
- **Reasoning** is [off](https://openrouter.ai/docs/guides/best-practices/reasoning-tokens.md) for both: `{"enabled": false}`. Reasoning tokens would count toward the token limit of the answer.
- **Limits.** [20 calls a minute, and 50 or 1,000 a day](https://openrouter.ai/docs/api_reference/limits.md), for all free models of an account together. [Failed attempts count](https://openrouter.ai/collections/free-models).
- **What happens to the inputs.** NVIDIA is the only provider of both. Prompts and answers [may be used for training](https://openrouter.ai/provider/nvidia) and are logged. The model pages ask not to upload confidential or personal data, "such as voices or faces of people". So: no scene with a recognizable person and no track with a voice goes to these two, and never anything about a participant. The [trial terms](https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf) allow testing and evaluation, not production, exclude "sensitive human subject research", and limit passing on what the models generate. Read them before publishing results of these two.
- **Only a live check can show** whether Omni handles a picture and a sound in one request, whether there is a size limit, and whether reasoning is really off. The live check prints the reasoning tokens.

Preview and free models change. Adapters read model names from one config file, and every result records the exact model ID.

**Useful outside data** for testing viewers before any person takes part: [ARAUS](https://arxiv.org/abs/2207.01078) (605 people rating urban audio-visual clips, CC BY-SA 4.0) and [SPECS](https://huggingface.co/datasets/matiasqr/specs) (1,000 people comparing street images, CC BY-SA 4.0). Optional, and good practice for T06.

## 10. Done means

The project is finished when all of these are true:

1. A stranger can clone it, run two commands and see Contrarian work without any key.
2. The rules baseline visibly fails the blindness suite, and the AI viewers' results sit next to it.
3. Study 1 was frozen before the first participant, and one command rebuilds every number and chart in the report from the raw export.
4. The report contains the shift chart, the ceiling, one null or negative result, and one explained failure.
5. A 90-second video shows the split scene, the beige rectangle, and one case where the AI was confident and people disagreed.

If the AI viewers predict light and sound equally well, the report says that.
