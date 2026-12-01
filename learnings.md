# Learnings

What made work slower, more expensive or buggier here, and what to do instead.
Read the section for what you are about to do, by heading; never the whole file when
one section is enough. Written at the end of every phase, run, checkpoint and
handover. See references/learnings.md in the max-coding-workflow skill.

<!--
One entry: an instruction, the reason, the date.
- Run the e2e tests with `--workers=1`; two specs share the demo user and fail in
  parallel. (YYYY-MM-DD)
At most three new entries per run. Merge instead of appending. Keep the file below
about 8 KB: delete what no longer applies before adding. A trap that can hit in any
turn belongs in AGENTS.md instead. No secrets or personal data.
-->

## Planning
- Query the provider's live `/v1/models` endpoint instead of guessing model IDs; NVIDIA NIM's Nemotron Ultra ID is `nvidia/nemotron-3-ultra-550b-a55b`. (2026-11-20)
- Never attach `env_file: .env` to a public `web` service when `.env` also holds `TUNNEL_TOKEN`; use explicit Compose `${VAR:-default}` interpolation so tunnel credentials stay isolated in `cloudflared` and app secrets stay isolated in `web`. (2026-12-01)
- Specify exact HTTP methods (`GET` vs `POST`) in disabled-route `404` checks, and spell out stop -> non-root atomic rewrite (`*.tmp` cleanup) -> backup purge -> restart for file-backed GDPR erasure runbooks. (2026-12-01)
- When gating routes in `src/app.js`, remember Express 5 matches case variants on explicit routes but leaves percent-encoded paths (like `/%61pp.html`) unmatched (`404`) when `express.static` is omitted, and remember `eval/run.js` loads `.env` before calling `createApp` so internal eval runs need `env: {}`. (2026-12-01)

## Design

## Build
- Flip a character in the middle of a base64url HMAC when proving a session cookie is rejected; the last character can change without changing the decoded bytes. (2026-12-01)
- `src/app.js` reads settings when it is imported, so `src/server.js` loads `.env` first
  and imports the app afterwards (dynamic import); keep that order. (2026-11-20)
- Block `GET /app.html` before `express.static` when the story app must stay hidden;
  a later route cannot stop the static file. (2026-11-30)
- Copy Nunito from `@fontsource/nunito` after checking `dist.integrity`, then delete
  the tarball. Do not add the package to `package.json`. (2026-11-30)

## Testing
- Keep a held-out set when tuning a phrase list or prompt: the safety regex scored
  29/29 on the notes it was written against but 2/10 on fresh ones. (2026-11-20)
- Run every eval harness against a "perfect answers" and a "useless answers" stand-in
  before any paid run; it proves the grader can both pass and fail. (2026-11-20)
- Take full-page screenshots at phone size and check `scrollWidth`; a hidden radio input
  without a positioned parent made the page scroll sideways. (2026-11-20)
- Any CSS `display` rule on an element overrides the `hidden` attribute; keep the
  `[hidden] { display: none !important; }` rule. (2026-11-20)

## Review
- Fixing false alarms in a safety filter can silently create misses: after every change
  to `public/safety.js`, rerun the full worrying list and add each new miss to it. In a
  child-safety check a miss is worse than a false alarm. (2026-11-20)
- A reviewer with fresh eyes found 10 false alarms the author's own test list missed;
  write the "must not flag" list from everyday sentences first, before the rules. (2026-11-20)
- A fallback path must not skip a safety check: the offline story was shown whenever
  the live plan failed, including on worrying notes. Fall back only on a clear
  "offline" signal and run the safety check on every path. (2026-11-20)
- Validate configurable external base URLs (`https://` only except loopback) and set `redirect: "error"` on `fetch` so Bearer keys, system prompts, and user notes cannot leak via HTTP or 307/308 redirects. (2026-11-20)

## Deploy
- Pin third-party runtime container images (e.g. `cloudflare/cloudflared:2026.11.2`, not `:latest`), write PII backups outside the repo inside `(umask 077 && ...)` with `*.jsonl` excluded from `.gitignore` and `.dockerignore`, pass untrusted withdrawal emails via `-e TARGET_EMAIL` rather than JS string interpolation, and wait for health (`docker compose up -d --wait web`) before curling `/api/health`. (2026-12-01)

## Process
- Specify `--repo <origin-owner/repo>` (or check `pull_request_read` repository) when opening PRs in a fork with an `upstream` remote, so PRs target `origin/main` rather than `upstream/main`. (2026-12-01)
- The template .gitignore line `evidence/` also hid `docs/evidence/`; it is now
  `/evidence/`. Check `git status` shows every new doc before pushing. (2026-11-20)
<!-- Lessons about the workflow itself, worth carrying into the next project. -->
- The itero-skills plugins cannot be installed with /plugin in cloud sessions; the skills are synced to the account, so invoke them directly and read reference files from a read-only clone of the repo. (2026-11-20)
