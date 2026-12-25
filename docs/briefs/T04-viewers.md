# Viewer adapters

Read `docs/PLAN.md` sections 4 to 6 first. They are the contract.

Goal: Ask different AI models the same neutral question about a scene, cheaply and repeatably.

Done means:
- Adapters for Gemini, Groq, OpenRouter free and Ollama, plus a `fake` one for tests. All return a ViewerResult that passes the contract. Model names, daily caps and per-minute caps come from one config file.
- The prompt asks how many of 100 different people would choose each rating from 1 to 10. Our code computes mean and spread. Answers that do not sum to 100 are normalized if they are within 5, otherwise retried once, then recorded as failed.
- Results are cached on disk by stimulus render, track hash if sent, model, prompt version and repeat number. A stopped batch continues where it left off and never repeats a finished call.
- A call over the daily cap is refused before it is sent. Rate-limit answers wait as told. There is never a switch to a paid model: an OpenRouter model name without `:free` is an error.
- `node tools/score.mjs --set <file> --viewers <names> --dry-run` prints the number of calls and days needed. Without `--dry-run` it runs them.
- `node tools/live-check.mjs` sends one real request per configured model. The user runs it with their own keys.
- A test inspects every outgoing request and fails if it contains a goal, a file name, a track label or another score.

Limits: Tests use recorded or fake answers only, no network. Keys come from `PS_GEMINI_API_KEY`, `PS_GROQ_API_KEY` and `PS_OPENROUTER_API_KEY`, are never logged, and stay on the server. Check the current model names and limits in the official docs before writing the adapters.
Owns: `server/viewers/**`, `tools/score.mjs`, `tools/live-check.mjs`, their tests.
Route type: backend. Depends on: T02.
