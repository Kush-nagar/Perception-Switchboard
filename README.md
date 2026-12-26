# Perception Switchboard

Would you walk into the same store if the soundtrack changed?

![Rainy corner shop](public/media/store.webp)

A local experiment studio for editing a still, comparing competing mood directions and measuring how people actually respond. Two original AI-generated scenes ship with the app, with masks for the foreground, the distance and the light sources, and six generated placeholder tracks for the study. No participants, real ratings or model weights are bundled. The Results story shows made-up data, labeled as simulated, until a real study report exists.

## Run

Use Node.js 24. The app itself needs no npm packages and no keys.

```sh
node server.mjs
```

Open [the studio](http://127.0.0.1:4173). Stop with Ctrl+C. Set PORT to choose another local port.

To let people take part in a study, stop the studio and run:

```sh
node server.mjs study
```

This opens only the study, at [http://127.0.0.1:4174/study/](http://127.0.0.1:4174/study/) (one port above PORT, or STUDY_PORT). **Never run the studio on a computer while someone takes part on it:** it can reveal which soundtrack is which. The command warns you if the studio is still running.

To let invited people take part from their own device, read [the hosted study guide](deploy/README.md).

For the portable edition run `npm ci`, then `npm run build`, and open `Perception-Switchboard.html` in a modern desktop browser. The portable edition uses browser storage and has the rules baseline only: AI viewers need the local server. Storage can vary by file location and browser. Export before moving the file.

## First run

1. Open **After hours**, select **Contrarian**, then **Run both directors**.
2. Drag the split. Read the story of the run, pass by pass, and download Run JSON.
3. Hand the screen to someone who has not seen the edits. Use **Start blind test**. Ratings persist only after both answers.
4. Open **Results** to see the paired difference. The story of the project has its own page at [/results/](http://127.0.0.1:4173/results/). Use **Sound only** with two local recordings you have permission to use. The pixels stay fixed.
5. Export JSON for a complete analysis record. CSV gives a flat row per rating, with the edited regions and who made the prediction.

A director is a bounded search with one goal, Welcoming or Eerie: a more, or less, inviting picture than the original. It changes light and color only, on the whole picture or, through masks, on the foreground, the distance and the light sources. A Guard without a model refuses edits that clip too much or hide detail. The story shows why each proposal was made, what changed and what judged it. Cancel keeps the finished passes.

Without any key the **rules baseline** judges: hand-written scores from average color and a track label. The rules baseline does not see the scene. AI viewers appear in the engine menu only after they pass the blindness suite (`node tools/blindness.mjs --viewers gemini,groq`, with your own API keys). They judge the silent picture of a library scene, never an imported one, with at most 12 calls a run. The Director never sees human ratings.

## Develop

```sh
npm ci
npm run build && npm run typecheck && npm test
npm run e2e          # needs installed Chrome or Edge
uv run python -m pytest -q     # the Python lab
```

`contracts/` holds the JSON Schemas that JavaScript and Python both check against. [The plan](docs/PLAN.md) explains the folders. Restart the server after adding a file to `public/` or `library/`.

[docs/PLAN.md](docs/PLAN.md) is the current plan and holds the contracts. [Build-Guide.md](Build-Guide.md) describes build 0.1; where they differ, the plan wins. Use [the release checklist](CHECKS.md) before making claims about a deployment.

This is a single-operator local project. Do not publish the database or expose the local API to the public internet. Only use media you are authorized to process. The two stills were created for this project. No film frames or commercial songs are required.
