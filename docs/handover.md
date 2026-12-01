# Session Handover

- **Written at:** 2026-12-01 (`feat/BL-023-demo-login-gate`, PR #3 on `maximilian-moore/Kidly-Stroriez`)
- **Where we stopped:** Completed `/implement BL-023` (*Founder demo login gate for `/app` & BravePocket Stories user-facing brand rename*, `D-0237`, `D-0241`, `D-0242`): implemented `src/demo-auth.js`, updated `src/app.js`, `src/pages.js`, `public/login.js`, `public/app.html`, `public/app.js`, `eval/run.js`, `docker-compose.yml`, `.env.example`, `docs/DEPLOY_TUNNEL.md`, `architecture.md` (Routes + ADR-009), and `test/demo-auth.test.js` (`BL-023-T01`..`T12`). Passed `bash scripts/verify.sh` (87/87 tests), Round 1 Code + Security reviews (`pass`), and Round 2 review (`pass`), and checkpointed PR #3 for squash-merge to `main`.
- **Next action:** Max runs the human acceptance test for `BL-023` (`docs/requirements/BL-023.md` section 10) alongside the live deploy check for `BL-002` / `BL-022` (`docs/DEPLOY_TUNNEL.md`), then moves them to `implemented` before starting `BL-019`.

## Read first (in order)
1. `project-status.md` (full, ~60 lines)
2. `backlog.md` (full, ~50 lines)
3. `docs/requirements/BL-023.md` section 10 (human acceptance test)
4. `docs/DEPLOY_TUNNEL.md` section 10 (enabling/disabling founder demo login on `bravepocket.com`)
5. `learnings.md` — read `Planning` / `Build` / `Testing` before starting `BL-019`

## Decided this session
- Folded the user-facing brand rename (`Kidly Storiez` -> `BravePocket Stories`) across `/`, `/privacy`, `/imprint`, `/login`, `/app`, page titles, and beta consent/privacy text, and named the session cookie `bravepocket_demo_session` (`D-0242`), keeping repo/folder `Kidly-Stroriez`, Docker image/volume names, and `KidlySafety` unchanged.
- Recorded implementation choices in `docs/blockers.md` (HMAC computed over base64url payload, distinct warning messages for partial/missing prod credentials, `<h2>` heading on login card).

## Waiting on the user
- **Human acceptance test for `BL-023` (and live deploy for `BL-002` / `BL-022`)** on `bravepocket.com` or local host (`docs/requirements/BL-023.md` section 10 and `docs/DEPLOY_TUNNEL.md` section 10).

## Watch out
- This is a **public** repository (`maximilian-moore/Kidly-Stroriez` / upstream `samanvaya/Kidly-Stroriez`): never edit `AGENTS.md` (`D-0230`) and never commit secrets, tokens, `.env`, Tailscale hostnames, or internal server IPs (`D-0228`).
- `origin` (`maximilian-moore/Kidly-Stroriez`) is a fork of `upstream` (`samanvaya/Kidly-Stroriez`): always target `maximilian-moore/Kidly-Stroriez` explicitly (`gh pr create --repo maximilian-moore/Kidly-Stroriez`) when opening or inspecting PRs so PRs don't go to `upstream` by mistake.

## Working agreements
- Follow `AGENTS.md` and `max-coding-workflow`.

## Restart prompt
```
Continue Kidly-Stroriez in /Users/max/DevProjects/Kidly-Stroriez.
Run the session start ritual (/start): sync with GitHub, then read
docs/handover.md, project-status.md and backlog.md, in that order.
Next action: confirm BL-023 / BL-002 / BL-022 human acceptance checks (or plan BL-019 if checked).
Before you start: do not touch AGENTS.md or commit any secrets/hostnames.
Report where we are in three lines and wait for my go.
```
