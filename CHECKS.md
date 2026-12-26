# Release checks

## Verified on the delivered version

Node 24.11.1 on Windows. Run `node --test` from the project root. The tests include real local HTTP requests against a temporary server and reopening a SQLite database. The workflow test uses simulated DOM, canvas and audio objects. `test/viewers.test.mjs` checks the AI viewers with made-up answers. These tests do not substitute for browser and model checks.

`test/director.test.mjs` checks the Director and the Guard with the rules baseline and made-up viewers. `npm run e2e` drives the Studio in a real browser, again with made-up viewers. Scores of the rules baseline are a search objective. They do not show that a person experienced the requested mood.

## Manual release checklist

The development preview could not be visually inspected in this environment. Complete these before releasing a public demo.

- [ ] Open both editions on desktop and phone. Check focus, keyboard navigation, narrow layout, contrast and split alignment.
- [ ] Run a duel, drag the wipe, export a frame and verify the chosen view is correct.
- [ ] Import a portrait image and check the common center crop. Reimport the same file and confirm the scene is reused.
- [ ] Choose two licensed, loudness-matched clips, verify playback and cancel during the first trial. Verify that no response was stored.
- [ ] Confirm that neither track name nor intended mood appears in the participant view. Check audio completion in the actual browser.
- [ ] Finish a pair, reload, export both formats, check A/B mapping and delete the test row.
- [ ] With AI viewers that passed the blindness suite, run Contrarian once with the panel. Read the reasons in the story, press Cancel in a second run, and cut the network in a third: the finished passes must stay and the run must say it is incomplete.
- [ ] Keep exports, the data directory and raw recordings out of the repository. Publish only original or appropriately licensed media.
