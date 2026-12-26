> This guide describes build 0.1. The current plan is [docs/PLAN.md](docs/PLAN.md); where they differ, the plan wins.

# Perception Switchboard | Engineering and experiment guide

**Build 0.1 · Local research studio · December 2026**

A director gets a photograph of a corner store and the brief “make me want to walk in.” A second director gets the same photograph and the opposite brief. Both can change exposure and color. Neither can move the entrance, add a person or change the camera. A viewer rates both versions without seeing either brief. How often do the directors win, and when do the critics confidently get the viewer wrong?

That question gives this project a clear technical purpose. The strongest demo is a run someone else can reproduce, with a prediction made before the rating and enough information to explain a miss.

## 1. Run the project

| Edition | Open it | Storage | Available engines |
|---|---|---|---|
| Portable | Download the HTML file and open it in a modern desktop browser with JavaScript enabled | Browser local storage | Search, rule-based critics and local ridge model |
| Development | Extract the source, open the folder containing package.json, run the commands below | data/sessions.db in SQLite | All portable features plus an optional local vision model |

```powershell
node --version
node --test
node server.mjs
```

Use Node 24. The project uses built-in modules. A SQLite experimental warning can appear. Open [http://127.0.0.1:4173](http://127.0.0.1:4173). Press Ctrl+C in the terminal to stop. If that port is occupied, set `$env:PORT="4180"` before starting and open the matching address. Run `node bundle.mjs` after edits to rebuild the portable file. Do not edit the generated bundle by hand.

Treat each edition as its own workspace. Browser ratings do not sync with SQLite. An HTML preview inside another app may restrict scripts or storage. Opening the downloaded file locally provides the intended experience. Export JSON before clearing browser data or moving the HTML file.

### The first five minutes

1. Select **After hours**. Put the shop door near the middle of the split when you compare. The door frame and crosswalk should align precisely.
2. Select **Contrarian** and **Visual mix**. Run both directors. Inspect each pass under Agent notebook. The winning pass has a checkmark. Save the run JSON before touching a slider.
3. Switch to **Solo** and **Light only**. Exposure becomes the only editable control. Try the direction again. The constrained agent may miss its target. That is a valid outcome.
4. For a controlled manual comparison, move a slider to establish A, click **Set B as A**, then edit B. A stays fixed. Changing the scene, mode or condition resets both grades.
5. For **Sound only**, select two distinct audio clips you have the right to use. Set expected cue tags before collecting ratings. To make a fully image-only baseline leave both unlabeled. The displayed frame is identical. Use headphones and prepare equal-duration, loudness-matched excerpts outside the app. No soundtrack comes bundled.
6. Use **Start blind test** with a fresh viewer. They opt in and see each trial in random order. Audio trials enable ratings at the end of the clip or after approximately 16 seconds. A complete pair is saved together, then the viewer can pass the device back.
7. Use **Results** to inspect sessions. Export JSON for trace analysis and CSV for spreadsheets. A practice session becomes a real row, so delete practice rows before research and rerun the director to clear their influence.

### What this release actually does

| Capability | Current boundary |
|---|---|
| Scene control | Two original stills or local JPEG, PNG and WebP imports under 15 MB. Center-cropped to 1280 × 720. No video timeline. |
| Editing | Pointwise RGB transformations. Exposure, temperature, saturation and contrast. No diffusion or depth model in this release. |
| Agent decision loop | Up to three proposals-and-review rounds per director. Local search always runs. An optional local vision model can add plans and critiques. |
| Audio | Two user-selected clips under 25 MB each. Playback is real. The scoring function reads a user-supplied cue tag, never the waveform. |
| Human testing | One person at a time on a shared device. The UI hides targets and predictions. The host and developer can still inspect state. |
| Learning | A regularized regression fits after eight individual ratings. Predictions are hypotheses. The minimum unlocks computation, not scientific validity. |
| Persistence | Scores, order, settings, feature vectors, hashes, optional briefs and pass traces. No raw imported imagery or audio persists in the database. |
| Delivery | Local development server and portable HTML. No sign-in, cloud hosting, public study links or synchronized clients. |

## 2. System map

```mermaid
flowchart TD
  S["Scene and condition"] --> D["Director proposes controls"]
  D --> R["Pointwise renderer"]
  R --> G{"Allowed controls and clipping?"}
  G -->|Reject| D
  G -->|Accept| C["Cue critics rank proposals"]
  C --> V["Optional blind vision critique"]
  V --> Q{"Target met or budget spent?"}
  Q -->|Revise| D
  Q -->|Finish| B["Freeze best pass"]
  B --> H["Randomized human pair"]
  H --> P["Store both ratings"]
  P --> E["Report disagreement and error"]
  P --> L["Fit for future runs"]
  L --> C
```

Each director has its own trace. Contrarian runs the two searches sequentially to bound local inference load. A failed second run does not publish a half-complete new pair. The UI keeps the previous successful result. In Solo the source is a fixed reference, so the viewer model is called only for B. Use Contrarian for symmetric model comparisons.

### Where to change things

This table describes build 0.1. The three large files are now split into the folders of [docs/PLAN.md](docs/PLAN.md), section 4. The fixed critics are now called the rules baseline and live in `public/core/rules.mjs`.

| File | Owner in the design | First useful modification |
|---|---|---|
| public/engine.mjs | Pure rendering, features, critic priors, search and statistics | Add a new judge behind the same feature contract and test its blind spots. |
| public/app.mjs | State, imports, preview, model dispatch, consent and reports | Add a frozen study queue and reproducible assignments. |
| public/index.html and style.css | Studio, report and dialogs | Add keyboard rating shortcuts and a separate host screen. |
| server.mjs | HTTP allowlist, request validation, Ollama bridge and SQLite | Add schema migrations and separate study creation from rating submission. |
| bundle.mjs | Single-file export | Rebuild and test after module restructuring. It currently joins the two known modules. |
| test/ | Engine, model contract, database, API and transcript recovery tests | Add real-browser acceptance tests with an isolated database. |
| tools/recover-chats.mjs | Offline reader for a local chat export | Use with local exports only. It is independent of the product. |
| .github/workflows/check.yml | Node tests and portable build | Require passing checks before merging changes. |

### Why a deterministic renderer comes first

The experiment requires a comparison you can defend. A pointwise transform can change how bright the door looks, but it cannot move the door. Mathematically, each output pixel is a function only of the corresponding input pixel and four coefficients. The rendering pipeline never samples a neighboring coordinate. The initial crop is shared across both arms.

This does not guarantee equal visibility. Deep shadows can hide the doorway even if its geometry is fixed. The clipping guard estimates the fraction of pixels whose luminance falls below 0.016 or above 0.984. A proposal exceeding the source fraction by more than six percentage points is rejected. That threshold is an engineering default. Record comparisons at other thresholds before treating it as optimal. Manual slider edits bypass the automatic guard.

## 3. Agents with explicit responsibilities

### Director

Inputs are a source, mood, allowed controls, soundtrack cue, an optional learned model and a budget. The first pass begins with a hand-authored look. The director samples nearby legal changes, considers a feedback-directed move, and keeps the best admissible result across passes. Step sizes are 24, 14 and 7 control units. A vision-enabled director adds one proposal per pass. Illegal axes are projected back to zero.

| Goal | Initial exposure / temperature / saturation / contrast | Invitingness target |
|---|---|---|
| Welcoming | 35 / 55 / 12 / −15 | 8.6 |
| Eerie | −42 / −64 / −38 / 32 | 2.0 |
| Nostalgic | 12 / 55 / −27 / −32 | 6.8 |
| Lonely | −24 / −43 / −50 / 5 | 3.3 |
| Energetic | 26 / 21 / 62 / 18 | 6.6 |

These are starting hypotheses. The one-dimensional rating cannot distinguish nostalgia from energy. Treat the latter three looks as creative presets. Evaluate only welcoming versus eerie with the existing invitingness question. For a real nostalgia experiment, add a separately labeled nostalgia item, matching critic and outcome schema.

### Critics and continuity

| Role | Sees | Does not see | Output |
|---|---|---|---|
| Exposure critic | Luminance, color aggregates, tonal spread | Goal, audio, viewer data | Fixed visual score |
| Palette critic | Same visual summary with more weight on red-blue balance | Goal, audio, viewer data | Second visual score |
| Cue critic | Visual summary plus a declared −1, 0 or +1 track prior | Waveform and human outcomes | Joint heuristic score |
| Learned critic | Feature vector and a fit from earlier sessions | Current answers | Ridge prediction |
| Vision viewer, optional | Candidate thumbnail and neutral question | Target, soundtrack, director rationale, other scores | Independent image score and short visible reason |
| Continuity guard | Allowed axes, source and candidate luminance | Requested mood | Veto or pass |

The fixed critics are intentionally simple and correlated. Calling three scoring functions does not create three independent human perspectives. The local vision integration adds two separate model roles. They may use the same weights and share biases even with separate requests.

The seven regression features are a constant, centered luminance, red–blue difference, centered chroma, centered luminance spread, a human-assigned soundtrack tag and its interaction with red–blue difference. The fixed prior is the mean of three heuristic scores. When the learned critic is available it contributes 30% and the prior contributes 70%. The model uses an L2 penalty of 2 around a 5.5 baseline. It is refit locally from completed pairs.

For each candidate the loss is absolute target error plus 1.4 times mean normalized deviation from the style seed plus 0.03 times clipped percentage points. The vision viewer reviews just the locally winning candidate for each pass. Its score is averaged equally with the local prediction before comparing complete passes. The loop stops within 0.15 points of the target or after three rounds. The exact weights are testable defaults. A candidate can improve the score while making the human experience worse.

### Optional local vision path

Use a locally installed vision-capable Ollama model that supports structured output. The server does not fetch weights. Replace the placeholder with the model name installed on your machine.

```powershell
ollama list
$env:PS_MODEL = "YOUR_INSTALLED_VISION_MODEL"
node server.mjs
```

Select **Vision** in the engine menu. Try “Keep enough detail to see the entrance. The store should feel like a place I could wait for a ride.” The text brief is for the director. The local renderer has only global controls, so requests for localized window edits can fail.

The server sends a 256 × 144 JPEG to the loopback model endpoint with a JSON schema. The director receives the target, control mask, current settings and previous feedback. The viewer receives a separate request with the candidate and a neutral question. The app validates bounds and rejects malformed output. There is one inference slot, a 60-second timeout per request and at most 12 calls for a complete two-director run. A model failure surfaces an error. Switch to local search explicitly to run without it.

The adapter was checked with mocked structured responses. Live inference requires an installed local model and remains to be validated on that machine. See [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs) and [image inputs](https://docs.ollama.com/capabilities/vision).

### A useful next agent

Build a **counterexample finder**. Its job is to select an informative next test, not to increase the director score. For a fixed scene, rank candidates by disagreement between the visual baseline and the learned critic. Filter near-duplicates and reserve half of the slots for a random control sample. Hide the selection reason from viewers. Compare errors on a separate, randomly sampled test set. Otherwise, choosing only difficult cases biases your estimate of general performance.

## 4. Data model and service contracts

The local server binds to 127.0.0.1. It serves an explicit list of assets, checks the host and browser origin, requires JSON on writes and uses parameterized SQLite statements. The database has one row per complete session. A client-generated UUID is the primary key. Identical retries return success. Conflicting payloads with the same ID return 409. A crash after the first answer leaves no partial session in storage.

| Request | Expected behavior |
|---|---|
| GET /api/state | Returns model name and saved records. Intended for the operator. |
| POST /api/infer | Accepts role, base64 JPEG and context. Returns a bounded recipe or score with rationale. 503 when busy or disabled, 502 on inference failure. |
| POST /api/sessions | Validates a paired session. Returns 201 for new, 200 for an identical retry, 422 for inconsistent arms. |
| DELETE /api/sessions/{id} | Removes one session. The UI asks before deleting. |

The following abbreviated example illustrates the record structure. It is synthetic and is not seeded in the app.

```json
{
  "id": "66752975-5f0a-4a60-b032-f328a57b10c8",
  "time": "2026-12-24T18:00:00Z",
  "scene": "store",
  "condition": "Sound only",
  "engine": "cue-search",
  "order": "BA",
  "arms": [
    {"goal":"Source","track":"track-one","g":{"light":0,"heat":0,"color":0,"contrast":0},"x":[1,0,0,0,0,-1,0],"score":4.87,"y":4},
    {"goal":"Audio B","track":"track-two","g":{"light":0,"heat":0,"color":0,"contrast":0},"x":[1,0,0,0,0,1,0],"score":6.13,"y":6}
  ]
}
```

Arms always store A then B even if the viewer saw B first. A score is the prediction fixed before the viewer responds. The field y is the actual rating. In real exports the imported scene and track IDs are content hashes. A hash identifies a file and is not a copy of it. Keep authorized originals in a separate private folder for reproduction. An export may contain free-text briefs or model replies, so inspect it before sharing. The current UI exports data but does not import past sessions.

This local API trusts the operator. Requests can contain fabricated scores and control metadata. Before external studies, move assignment and recipe verification to a server-owned immutable study definition. Never expose the operator state route or local model bridge to unauthenticated participants.

### A production schema to implement later

| Entity | Keys and invariant |
|---|---|
| Scene | scene_id, source_digest, asset_uri, crop, rights_note. A changed crop creates a new revision. |
| Variant | variant_id, scene_revision, grade_json, render_digest, track_digest, renderer_version. Immutable once enrolled. |
| Run | run_id, goal, model_digest, prompt_version, parameter_json, budget, status, chosen_variant_id. |
| Pass | run_id plus pass_index, candidate_json, score_json, veto_reason, latency_ms. Append only. |
| Study | study_id, frozen_conditions, primary_question, randomization_seed, eligibility, retention_date. |
| Assignment | assignment_id, study_id, pseudonymous_subject_id, ordered_variant_ids, issued_at. Unique per intended comparison. |
| Response | assignment_id plus position, rating, audio_completed, duration_ms. Reject repeats, write the pair in one transaction. |

A public collector should only return the next blinded item and accept one assigned response. Use opaque assignment identifiers, short-lived access, limits on submissions, a separate researcher login and a withdrawal mechanism. Treat public hosting as a separate release with its own validation.

## 5. An experiment worth demonstrating

### The first study

**Primary question.** On a fixed image, how much does the same person's invitingness rating change between two preselected soundtracks?

Choose only media you are allowed to use. Pick a pair of equal-duration tracks, level-match them, and fix device volume across trials. Randomize which is heard first. Use the same headphones and display. Keep A and B consistently assigned to the same track identities across viewers. In the analysis, order means presentation order, not the definition of A and B.

Use a neutral prompt such as “How inviting does this place feel?” Collect 1–10 responses before any explanation. Brief viewers that they can quit. Do not ask for names. Do not let them watch the director or earlier results. Record whether playback succeeded. The current UI waits for playback before enabling a sound rating, but cannot verify audibility or headphone use.

| Condition | A | B | Supported interpretation |
|---|---|---|---|
| Sound only | Neutral still and track 1 | Same still and track 2 | Difference for this pair of recordings |
| Light only | Fixed exposure | Adjusted exposure | Effect of the chosen global exposure operation |
| Palette only | Fixed palette | Temperature and/or saturation edit | Joint palette effect. Change just one slider for finer isolation. |
| Visual mix | Fixed source or first director | Other visual grade, silent | Effect of a visual package |
| Combined | Grade 1 plus track 1 | Grade 2 plus track 2 | Effect of the package. Individual causal contributions remain unknown. |

For an interaction test, explicitly build the full crossing of two fixed grades and two tracks. The interaction is the soundtrack difference under grade 2 minus the soundtrack difference under grade 1. Implement a four-arm frozen queue first. The current pair UI alone cannot automate balanced factorial assignment. Do not infer the interaction from a single combined pair.

### What to measure

Compute Δ = rating B − rating A for each pair. Preserve signed direction. Besides the average, show the number favoring A, tying and favoring B. For example, +4, −4 and 0 average to zero. Only one person reported a tie. Ask whether the divergent viewers heard different things before concluding the change failed.

For a prediction made before a trial, absolute error is the distance from the human score. Mean absolute error (MAE) averages those distances. A practical example is a predicted 8 and a human 5, which gives 3 points of error. The session report uses recorded predictions. The unseen-scene table refits the ridge model separately on all *other* scenes. It evaluates a training mean, visual rules, cue rules and ridge on identical eligible held-out rows. It does not score the entire vision workflow or show generalization to new people.

**Minimum viable evaluation procedure**

1. Freeze the renderer version and stimulus list. Keep separate data for development and final evaluation. Do not let the director adapt the evaluation stimuli after seeing test answers.
2. Collect independent pilot sessions on several different environments. Watching repeated responses from one friend is not equivalent to recruiting new people. The app counts sessions and does not track participant identities.
3. Add a pseudonymous participant code with consent before longitudinal testing. Split by both scene and participant when claiming generalization to unseen people and places. Keep all nearly identical crops in one fold.
4. Compare all systems on the exact same rows. Record MAE, proportion of correct preference directions excluding ties, tie frequency, median inference time, veto frequency and model call count. Separate exploratory subgroup findings from the primary result.
5. For uncertainty, resample whole participants with their paired responses rather than treating every rating as independent. If scene coverage is sparse, also report per-scene results. The present UI has no participant-level intervals.
6. Publish at least one failure, its full trace and the next test. A model that favors warm alleys can miss visibility of exits. Compare similar warmth on a wide street and a narrow passage.

### Proving the agents help

| System | Hold fixed | What it tests |
|---|---|---|
| One-shot preset | Same scene and style seed | Is search necessary at all? |
| Search with picture cues | Same goals and budget, sound tags zero | Can visual summaries improve the preset? |
| Search with cue labels | Same image, frozen human-assigned labels | How useful is a manually supplied audio prior? |
| Vision proposal only | Same search and renderer, disable vision viewer in an experiment branch | Does the director add useful candidates? |
| Vision proposal plus critique | Same request budget tracked per arm | Does a second model pass improve human outcomes enough to justify latency? |
| Learned critic | Fit only on earlier training data | Can feedback improve prediction on held-out scenes? |

These are planned ablations. The current engine menu exposes local search and the optional full vision loop. Add explicit switches for the rest and log the configuration. Do not compare the final heuristic objective with itself and call that an improvement in human perception.

## 6. Roadmap in dependency order

The following is a proposed development plan. Treat the acceptance checks as definitions of done.

### Milestone 1 · Understand the baseline

- Rebuild the portable app, run the test suite and trace one pass by hand. Change a loss weight, predict what will happen, and verify on both supplied scenes.
- Collect a few opt-in practice pairs and inspect the JSON. Write a fixture that reproduces a rating order bug or a model failure that was actually observed.
- Finish when every column of a trace is explained and one selected edit can be reproduced from the source and controls. Add a browser test for reload, consent, cancellation and split alignment.

### Milestone 2 · Make the vision agent accountable

- Configure an installed model. Log model digest, prompt version, call duration and request count. Add cancellation, a total deadline and a per-run partial trace for failures. Keep bounded structured actions.
- Show the model’s proposed control values beside the selected ones. Count proposal acceptance. Add a mode that turns off feedback while keeping candidate count equal.
- Finish when a real trace shows which suggestion changed an edit, which proposal was rejected and why, and the loop recovers cleanly after a model service outage.

### Milestone 3 · Build a real evaluation pipeline

- Freeze assets and study definitions. Assign anonymized viewer codes with consent. Add counterbalanced blocks and downloadable per-scene plots.
- Implement an image-only semantic baseline with fixed candidate descriptions. Cache embeddings by source hash and model revision. Verify identical audio-only frames have identical visual scores.
- Add actual audio descriptors using authorized clips, then compare their predictive value to the simple manual cue tag. Keep track identity grouped across folds. Never let the filename reveal the intended mood to the evaluator.
- Finish when a single command can regenerate the benchmark from a versioned, consented dataset with baselines, split manifest and uncertainty estimates.

### Milestone 4 · Reintroduce generative editing

Start with a worker separate from the browser and the rating service. Use an image-to-image pipeline with a fixed source reference, one cached depth estimate, restricted edit masks and a fixed seed per comparison. Store model and scheduler versions, strength, prompt, negative prompt, control weights and output digest. Require explicit operator approval before admitting a new generation into a study.

Use a continuity test set with clean color edits and deliberately altered examples such as a missing door or shifted curb. Measure aligned edge overlap, keypoint displacement and changed object count. Thresholds should come from labeled validation pairs. An edge metric alone can confuse a new shadow with a new wall. Send uncertain cases to manual review. Keep generative outputs out of the strict sound-only path.

A job should have queued, running, accepted, rejected, failed and canceled states. Key retries by normalized source, model, controls and seed. Write assets before marking a job complete. Recover abandoned jobs with leases. Put a retry limit on transient failures. Do not retry rejected content or silently substitute a different model.

### Milestone 5 · Release a portfolio-quality study

Deploy only after separating authoring from participation. Serve a read-only public demo with original media and an isolated disposable dataset. Keep study records private. Add migration tests, backup and restore, request budgets and feedback on errors. For video, begin with one short original locked-camera shot, apply a single grade across frames, and test for continuity and audio sync before considering generative video.

## 7. Showing the project

**Opening line.** “I wanted to know whether changing a soundtrack could make someone think the lighting changed. I built a studio that can hold every pixel fixed and record what the viewer actually says.”

**A 90-second walkthrough**

| Time | Show | Explain |
|---|---|---|
| 0–15 s | The rainy shop and the split | Align the doorway and ask which side feels inviting. |
| 15–35 s | Contrarian and the best pass | Describe the constrained proposal loop, score tradeoff and rejected candidates. |
| 35–50 s | One sound-only pair | Explain why the image critic must remain constant and why the tag is a prior. |
| 50–70 s | Blind test and a previously consented result | Explain order randomization and how a zero average can hide a split. |
| 70–90 s | One held-out error and the trace | Explain a concrete failure and the experiment that could resolve it. If there is no data yet, show the empty state and test plan. |

**The question to expect.** “If the critic rewards warm colors and the director makes the picture warmer, what does that show?” It shows that the optimizer can satisfy a critic. Only a blind comparison against human responses on unseen examples can establish whether that behavior was useful.
