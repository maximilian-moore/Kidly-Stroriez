# BL-023: Founder demo login gate for `/app` & BravePocket Stories user-facing brand rename - implementation plan

## Goal
Protect `/app`, `/app/`, `/app.html`, app scripts, `/api/config`, `/api/plan`, and `/api/story` behind an env-configured, fail-closed founder login gate with a signed `HttpOnly` cookie (`bravepocket_demo_session`) while keeping `/`, `/privacy`, `/imprint`, `/api/health`, and `POST /api/beta-signup` public and zero-cookie, and rename all user-facing brand copy on `/`, `/privacy`, `/imprint`, `/login`, and `/app` to `BravePocket Stories`.

## Approach
1. Create zero-dependency `src/demo-auth.js` using `node:crypto` for mode resolution (`resolveAccessMode(env, landingOnly)`), constant-time credential checking, key derivation bound to `secret + email + password`, stateless HMAC-SHA256 token creation/verification, cookie header parsing, and `Set-Cookie` formatting (`bravepocket_demo_session`).
2. Update `src/pages.js` to rename user-facing brand copy (`Kidly Storiez` -> `BravePocket Stories`), add `renderLoginPage()`, and update `renderPrivacyPage()` to disclose `bravepocket_demo_session` while reiterating public routes set zero cookies.
3. Update `src/app.js` to resolve `"landing-only"`, `"demo-gate"`, or `"open"` access mode, enforce fail-closed behavior in production or half-configured env, omit `express.static(publicDir)` in `"demo-gate"` mode (explicit public asset allowlist only so percent-encoded probes like `/%61pp.html` return `404`), hide `/app` links when `isLandingOnly || demoGateEnabled`, mount `/login`, `/login/`, `POST /api/login` (rate-limited), and `POST /api/logout`, gate `/app` pages (`302` -> `/login`) and scripts/APIs (`401` JSON before rate limit), set `Cache-Control: no-store` on `/login` and gated responses, and include `demoAuth: true` on `/api/config` in `"demo-gate"` mode.
4. Add `public/login.js`, update `public/app.html` (`BravePocket <span>Stories</span>`, `<title>BravePocket Stories</title>`, hidden `#logout-btn`), and update `public/app.js` (reveal `#logout-btn` when `demoAuth: true`, handle `POST /api/logout`, redirect to `/login` on `401` from `/api/config`, `/api/plan`, or `/api/story`).
5. Update `eval/run.js` (`env: {}` passed to `createApp`), `docker-compose.yml`, `.env.example`, `docs/DEPLOY_TUNNEL.md`, `architecture.md` (Routes + ADR-009), and write `test/demo-auth.test.js` covering `BL-023-T01` through `BL-023-T12`.

## Files
- `src/demo-auth.js` - new - `SESSION_COOKIE_NAME`, `SESSION_TTL_SECONDS`, `resolveAccessMode(env, landingOnly)`, `createDemoAuth(...)`
- `src/pages.js` - modified - `BravePocket Stories` user-facing brand copy, `renderLoginPage()`, updated `renderPrivacyPage()` cookie disclosure
- `src/app.js` - modified - access mode resolution, `"demo-gate"` routing/middleware, `/login`, `POST /api/login`, `POST /api/logout`, `loginLimit`, `Cache-Control: no-store`, `demoAuth: true` in `/api/config`
- `public/login.js` - new - `/login` form JSON submission, loading/error states, redirect to `/app`
- `public/app.html` - modified - `<title>BravePocket Stories</title>`, `<h1 class="brand">BravePocket <span>Stories</span></h1>`, hidden `#logout-btn`
- `public/app.js` - modified - reveal `#logout-btn` on `demoAuth: true`, handle logout, redirect to `/login` on `401` from `/api/config`, `/api/plan`, or `/api/story`
- `eval/run.js` - modified - pass `env: {}` to `createApp`
- `docker-compose.yml` - modified - pass `DEMO_LOGIN_EMAIL`, `DEMO_LOGIN_PASSWORD`, `DEMO_SESSION_SECRET` only to `web`
- `.env.example` - modified - document `DEMO_LOGIN_EMAIL=`, `DEMO_LOGIN_PASSWORD=`, `DEMO_SESSION_SECRET=` (empty values)
- `docs/DEPLOY_TUNNEL.md` - modified - update section 10 for founder demo login gate + revert instructions
- `architecture.md` - modified - update `Routes` section and add ADR-009
- `test/demo-auth.test.js` - new - unit and integration tests `BL-023-T01`..`BL-023-T12`

## New dependencies
None. Uses Node built-in `node:crypto`.

## Steps
1. Implement `src/demo-auth.js` (`resolveAccessMode`, `createDemoAuth`, `SESSION_COOKIE_NAME`, `SESSION_TTL_SECONDS`).
2. Update `src/pages.js` (`BravePocket Stories` brand copy, `renderLoginPage()`, `renderPrivacyPage()`).
3. Update `src/app.js` with `"demo-gate"` mode, explicit asset allowlist, `/login`, `POST /api/login`, `POST /api/logout`, gated pages/scripts/APIs, and `Cache-Control: no-store`.
4. Add `public/login.js` and update `public/app.html` and `public/app.js`.
5. Update `eval/run.js`, `docker-compose.yml`, `.env.example`, `docs/DEPLOY_TUNNEL.md`, and `architecture.md`.
6. Write `test/demo-auth.test.js` (`BL-023-T01`..`BL-023-T12`) and run `bash scripts/verify.sh` and `bash scripts/scan-secrets.sh`.

## Automated tests
- `BL-023-T01`..`BL-023-T02`: unit tests for `createDemoAuth` credential/token verification, rotation invalidation, cookie parsing, and `Set-Cookie` headers.
- `BL-023-T03`..`BL-023-T10`: integration tests for public zero-cookie routes + `BravePocket Stories` copy, unauthenticated `302`/`404`/`401` gating, `/login` + `POST /api/login`, authenticated `/app` + `/api/config` + `/api/plan` + `/api/story` + `X-Forwarded-Proto: https`, `POST /api/logout` + rejected tokens, `POST /api/login` rate limiting, fail-closed mode precedence + `eval/run.js` isolation, and `/privacy` disclosure.
- `BL-023-T11`..`BL-023-T12`: config/client/docs assertions for `docker-compose.yml`, `.env.example`, `public/app.html`, `public/app.js`, `public/login.js`, and `docs/DEPLOY_TUNNEL.md`.

## Human acceptance test
See `docs/requirements/BL-023.md` section 10.

## Architecture impact
Adds `src/demo-auth.js`, `public/login.js`, three-mode routing (`open`, `demo-gate`, `landing-only`) with `bravepocket_demo_session` cookie, updates `Routes` in `architecture.md`, and adds ADR-009.

## Risks
- Percent-encoded path bypass (`/%61pp.html`) if `express.static` were mounted in `"demo-gate"` mode — mitigated by explicit static asset allowlist and `BL-023-T04`.
- Half-configured or missing prod credentials opening `/app` — mitigated by fail-closed `resolveAccessMode` and `BL-023-T09`.
- `eval/run.js` blocked by `.env` demo credentials — mitigated by `env: {}` and `BL-023-T09`.

## Out of scope
- Multi-user parent accounts (`BL-003`), touching `AGENTS.md` (`D-0230`), deploying to remote hosts, or changing prompts/safety filters/npm dependencies.

---
Approved by user: [x] on 2026-12-01 (D-0241, D-0242)
