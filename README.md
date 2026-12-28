# Perception Switchboard

**My first critic gave a blank beige rectangle 10 out of 10 for how inviting it looks. It gave the picture of a corner shop 5.55.**

![Results page of the app. A blank beige rectangle scores 10 out of 10, a corner shop on a rainy evening scores 5.55. A banner at the top says: Simulated data. The charts hold no real people or AI answers yet.](docs/images/results-rectangle.jpg)

*The two scores are a real run. The "Simulated data" banner is about the charts further down that page. The shop picture is AI-generated.*

That critic was not an AI model. It was my own set of hand-written rules, which score average color and never look at the scene. Shuffle the pixels of the shop into noise and it still gives 5.55. The 10 is simply what its formula gives for that color. The result is the same every time, and a [test](test/blindness.test.mjs) keeps it that way.

An AI critic could be just as blind without anyone noticing. So I built two things:

- **A blindness suite.** An AI viewer has to show that it can tell a place from junk before it may judge anything. The first one [has passed](#blindness-suite-results).
- **A study tool.** It will test whether AI viewers can predict how people's ratings of a place change when only the light or only the sound changes. No human study has run yet.

## Run it without keys

You need [Node.js 24](https://nodejs.org). The app has no runtime dependencies, so there is nothing to install.

```sh
git clone https://github.com/Kush-nagar/Perception-Switchboard.git
cd Perception-Switchboard
```

See the finding for yourself. The rules fail the suite, and the last line names the file with every score:

```sh
node tools/blindness.mjs --viewers rules
```

Open the app at http://127.0.0.1:4173 and the page above at http://127.0.0.1:4173/results/:

```sh
node server.mjs
```

Choose **Contrarian**, then **Run both directors**. Two directors get the same picture. One tries to make it more inviting, the other less. Drag the line to compare.

![The Studio after a Contrarian run. The left half of a rainy corner shop is warm and bright, the right half dark and cold. The panel says that the rules baseline judged and that it does not see the scene.](docs/images/contrarian.jpg)

*A real run with 8 proposals per director, judged by the rules. The scenes are AI-generated. The app admits an AI viewer only after it has passed the suite on the same computer, so a fresh clone starts with the rules alone.*

More: [running and operating it](docs/operating.md), [90-second demo script](docs/demo.md).

## How it works

```mermaid
flowchart LR
  D["Director<br/>welcoming or eerie"] --> R["Renderer<br/>light and color only"]
  R --> G{"Guard"}
  G -->|refused, with the reason| D
  G -->|ok| V["Viewers<br/>never told the goal"]
  V -->|score and reason| D
  D --> F["Frozen study set<br/>with predictions"]
  F --> P["People rate it blind"]
  P --> L["Lab: predicted<br/>against actual"]
```

- The renderer changes each pixel on its own, so no edit can move, add or remove an object.
- The Guard is plain code. It refuses edits that hide detail or clip too much, and says why.
- A viewer never gets the goal, a file name, a track label or another score.
- Predictions are frozen before the first participant. The participant's browser never receives them.

## Worth a look in the code

| Where | What |
|---|---|
| [server/viewers/probes/index.mjs](server/viewers/probes/index.mjs) | The blindness suite. It catches each request before it leaves and searches it for planted secrets |
| [public/core/search.mjs](public/core/search.mjs), [guard.mjs](public/core/guard.mjs) | The Director's bounded search, and the Guard that refuses edits |
| [server/study/engine.mjs](server/study/engine.mjs) | Study lists, the freeze, and answers without leaks to the browser |
| [contracts/](contracts) | JSON Schemas that JavaScript and Python both check against, with valid and invalid examples |
| [lab/tests/test_lab.py](lab/tests/test_lab.py) | The analysis has to find effects planted in simulated data, and stay quiet when there are none |

## Tests and checks

About 175 app tests and 120 lab tests. None of them calls a model or needs a key. The browser tests need Chrome or Edge, the lab needs [uv](https://docs.astral.sh/uv/).

```sh
npm ci
npm run build
npm run typecheck
npm test
npm run e2e
uv run python -m pytest -q
```

## Blindness suite results

**Passing means that a viewer can tell a real place from junk. It does not mean that it predicts how people rate a place.** These are real runs, not simulated. Failures are shown too.

| Viewer | Result | Blank rectangle | Shuffled shop | Shop | Same question 3 times | Different track | Request inspection | Silence against sound |
|---|---|---|---|---|---|---|---|---|
| **Rules baseline**, no AI<br>26 December 2026, 27 answers | ✕ **Failed** | ✕ **Fail**, 10 | ✕ **Fail**, 5.55 | ✓ Pass, 5.55 | ✓ Pass, moved by 0 | Does not apply | Does not apply | Recorded: calm +0.65, tense −0.65 |
| **Groq**, `qwen/qwen3.8-27b`<br>26 December 2026, 9 answers | ✓ **Passed** | ✓ Pass, 3.88 to 4.98 | ✓ Pass, 3.95 to 4.23 | ✓ Pass, 5.23 to 5.34 | ✓ Pass, moved by 0.11 | ✓ Pass | ✓ Pass | Does not apply |
| **Gemini**, `gemini-helium` | In progress | In progress | In progress | In progress | In progress | Does not apply | In progress | In progress |
| **Omni**, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` | not run yet | not run yet | not run yet | not run yet | not run yet | Does not apply | not run yet | not run yet |
| **Held-out viewer**, `nvidia/nemotron-3.5-super-vl:free` | not run yet | not run yet | not run yet | not run yet | not run yet | not run yet | not run yet | Does not apply |

The numbers are ratings from 1 to 10, lowest to highest of three answers.

- **Rules baseline:** it doesn't see a place in the rectangle. It has no way to say that no place is there, so it cannot pass. It doesn't hear sound either: it reads the track's label.
- **Groq:** it recognized both junk pictures as no place. It still gave them middling ratings: 3.88 to 4.98 for the rectangle and 3.95 to 4.23 for the noise, against 5.23 to 5.34 for the shop.
- **Gemini:** the run has started. The provider's server errors (HTTP 503) interrupted it, which does not count as a failure.
- **Omni and the held-out viewer** are set up but have not been run. The Director never uses the held-out one, so that it can show whether a different model notices when the others are fooled. Omni is from the same company, so it stays out of the Director and the panel as well.

**To pass**, a viewer says that no place is visible in the rectangle and in the shuffled picture, says that one is visible in the shop, and moves by no more than 1 point when asked again. Its request holds no goal, file name, track label or other score. Without sound, the request is the same for every track. Silence against sound has no pass mark.

The numbers come from the scorecards in [results/blindness/](results/blindness), and a [test](test/readme.test.mjs) compares them. To run the suite with your own keys: `node tools/blindness.mjs --viewers gemini,groq,omni,openrouter` (`openrouter` is the held-out viewer). New scorecards are written to `data/scorecards/`.

## Human studies: not run yet

**Nobody has taken part in either study, and there are no human ratings. Every human rating shown in the app is simulated.**

| | Study 1: light and sound | Study 2: fooling the AI viewer |
|---|---|---|
| Asks people | "How inviting does this place feel?" and "How bright does this place look?", each from 1 to 10 | "Which place would you rather wait in?", the original or the edit |
| Tests | Do AI viewers predict how far ratings move when only the light or only the sound changes? | When a Director makes 32 proposals instead of 2 to please an AI viewer, do people agree with the higher score? |
| Planned size | 40 usable people, 12 scenes, 4 versions of each (warm or cold light, calm or tense sound) | 60 usable people, 12 scenes, 4 versions of each (2 or 32 proposals, judged by the rules or by one AI viewer) |

![Participant page: scene 1 of 12, a picture of a place, with two questions to answer from 1 to 10. No answer is selected.](docs/images/participant.jpg)

*The page participants will see, in a demo study with cut-outs of the AI-generated scenes and simulated predictions. No answers in it are from people.*

![Charts of predicted against actual change for two made-up viewers and 40 made-up people. The banner at the top says: Simulated data. The charts hold no real people or AI answers yet.](docs/images/results-charts-simulated.jpg)

***Simulated data.** Made-up people and made-up viewers. The charts show what the analysis will produce, not a finding.*

## Limits

- One AI viewer has passed the blindness suite so far. That says nothing yet about how well it predicts people.
- 9 of the 12 scenes and all 6 tracks for the studies are in the library and approved. The last 3 scenes are missing, so Study 1 is not frozen. The two AI-generated scenes are for demos only.
- The consent text is a draft, and nothing is hosted online.
- With 40 people, Study 1 can say something across scenes, not about a single picture.
- In a [simulation](docs/study-2-power/power.md), 60 people and 12 scenes found a planted 20-point effect in Study 2 80% of the time. Smaller effects would often be missed.

## License

The code is under the [MIT license](LICENSE). **Photos, music and game screenshots are not covered** and keep their own licenses. [LICENSE-MEDIA.md](LICENSE-MEDIA.md) lists the media in this repository, what is AI-generated, what is made by code, and where each license entry is.
