# Release checks

## Verified on the delivered version

Node 24.11.1 on Windows. Run `node --test` from the project root. The 12 tests include real local HTTP requests against a temporary server and reopening a SQLite database. The workflow test uses simulated DOM, canvas and audio objects. The vision adapter test uses mock JSON. These tests do not substitute for browser and model checks.

The two built-in WebP assets were decoded with FFmpeg, resized to 256 × 144 RGBA and passed to the pure local engine. These are predicted invitingness scores on a ten-point scale from an empty training history, silent audio and all visual axes enabled. Browser resize algorithms may give slightly different numbers.

| Scene | Welcoming | Eerie | Nostalgic | Lonely | Energetic |
|---|---:|---:|---:|---:|---:|
| After hours | 8.57 | 3.66 | 6.88 | 3.59 | 6.52 |
| Last light | 8.56 | 3.72 | 6.83 | 3.64 | 6.73 |

These are smoke tests of the search objective. They do not show that a person experienced the requested emotion.

## Manual release checklist

The development preview could not be visually inspected in this environment. Complete these before releasing a public demo.

- [ ] Open both editions on desktop and phone. Check focus, keyboard navigation, narrow layout, contrast and split alignment.
- [ ] Run a duel, drag the wipe, export a frame and verify the chosen view is correct.
- [ ] Import a portrait image and check the common center crop. Reimport the same file and confirm the scene is reused.
- [ ] Choose two licensed, loudness-matched clips, verify playback and cancel during the first trial. Verify that no response was stored.
- [ ] Confirm that neither track name nor intended mood appears in the participant view. Check audio completion in the actual browser.
- [ ] Finish a pair, reload, export both formats, check A/B mapping and delete the test row.
- [ ] Set PS_MODEL to a real local vision model. Check one two-pass trace and verify what context the viewer actually receives. Stop the model service and confirm a visible failure.
- [ ] Keep exports, the data directory and raw recordings out of the repository. Publish only original or appropriately licensed media.
