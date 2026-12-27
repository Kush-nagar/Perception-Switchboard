# Running and operating it

The [README](../README.md) has the short version. This file has the details.

## The Studio

Use Node.js 24. The app itself needs no npm packages and no keys.

```sh
node server.mjs
```

Open [the Studio](http://127.0.0.1:4173). Stop with Ctrl+C. Set `PORT` to choose another local port.

This is a local project for one operator. Do not publish the database or expose the local API to the public internet. Only use media you are authorized to process.

## The study, for participants

Stop the Studio and run:

```sh
node server.mjs study
```

This opens only the study, at [http://127.0.0.1:4174/study/](http://127.0.0.1:4174/study/) (one port above `PORT`, or `STUDY_PORT`). A participant needs the link of a frozen study. **Never run the Studio on a computer while someone takes part on it:** it can reveal which soundtrack is which. The command warns you if the Studio is still running.

To try the pages with demo pictures, the tracks of the library and simulated predictions, run `node e2e/demo-study.mjs` and open the link it prints. Add `pairs` for the pages of Study 2. All answers are deleted when you stop it with Ctrl+C.

To let invited people take part from their own device, read [the hosted study guide](../deploy/README.md). Nothing is online yet.

## The portable edition

Run `npm ci`, then `npm run build`, and open `Perception-Switchboard.html` in a modern desktop browser. It uses browser storage and has the rules baseline only: AI viewers need the local server. Storage can vary by file location and browser. Export before moving the file.

## A first run

1. Open **After hours**, select **Contrarian**, then **Run both directors**.
2. Drag the split. Read the story of the run, pass by pass, and download Run JSON.
3. Hand the screen to someone who has not seen the edits. Use **Start blind test**. Ratings are saved only after both answers.
4. Open **Results** to see the paired difference. The story of the project has its own page at [/results/](http://127.0.0.1:4173/results/). It shows simulated data, labeled as simulated, until there is a real study report. Use **Sound only** with two local recordings you have permission to use. The pixels stay fixed.
5. Export JSON for a complete analysis record. CSV gives a flat row per rating, with the edited regions and who made the prediction.

A director is a bounded search with one goal, Welcoming or Eerie: a more, or less, inviting picture than the original. It changes light and color only, on the whole picture or, through masks, on the foreground, the distance and the light sources. A Guard without a model refuses edits that clip too much or hide detail. The story shows why each proposal was made, what changed and what judged it. Cancel keeps the finished passes.

A rating does not count when the viewer can't see a place in the picture. One "no" is enough, from any viewer and in any repeat. Such an edit is refused with that reason, whatever its score. If it happens with the original, the run ends before the first proposal, because there is nothing to compare with. The rules baseline can't tell, so this never applies to it. `tools/pressure.mjs` stops and names the pairs when it happens in their final scores: leave those scenes out.

## Who judges

Without any key the **rules baseline** judges: hand-written scores from average color and a track label. It does not see the scene.

AI viewers appear in the engine menu only after they pass the blindness suite, which you run with your own API keys:

```sh
node tools/blindness.mjs --viewers gemini,groq
```

Two more viewers, `openrouter` and `omni`, run on free OpenRouter models with one key and share one cap of 200 calls a day. They never appear in the engine menu: `openrouter` is the held-out viewer, which checks the others from outside, and `omni` is from the same company. Test them with `--viewers openrouter,omni`. Their provider logs what it gets and may train on it, so send it no scene with a recognizable person and no track with a voice.

Add `--dry-run` to see the number of calls without sending any. A run that stops at a daily cap goes on when you start it again. Each run writes a scorecard to `data/scorecards/`, which stays out of the repository.

The AI viewers judge the silent picture of a library scene, never an imported one, with at most 12 calls a run. The Director never sees human ratings.

## Development

```sh
npm ci
npm run build
npm run typecheck
npm test
npm run e2e                    # needs installed Chrome or Edge
uv run python -m pytest -q     # the Python lab, needs uv
```

`contracts/` holds the JSON Schemas that JavaScript and Python both check against. Restart the server after adding a file to `public/` or `library/`.

`node e2e/screenshots.mjs` makes the pictures in `docs/images/` again. It needs `npm ci` and Chrome or Edge. It refuses to save the charts without their "Simulated data" banner. Once a real report is in `data/`, change its checks and the captions in the README together.

[PLAN.md](PLAN.md) is the current plan, explains the folders and holds the contracts. [Build-Guide.md](../Build-Guide.md) describes build 0.1; where they differ, the plan wins. Use [the release checklist](../CHECKS.md) before making claims about a deployment.
