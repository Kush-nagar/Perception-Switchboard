# Hosted study

Lets invited people take the study from their own device. **Nothing here is online yet.** Every step marked YES needs Kushagra's yes (gate G4).

```
phone or laptop  ->  site (Vercel)              ->  database (Supabase, Postgres)
                     pages + participant routes     tables closed, twelve open functions
                     holds the public key
your computer    ->  deploy/study.mjs, secret key ->  publish, invite, backup, export
```

Conditions, predictions, scene names and track names stay on your computer. `export` adds them to the ratings there. The credits do go to the database, because the last page shows them: titles, authors and licenses. The database gives them only to a person who has answered everything. In a study of pairs the site also knows which picture is the edit, because it saves what was on the left. It never tells the browser, and it doesn't know the budget or what the edit was made for.

## Which host

Checked on 25 December 2026 from search extracts of the hosts' own pages. Read the limits once more before signing up.

| | Supabase free (suggested) | Neon free (alternative) |
|---|---|---|
| Fits this code | Yes: functions over HTTPS with one key | Its Data API is similar but wants signed login tokens, so it needs extra code |
| When unused | Pauses after about 7 days. You resume it by hand | Sleeps after 5 minutes and wakes by itself |
| Size, traffic a month | 500 MB, 5 GB | 1 GB, 5 GB |
| Backups | None on the free plan. Use `backup` below | 6 hours back |

Supabase can't show web pages on its free address, so the pages need a second host. Vercel's Hobby plan is free, for personal non-commercial use only, with 100 GB of traffic a month.

Sources: [Supabase prices](https://supabase.com/pricing), [pausing](https://supabase.com/docs/guides/platform/pausing-projects), [page limits](https://supabase.com/docs/guides/functions/limits), [Neon plans](https://neon.com/docs/introduction/plans), [Neon Data API](https://neon.com/docs/data-api/get-started), [Vercel Hobby](https://vercel.com/docs/plans/hobby).

## Going online

1. Gates G2, G3 and G5 are done, the consent text is approved, and the study is frozen here: `node tools/study.mjs freeze ID`.
2. **YES** Create a Supabase project. Paste `deploy/schema.sql` into its SQL editor and run it.
3. In the project's API key settings copy the address, the publishable key and the secret key. Use the new keys (`sb_publishable_...`, `sb_secret_...`), not the old ones.
4. In your own terminal set `PS_STORE_URL`, `PS_STORE_KEY` (secret key) and `PS_PUBLIC_KEY` (publishable key). Never put them in a file of this project.
5. `node deploy/study.mjs publish ID`. The invite starts switched off.
6. `node deploy/build.mjs` packs the site into `dist/.vercel/output`. Look at the printed list: these files, and only these, go online.
7. **YES** Create a Vercel project. Give it `PS_STORE_URL` and `PS_STORE_KEY`, here with the **publishable** key. The site refuses to start with a secret key.
8. **YES** From the folder `dist`: `vercel deploy --prebuilt --prod`. Share the production address. The addresses of single deployments ask visitors to log in.
9. `node deploy/study.mjs invite ID on --site https://...`
10. `node deploy/study.mjs check ID --site https://...`. Then take part once yourself on a phone, and erase it with your code.

## While it runs

- **Before every round of invitations** run `check`. It finds a paused database, a switched-off invite, a full study, missing files, and a public key that can do too much.
- `invite ID off` stops new people at once. People who started can go on. `invite ID --per-hour N` changes how many may start in an hour (30 at first).
- `count ID` shows usable people against the target (40, or 60 in a study of pairs), without ratings or results.
- If the link gets into the wrong hands: `invite ID new` makes another one, and the old one stops working.
- `backup ID` after every round. The file is in `data/backups/`, which git ignores. It holds participant data.
- People can erase themselves on the site. `backup` then names the older backups and exports on this computer that still hold them: delete those files. Restoring an old backup brings such people back.
- At the end: `close ID`, `export ID`, last `backup ID`. Deleting the online project afterwards is your decision.

## Restore

1. Run `deploy/schema.sql` in an empty project and set the three variables for it.
2. `node deploy/study.mjs publish ID`, then `node deploy/study.mjs restore ID FILE`.
3. The invite link works again if the site stays the same. For a new project change `PS_STORE_URL` and `PS_STORE_KEY` on the site too, and switch the invite of the old project off.

## What is tested, and what is not

`node --test test/hosted.test.mjs` starts a real Postgres 17 on this computer and runs the shared store tests, the rights of the public role, the packed site and a rehearsal with 40 simulated people at once, including backup, a wiped database and restore.

Not proven: the host's own web interface. The tests use a small stand-in for it (`test/postgres.mjs`), because Windows blocked the real program (PostgREST) on the development computer. Steps 5 and 10 are its first real test. Vercel's packing format is written from its documentation and has not been tried there.

Known limits: a study of pairs has 5 pictures per scene, by estimate 100 MB for 12 scenes (the optional design A: 10 pictures and 200 MB), of the 500 MB of the free database, and one site instance keeps the ones it has served in memory. The site has no limit on requests other than starts. The database doesn't know which order one person's scenes should have, or which number the attention check asks for. Only the site checks that, so someone who got hold of the public key could spoil their own answers, not anyone else's.
