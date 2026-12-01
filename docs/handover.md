# Session Handover

- **Written at:** 2026-12-01 (branch `docs/BL-023-requirement`, Checkpoint 1 — waiting for Max's approval)
- **Where we stopped:** Completed `/plan BL-023` (*Founder demo login gate for `/app`*) per `D-0237`: drafted `docs/requirements/BL-023.md`, added `BL-023` (`draft`) to `backlog.md`, ran 3 fresh-reader question rounds on `cursor` / `grok-4.7` (`medium`, `fastMode: false`) — R1: 9 findings (3 critical, 6 minor), R2: 3 findings (2 critical, 1 minor), R3: 0 (`"No remaining questions"`). Passed `scripts/check-requirement.sh --strict docs/requirements/BL-023.md` and `scripts/verify.sh` (75/75 tests). Filed `HQ: approval` inbox item; stopped at Checkpoint 1 without writing implementation code, touching any host, or editing `AGENTS.md`.
- **Next action:** Once Max approves Checkpoint 1 (`BL-023`), promote `BL-023` to `ready` in `docs/requirements/BL-023.md` and `backlog.md`, then run `/implement BL-023` in a fresh build thread.

## Read first (in order)
1. `docs/requirements/BL-023.md` (full, ~200 lines — complete spec, 12 named tests `BL-023-T01`..`BL-023-T12`, human acceptance test)
2. `project-status.md` (full, ~65 lines)
3. `backlog.md` (full, ~50 lines)
4. `architecture.md` (Routes + ADR section)
5. `learnings.md` — read the `Build`, `Testing`, and `Review` sections before implementing

## Decided this session
- Mode precedence & fail-closed design (`docs/requirements/BL-023.md` section 5): `PUBLIC_LANDING_ONLY=true` always wins (`404`); `landingOnly` boolean option overrides `PUBLIC_LANDING_ONLY`; partial `DEMO_LOGIN_EMAIL`/`DEMO_LOGIN_PASSWORD` config or `NODE_ENV=production` without both demo credentials automatically falls back to `landing-only` (`404`) with a `console.warn`; non-production without demo creds stays `open` for local dev and existing tests.
- Zero-dependency HMAC-SHA256 stateless `HttpOnly` cookie (`kidly_demo_session`, `SameSite=Lax`, `Path=/`, `Max-Age=43200`, conditional `Secure` via `req.secure` / `X-Forwarded-Proto: https`) with signing key bound to `email`, `password`, and `DEMO_SESSION_SECRET` (`docs/requirements/BL-023.md` section 5).
- Public landing/legal pages stay zero-cookie and omit `/app` links when the demo gate is active; `/privacy` discloses the strictly-necessary `HttpOnly` session cookie used only when logging into `/app` (`docs/requirements/BL-023.md` sections 4 & 6).
- `eval/run.js` passes `env: {}` to `createApp` so `npm run eval` keeps running on loopback even when `.env` contains `DEMO_LOGIN_*` (`docs/requirements/BL-023.md` section 5, caught in Question Round 1).

## Waiting on the user
- **Checkpoint 1 approval for `BL-023`** (`/Users/max/DevProjects/_hq/inbox/kidly-storiez-20261201-1105-bl023-approval.md`): approve `docs/requirements/BL-023.md` (scope, decisions, human acceptance test) to promote `BL-023` to `ready` and launch the build thread.
- **Manual live deploy & human acceptance check for `BL-002` / `BL-022`** on `bravepocket.com` (`docs/requirements/BL-002.md` section 10 and `docs/DEPLOY_TUNNEL.md`).

## Watch out
- This is a **public** repository (`maximilian-moore/Kidly-Stroriez` / upstream `samanvaya/Kidly-Stroriez`): never edit `AGENTS.md` (`D-0230`) and never commit secrets, tokens, `.env`, Tailscale hostnames, or internal server IPs (`D-0228`).
- In Express 5.3.0, explicit routes match case variants (`/App.html`) while percent-encoded paths (`/%61pp.html`) return `404` when `express.static` is omitted — keep `express.static(publicDir)` unmounted in `demo-gate` mode.
- In a fresh git worktree, run `npm ci --ignore-scripts` before `bash scripts/verify.sh`.

## Working agreements
- Follow `AGENTS.md` and the `max-coding-workflow` skill.

## Restart prompt
```
Continue Kidly-Stroriez in /Users/max/DevProjects/Kidly-Stroriez.
Run the session start ritual (/start): sync with GitHub, then read
docs/handover.md, docs/requirements/BL-023.md, project-status.md and backlog.md.
Next action: once Checkpoint 1 for BL-023 is approved, set BL-023 to ready
and run /implement BL-023 on a new feat/BL-023-demo-login-gate branch.
Before you start: do not touch AGENTS.md or commit any secrets/hostnames.
Report where we are in three lines and wait for my go.
```
