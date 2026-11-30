# Session Handover

- **Written at:** 2026-12-01 (commit `f7de3ff` on branch `docs/BL-002-requirement`)
- **Where we stopped:** Completed `/plan BL-002` (Deploy `bravepocket.com` landing page with `PUBLIC_LANDING_ONLY=true` behind Cloudflare Zero Trust Tunnel) through 4 fresh-reader question rounds on `grok-4.7`. Stopped cleanly at **Checkpoint 1** before writing any implementation files or touching any deployment host.
- **Next action:** Once Max approves `docs/requirements/BL-002.md` (Checkpoint 1), move `BL-002` to `ready` and run `/implement BL-002` in a fresh build session on a new feature branch (`feat/BL-002-tunnel-deploy`) to create `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `.env.example` updates, `docs/DEPLOY_TUNNEL.md`, `docs/SETUP.md` + `README.md` links, `architecture.md` (ADR-008), and `test/deploy-config.test.js`, then verify, review, merge, and hand off the live deploy checklist to Max.

## Read first (in order)
1. `project-status.md` (full, ~65 lines)
2. `backlog.md` (full, ~45 lines)
3. `docs/requirements/BL-002.md` (full, ~160 lines — the complete spec for the build)
4. `learnings.md` — read `## Planning`, `## Build`, and `## Deploy` sections only
5. `architecture.md` — read `## Routes` and `## Decision log (ADR)` only

## Decided this session
- `BL-002` targets `PUBLIC_LANDING_ONLY=true` on `bravepocket.com` with `CONTACT_EMAIL=hello@bravepocket.com`, persistent named volume `kidly-data:/data`, and `cloudflared` under `profiles: ["tunnel"]` (`docs/requirements/BL-002.md` sections 3–5).
- `web` does **not** use `env_file: .env`; Compose interpolates only explicit app variables into `web.environment` so `TUNNEL_TOKEN` stays isolated inside `cloudflared.environment` (`docs/requirements/BL-002.md` sections 4, 5, 7).
- GDPR erasure and 12-month (365-day UTC) retention runbook uses `docker compose stop web` -> non-root `node` one-off rewrite via `/data/beta-signups.jsonl.tmp` (`0600`) with `finally` cleanup -> backup purge -> `docker compose up -d web` (`docs/requirements/BL-002.md` section 7 rule 6).
- Disabled-route `404` checks use `GET` for `/app`, `/app.html`, `/api/config` and `POST` for `/api/plan`, `/api/story` (`docs/requirements/BL-002.md` section 9 `BL-002-T05`, `BL-002-T06`).

## Waiting on the user
- **Checkpoint 1 approval** of `docs/requirements/BL-002.md` (scope, decisions, and human acceptance test) before moving `BL-002` to `ready` and starting implementation.
- **Manual live deploy step** (after PR merge): creating the Cloudflare Zero Trust Tunnel for `bravepocket.com` (`http://web:3000`) and placing `TUNNEL_TOKEN` into the host's untracked `.env` file.
- **BL-022 live acceptance check** (already merged on `main` at `bdaab17`, waiting for user check).

## Watch out
- This is a **public** repository (`maximilian-moore/Kidly-Stroriez` / upstream `samanvaya/Kidly-Stroriez`): keep `AGENTS.md` untouched and never commit secrets, tokens, `.env`, Tailscale hostnames, or internal server IPs.
- Run `bash scripts/verify.sh` and `bash scripts/scan-secrets.sh` locally before opening or merging the PR.
- In a fresh git worktree, run `npm ci --ignore-scripts` before `bash scripts/verify.sh` so locked dependencies are present.

## Working agreements
- Follow `AGENTS.md` and the `max-coding-workflow` skill.

## Restart prompt
```
Continue Kidly-Stroriez in this repository.
Run the session start ritual (/start): sync with GitHub, then read
docs/handover.md, project-status.md and backlog.md, in that order.
Next action: BL-002 — implement Dockerfile, docker-compose.yml (PUBLIC_LANDING_ONLY=true
+ cloudflared --profile tunnel), .dockerignore, .env.example, docs/DEPLOY_TUNNEL.md,
ADR-008, and test/deploy-config.test.js from docs/requirements/BL-002.md.
Before you start: confirm BL-002 Checkpoint 1 approval is on record, keep AGENTS.md
untouched, and never commit secrets, .env, or private host details.
Report where we are in three lines and wait for my go.
```
