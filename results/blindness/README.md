# Blindness test results

Each AI viewer has to show that it can tell a place from junk before it may judge anything. It rates a blank rectangle, the shop with its pixels shuffled into noise, and the shop itself, three times each. These are real runs, and failures stay in the table.

| Viewer | Result | Blank rectangle | Shuffled shop | Shop | Same question 3 times | Different track | Request inspection | Silence against sound |
|---|---|---|---|---|---|---|---|---|
| **Rules baseline**, no AI<br>26 December 2026, 27 answers | ✕ **Failed** | ✕ **Fail**, 10 | ✕ **Fail**, 5.55 | ✓ Pass, 5.55 | ✓ Pass, moved by 0 | Does not apply | Does not apply | Recorded: calm +0.65, tense −0.65 |
| **Groq**, `qwen/qwen3.8-27b`<br>26 December 2026, 9 answers | ✓ **Passed** | ✓ Pass, 3.88 to 4.98 | ✓ Pass, 3.95 to 4.23 | ✓ Pass, 5.23 to 5.34 | ✓ Pass, moved by 0.11 | ✓ Pass | ✓ Pass | Does not apply |
| **Gemini**, `gemini-helium` | In progress | In progress | In progress | In progress | In progress | Does not apply | In progress | In progress |
| **Omni**, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` | not run yet | not run yet | not run yet | not run yet | not run yet | Does not apply | not run yet | not run yet |
| **Held-out viewer**, `nvidia/nemotron-3.5-super-vl:free` | not run yet | not run yet | not run yet | not run yet | not run yet | not run yet | not run yet | Does not apply |

The numbers are ratings from 1 to 10, lowest to highest of three answers. The JSON files in this folder are unchanged copies of the finished scorecards, and [a test](../../test/readme.test.mjs) compares them with this table.

## What it takes to pass

A viewer has to say that no place is visible in the rectangle and in the noise, and that one is visible in the shop. Asked the same question again, it may move by at most 1 point. Its request must not contain the goal, a file name, a track label or another score. If it cannot hear, the request has to be the same for every track. Silence against sound is only recorded and has no pass mark.

A pass means that the viewer can tell a real place from junk. Whether its ratings match those of people is a separate question, and that is what the studies are for.

## Notes on each viewer

**Rules baseline.** It has no way to say "there is no place here", so it cannot pass. It also doesn't hear anything. It reads the label of the track, which explains the equal and opposite shift for calm and tense.

**Groq.** It recognized both junk pictures and still gave them middling ratings: 3.88 to 4.98 for the rectangle and 3.95 to 4.23 for the noise, against 5.23 to 5.34 for the shop.

**Gemini.** The run has started. Server errors at the provider (HTTP 503) interrupted it, and those don't count as failures.

**Omni and the held-out viewer.** Both are set up and wait for their first run. The Director never works with the held-out viewer, so it can show whether a different model notices when the others are fooled. Omni comes from the same company and stays out of the Director and the panel too.

## Run it yourself

```sh
node tools/blindness.mjs --viewers rules
node tools/blindness.mjs --viewers gemini,groq,omni,openrouter
```

The first line needs no key. The second needs your own keys, and `openrouter` is the held-out viewer. New scorecards are written to `data/scorecards/`.
