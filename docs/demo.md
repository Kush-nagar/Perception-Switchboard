# 90-second demo

Works without keys and without a network. Every claim in it is true today. Change the words when more AI viewers or the studies have results.

## Script

| Time | On screen | Say |
|---|---|---|
| 0:00 | **1.** Results page, top: the beige rectangle and the shop, with their scores | This blank beige rectangle got ten out of ten for how inviting it looks. This shop got five point five five. The critic was this project's first one: hand-written rules, not an AI model. It measured average color and never saw a place. |
| 0:17 | **2.** Same page, scrolled to the box "Real results" | So an AI viewer first has to tell a real place from junk. The old rules can't. One AI model passed. It called the rectangle "no place", and still gave it about four out of ten. Passing does not mean that it predicts people. |
| 0:32 | **3.** Studio: press **Run both directors**, then **Split**, then drag the line | This is Contrarian. Two directors get the same picture. One wants it welcoming, the other eerie. They change only light and color, so no object ever moves. A guard rejects edits that hide detail. Without keys, the rules do the judging. |
| 0:49 | **4.** Participant page, scene 1 | The real question is about people. This is the page they will see: one place, one sound, two questions. The predictions are frozen before the first person starts. Nobody has taken part yet. |
| 1:03 | **5.** Results page, "Predicted against actual change", banner visible | So these charts are simulated. Simulated people, simulated viewers. They show that the analysis works from start to finish. They say nothing about real people. |
| 1:15 | **6.** README, "Human studies: not run yet" | Next come the other AI viewers, failures included, and then the study. |

End by 1:30. The words take about 87 seconds at a normal speed of 150 words a minute.

## Setup

- [ ] Node.js 24 is installed. Use a clone without a `data/` folder, so that the Results page shows its simulated sample.
- [ ] Terminal A: `node server.mjs`
- [ ] Terminal B: `node e2e/demo-study.mjs`. It prints the link of a demo study. This runs beside the Studio only because no real participant is there.
- [ ] A clean browser window: no bookmarks, no other tabs, no profile picture, zoom at 100%, about 1280 pixels wide.

| Screen | Address | Leave it at |
|---|---|---|
| 1 | http://127.0.0.1:4173/results/ | The top. The peach "Simulated data" banner is about the charts further down. The two scores are real |
| 2 | The same tab | Scroll down to the green box "Real results". Its numbers are real, so say so if someone asks about the banner |
| 3 | http://127.0.0.1:4173 | "After hours", **Contrarian** selected, 8 proposals, not started |
| 4 | The link from terminal B | Click through consent, sound check and practice with headphones. Stop at scene 1 and let its sound end, so that the questions are open |
| 5 | http://127.0.0.1:4173/results/ in a second tab | "Predicted against actual change". The banner stays at the top of the window: keep it in the picture |
| 6 | The README, rendered | "Human studies: not run yet" |

- [ ] Say "simulated" aloud at screen 5. Never crop the banner.
- [ ] Practice once with a clock.
- [ ] Afterwards press Ctrl+C in terminals A and B. The demo study deletes its answers.
