# Hosted study

Read `docs/PLAN.md` sections 4 to 6 first. They are the contract.

Goal: Let invited people take the study from their own device, at no cost.

Done means:
- A second `StudyStore` for Postgres passes the shared test suite from T05. Suggested host: Supabase free tier. Compare it with one alternative in a few lines and ask before creating anything.
- The public side has participant pages and participant endpoints only. No operator route, model key, prediction or condition is reachable. A test calls each one and expects a refusal.
- Database rules let the public role claim a place and submit its own answers through functions, and nothing else. No direct table reads.
- Limits on starts per hour, one invite link per study that can be switched off, a written backup and restore that has been tried once.
- A rehearsal with 40 simulated participants at the same time gives balanced lists and no lost answers.

Limits: Pushing, creating accounts or projects, and publishing need Kushagra's yes each time. Security review before it goes live. Free Supabase projects pause when unused, so include a check before sending invitations.
Owns: `server/study/postgres.mjs`, `deploy/**`, tests.
Route type: backend, plus security-review. Depends on: T08.
