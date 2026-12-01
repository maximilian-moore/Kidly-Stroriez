# Project status

Last updated: 2026-12-01
Last merged: BL-002 - Deploy bravepocket.com landing page (PUBLIC_LANDING_ONLY=true) behind Cloudflare Zero Trust Tunnel

## Active work
- **Max:** `BL-023` (founder demo login gate and BravePocket Stories rename) is implemented on `feat/BL-023-demo-login-gate`. `bash scripts/verify.sh` passed (87 tests, including `BL-023-T01`–`T12`). Waiting for review and the pull request. `BL-022` and `BL-002` are merged on `main` (waiting for Max's live deploy and human acceptance check on `bravepocket.com` per `docs/requirements/BL-002.md` section 10 and `docs/DEPLOY_TUNNEL.md`).

## Where we are
`BL-001` (hackathon demo) and `BL-012` (NVIDIA Nemotron Ultra backend adapter) are `implemented`. `BL-022` (self-hosted beta landing page, GDPR `/privacy` & `/imprint`, local beta sign-ups, `/app` route, and `PUBLIC_LANDING_ONLY=true` mode) and `BL-002` (Docker image, Compose stack with `PUBLIC_LANDING_ONLY=true`, persistent `kidly-data:/data`, isolated `cloudflared` `--profile tunnel`, and `docs/DEPLOY_TUNNEL.md` runbook; 75/75 tests pass) are merged on `main`, waiting for Max's live deploy and human acceptance check. `BL-023` (founder demo login gate for `/app` and the BravePocket Stories rename, `D-0237`, `D-0242`) is in `implementation` on `feat/BL-023-demo-login-gate`. `bash scripts/verify.sh` passed. It is not merged, and the human acceptance test in `docs/requirements/BL-023.md` section 10 has not been run. `BL-009` (Samy) is merged, waiting for Samy's human check.

## Next step
1. Review `BL-023` on `feat/BL-023-demo-login-gate`, open the pull request, then run the human acceptance test in `docs/requirements/BL-023.md` section 10.
2. Run the manual live deploy and human acceptance check for `BL-002` / `BL-022` (`docs/requirements/BL-002.md` section 10 and `docs/DEPLOY_TUNNEL.md`) on the host with `TUNNEL_TOKEN` in untracked `.env` (mode `0600`).
3. Samy (`BL-009` check → `BL-013`) and Satwik (`BL-003` / `BL-006`) proceed in parallel tracks below.

## Team work split (conflict-free)

Pull the latest `main`, then create separate branches and stay within your owned files:

| Person | Backlog / Focus | Scope | Owned files |
|---|---|---|---|
| **Max** | `BL-019` (Parallel story pre-generation, `NFR-08`) → `BL-016` (next) | `BL-012` and `BL-001` live check passed (`implemented`). Now picking up `BL-019` (optional parallel background pre-generation of choice continuations after Part 1 streams); `BL-016` (server-side signing of plan & options) queued next. Public deploy (`BL-002`) handed off to teammate. | `src/nvidia.js`, `src/app.js`, `src/server.js`, `.env.example`, `architecture.md`, `docs/SETUP.md`, `docs/requirements/BL-019.md`, `backlog.md`, `project-status.md`, `test/app.test.js` |
| **Samy** | `BL-009` (Safety & prompt quality eval, `SR-01..SR-06`, fixing `KI-002`) | Build an evaluation suite testing no real names (`SR-01`), calm/non-punitive tone (`SR-02`, `SR-06`), age fit (`SR-04`), and refusal on worrying notes (`SR-03`); harden prompts and the offline safety check (`KI-002`). | `src/prompts.js`, `src/parse.js`, new test file(s) (e.g. `test/safety-eval.test.js`) |
| **Satwik** | `BL-003` (Parent accounts & gate: `FR-50`, `FR-52`) **or** `BL-006` (Read aloud: `FR-40`) | **Option A (Backend, unblocks `BL-004`/`BL-005`):** Build parent auth/storage and parent gate as standalone modules.<br>**Option B (Frontend, zero backend overlap):** Add read-aloud controls and mobile UI polish. | **Option A:** New `src/auth.js`, `src/db.js`, `test/auth.test.js`<br>**Option B:** `public/index.html`, `public/style.css`, `public/app.js` |

### Coordination rules
- Do not edit `src/app.js` simultaneously—wire new modules (`BL-003`) into `src/app.js` via small, sequential PRs after the standalone modules are tested.
- Coordinate any `public/app.js` changes for `BL-019` with Satwik if `BL-006` (read-aloud) is open at the same time.
- Resolve open questions #2 (age range) and #8 (whether to keep parent notes) in `docs/REQUIREMENTS.md` Section 10 before starting `BL-004` (saved stories).

## BL-009 (Samy)
Merged in PR #4 (2026-11-20), waiting for Samy's human acceptance check. Offline check: 94/94 test notes caught,
0/80 false alarms, 4/10 on unseen wordings. Story scanner, prompt fencing and the live
eval are built; the eval is tested only with a stand-in AI. Next: let the eval run on
the NVIDIA provider from BL-012 (it only drives Claude today), then BL-013.

## Housekeeping
- Delete later (Samy, 2026-11-20): branch `feat/BL-015-nvidia-provider` (only the
  plan of cancelled BL-015, a duplicate of BL-012). Kept for now on purpose.

## Open decisions
- All open questions in `docs/REQUIREMENTS.md` section 10 (name, age range, choice moments, launch markets, price, safety review, AI provider, keeping parent notes).

## Security incidents
- 2026-11-20: an NVIDIA API key was pasted into the chat of a Claude Code session
  (BL-009 kickoff, again for BL-015). Not used, not stored, not committed. Closed by
  Samy's decision (2026-11-20): the key is under the owner's control and is not being
  rotated. Rule kept: keys go only into `.env`, the host's secret settings or the
  session's secure credential form, never into chat.

## Gotchas
- BL-009 stuck rule (2026-11-20): three attempts to make the offline phrase list in
  `public/safety.js` both catch serious notes and avoid false alarms. Round 1 review:
  10 false alarms. Fix 1 removed them but created misses (round 2 High). Fix 2 caught
  all 44 test notes, but a fresh review of 57 new serious notes found 21 misses
  (bare family words "dad hit mummy", "he'd", threats with "kill", neglect wordings) and
  19 new false alarms ("dad beat me at chess", "mum works at the hospital"). Each round
  finds a new family of wordings: a phrase list cannot reliably recognise meaning.
  Decided by Samy: one final patch (done: all 94 + 80 sentences pass), then stop
  patching the list and do BL-013.
- Fixed in BL-017: `npm start` now reads `.env` (it used to ignore it, so a key there
  left the app offline). Variables set by the host still win.
- Anthropic keys cannot be stored as cloud-session secrets, so the live path could not be tested in the build session. Test it on the deployed app.
