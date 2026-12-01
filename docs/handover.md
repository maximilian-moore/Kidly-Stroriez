# Session Handover

- **Written at:** 2026-12-01 (branch `feat/BL-002-tunnel-deploy`, ready for merge to `main`)
- **Where we stopped:** Completed `/implement BL-002` (Docker image, `.dockerignore`, `docker-compose.yml` with `PUBLIC_LANDING_ONLY=true` + persistent `kidly-data:/data` + isolated `cloudflared` `--profile tunnel`, `.env.example`, `docs/DEPLOY_TUNNEL.md`, `docs/SETUP.md` & `README.md` links, ADR-008, and `test/deploy-config.test.js`). Passed `bash scripts/verify.sh` (75/75 tests), Docker Compose config & image build checks, and cross-family Round 1 & Round 2 Code + Security reviews. Did not touch any deploy host or handle `TUNNEL_TOKEN`.
- **Next action:** Max runs the manual live deploy and human acceptance test for `BL-002` on the target host (`docs/DEPLOY_TUNNEL.md` and `docs/requirements/BL-002.md` section 10), then confirms `BL-002` and `BL-022` live on `https://bravepocket.com/`. Next backlog item to plan/build is `BL-019` (optional parallel story pre-generation).

## Read first (in order)
1. `project-status.md` (full, ~65 lines)
2. `backlog.md` (full, ~45 lines)
3. `docs/DEPLOY_TUNNEL.md` (operator runbook for live deploy & GDPR procedures)
4. `docs/requirements/BL-002.md` (section 10 human acceptance test)
5. `learnings.md` — read the section for your next phase only

## Decided this session
- Pinned `cloudflare/cloudflared:2026.11.2` in `docker-compose.yml` instead of mutable `:latest` (Round 1 Security Review).
- Moved local PII backup commands in `docs/DEPLOY_TUNNEL.md` outside the repo (`$HOME/bravepocket-backups/beta-signups.backup.jsonl`) inside `(umask 077 && ...)` and excluded `*.jsonl` in `.gitignore` and `.dockerignore` (Round 1 Security Review).
- Replaced `grep -vi` backup purge with `rm -f` + fresh `umask 077` export from the rewritten `/data/beta-signups.jsonl`, passed withdrawal addresses via `TARGET_EMAIL` env var (`-e TARGET_EMAIL`), and switched post-cleanup restart to `docker compose up -d --wait web` (Round 1 Code & Security Reviews).

## Waiting on the user
- **Manual live deploy & human acceptance check for `BL-002`** (`docs/requirements/BL-002.md` section 10): pull `main` on the host, configure untracked `.env` (`chmod 600 .env`) with `TUNNEL_TOKEN`, point `bravepocket.com` to `http://web:3000` in Cloudflare Zero Trust, run `docker compose --profile tunnel up -d --build`, and verify `https://bravepocket.com/`, `/privacy`, `/imprint`, `/app` (`404`), and persistent beta sign-up across restart.
- **BL-022 live acceptance check** (covered together with `BL-002` live verification on `https://bravepocket.com/`).

## Watch out
- This is a **public** repository (`maximilian-moore/Kidly-Stroriez` / upstream `samanvaya/Kidly-Stroriez`): keep `AGENTS.md` untouched and never commit secrets, tokens, `.env`, Tailscale hostnames, or internal server IPs.
- `scripts/scan-secrets.sh` flags historical NVIDIA test doubles from older commits (`BL-012`) on full git history; verify zero new matches on `origin/main..HEAD` before pushing.
- In a fresh git worktree, run `npm ci --ignore-scripts` before `bash scripts/verify.sh` so locked dependencies are present.

## Working agreements
- Follow `AGENTS.md` and the `max-coding-workflow` skill.

## Restart prompt
```
Continue Kidly-Stroriez in this repository.
Run the session start ritual (/start): sync with GitHub, then read
docs/handover.md, project-status.md and backlog.md, in that order.
BL-002 is merged and waiting for Max's live deploy check on bravepocket.com.
Next action: once Max confirms BL-002 / BL-022 live checks (or if starting next item),
mark them implemented and pick up BL-019.
Report where we are in three lines and wait for my go.
```
