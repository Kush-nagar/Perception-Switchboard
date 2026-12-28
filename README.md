# Perception Switchboard

If you ask an AI model how inviting a place looks, it will always give you a number. I wanted to know whether it had really looked at the place, and whether people would agree with it.

![A one minute clip of the project. A blank rectangle scores 10 and a shop 5.55. An AI model has to tell junk pictures from a real place. Two directors make the same shop warmer and colder, step by step. A person rates a place, and the AI's guess is compared with it](docs/images/demo.webp)

*The whole project in one minute. It plays by itself and starts over. [Full size video](docs/demo.mp4)*

The project started with a mistake of my own. The first critic I wrote gave a blank beige rectangle 10 out of 10 for how inviting it looks. It gave the picture of a corner shop 5.55.

![A blank beige rectangle with a score of 10 out of 10, next to a corner shop on a rainy evening with a score of 5.55](docs/images/rectangle.jpg)

That critic was a handful of rules that score average color. It had no idea what was in the picture. Shuffle the pixels of the shop into noise and it still gives 5.55. An AI model could be guessing in much the same way, and its scores alone would never tell you. So before I let any model judge a picture, I test whether it can see.

## Step 1: check that the model is looking

Every model gets the blank rectangle, the shuffled shop and the real picture of the shop, three times each. It has to say that the first two are not places. My old rules fail this test. The first AI model I finished testing passes it.

| Viewer | Rectangle | Shuffled shop | Shop | Result |
|---|---|---|---|---|
| My color rules | 10 | 5.55 | 5.55 | Failed |
| Qwen 3.8 27B, on Groq | 3.88 to 4.98 | 3.95 to 4.23 | 5.23 to 5.34 | Passed |
| Gemini Helium | | | | In progress |
| Two Nemotron models | | | | Not run yet |

Qwen called both junk pictures "no place" and still rated them around 4 out of 10. Knowing that a picture is junk is one thing, and rating places the way people do is another. The [full results](results/blindness/README.md) list every check.

## Step 2: let two directors argue over a picture

In the Studio, two directors start from the same picture. One tries to make the place more welcoming and the other tries to make it eerie. They suggest an edit, a critic scores it, and they use the score to pick the next one.

The directors can only change light and color, one pixel at a time, so a door or a tree can never move or disappear. A separate check, the Guard, rejects edits that hide detail. Every attempt stays in the history with its score and the reason for it, including the rejected ones.

![The Studio with the corner shop, warm on the left and cold on the right, above a library of eleven scenes](docs/images/studio.jpg)

The library has nine real places, most of them known from films, such as the Glenfinnan Viaduct from Harry Potter and Hobbiton from The Lord of the Rings. You can also add your own picture.

## Step 3: ask people

The last step is a study. Each person sees a place in warm or cold light, hears a calm or tense piece of music, and rates how inviting and how bright the place is. The models make their predictions first, and those are locked before the first person starts. Then the results page compares the two.

![The page a participant sees: a picture of a place and two questions to answer from 1 to 10](docs/images/participant.jpg)

The study is built and tested from the consent page to the final charts, but nobody has taken part yet. Until then, the charts in the app run on made-up example data. The plan is 40 people and 12 places.

A second study turns the question around. If a director gets many tries at pleasing an AI critic, does the picture get better for people too, or has it only learned to fool the critic? People will see the original and the edit side by side and pick the place they would rather wait in.

## Try it

You need [Node.js 24](https://nodejs.org) and nothing else. There are no packages to install and no keys to set up.

```sh
git clone https://github.com/Kush-nagar/Perception-Switchboard.git
cd Perception-Switchboard
node server.mjs
```

Open http://127.0.0.1:4173, pick a scene, choose **Contrarian** and press **Run both directors**. When it finishes, press **Split** and drag the line. The results page is at http://127.0.0.1:4173/results/.

To see the study the way a participant does, run this in a second terminal and open the link it prints:

```sh
node e2e/demo-study.mjs
```

A fresh copy uses my color rules as the critic, because an AI model may only judge after it has passed the test from step 1 on the same computer. [Running and operating it](docs/operating.md) explains how to add your own keys.

## How it fits together

```mermaid
flowchart LR
  D["Director<br/>welcoming or eerie"] --> R["Renderer<br/>light and color only"]
  R --> G{"Guard"}
  G -->|refused, with the reason| D
  G -->|ok| V["AI viewers<br/>never told the goal"]
  V -->|score and reason| D
  D --> F["Study pictures<br/>and locked predictions"]
  F --> P["People rate them"]
  P --> L["Analysis: predicted<br/>against actual"]
```

The app is plain JavaScript on Node with SQLite, and the analysis is a separate Python package. An AI viewer never learns which mood the director was going for, what the file is called or what anyone else scored, since any of those would give the answer away.

If you want to read the code, start with these files:

| File | What it does |
|---|---|
| [server/viewers/probes/index.mjs](server/viewers/probes/index.mjs) | Runs the blindness test. It also stops every outgoing request and searches it for planted secrets |
| [public/core/search.mjs](public/core/search.mjs) | How a director chooses its next edit |
| [public/core/guard.mjs](public/core/guard.mjs) | How the Guard decides that an edit hides too much |
| [server/study/engine.mjs](server/study/engine.mjs) | Assigns pictures to people, locks the predictions and keeps them away from the browser |
| [lab/tests/test_lab.py](lab/tests/test_lab.py) | Plants effects in fake data and checks that the analysis finds them, and that it finds nothing when nothing is there |

There are about 175 tests for the app and 120 for the analysis, plus a set that clicks through everything in a real browser. None of them calls a model or needs a key.

```sh
npm ci
npm run build
npm run typecheck
npm test
npm run e2e                    # needs Chrome or Edge
uv run python -m pytest -q     # needs uv
```

## What it can't tell you yet

One AI model has passed the first test, and that says nothing about how well it predicts people. The library is also three places short of the 12 the first study needs. With 40 people, that study can show a pattern across places but not settle the case of a single picture. For the second study I [simulated](docs/study-2-power/power.md) 60 people and 12 places, which was enough to find a 20 point effect about 80% of the time. A smaller effect could easily be missed.

[STATUS.md](docs/STATUS.md) has the current list of what is done and what is open.

## License

The code is under the [MIT license](LICENSE). The photos, the music and the video keep their own licenses, listed in [LICENSE-MEDIA.md](LICENSE-MEDIA.md). The corner shop is an AI-generated picture.
