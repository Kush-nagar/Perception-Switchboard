# Showing the project live

It takes about two minutes and needs no keys and no network. If you'd rather play something, [demo.mp4](demo.mp4) covers the same ground in about a minute, without sound.

## Before you start

You need Node.js 24. Open two terminals in the project folder:

```sh
node server.mjs              # terminal A: the app
node e2e/demo-study.mjs      # terminal B: prints the link of a demo study
```

Then open three browser tabs, in this order:

1. http://127.0.0.1:4173/results/, scrolled to the top.
2. http://127.0.0.1:4173, with **After hours** selected and **Contrarian** switched on.
3. The link from terminal B. Click through the consent page, the sound check and the practice picture. Stop at scene 1 and let its sound finish, so that the questions are open.

## What to show and say

| Show | Say |
|---|---|
| Tab 1, the rectangle and the shop | My first critic gave this blank rectangle ten out of ten, and this shop five point five five. It only measured average color. It never saw a place. |
| Tab 1, scroll to "Can the viewer tell a place from junk?" | So every AI model has to pass this test before it may judge anything. My old rules fail. The first model I finished testing passed. It knew the rectangle wasn't a place and still gave it about four out of ten, so passing doesn't mean that it rates places like a person would. |
| Tab 2, press **Run both directors**, then **Split**, then drag the line | Two directors start from the same picture. One wants it welcoming, the other wants it eerie. They can only change light and color, so nothing moves. |
| Tab 2, scroll to "The story of the run" and open a step marked "Refused by the Guard" | Every step is saved, including the ones that were rejected for hiding detail. |
| Tab 2, pick **Glenfinnan** and run it again | It works on photos of real places too. |
| Tab 3, answer the two questions | This is what a participant sees. The AI predictions are locked before the first person starts. |
| Tab 1, "Predicted against actual change" | This page compares the two. The study hasn't run yet, so these charts use simulated data. |

Afterwards press Ctrl+C in both terminals. The demo study deletes its answers.

## If something goes wrong

- **"Port in use":** the app is already running in another terminal. Use that one, or start this one on another port with the `PORT` setting.
- **The nine photos are missing from the Studio:** you opened the portable HTML file, which only holds the two demo scenes. Use the address above.
- **The results page looks different:** a `data/` folder with your own runs changes what it shows. A fresh clone has none.
