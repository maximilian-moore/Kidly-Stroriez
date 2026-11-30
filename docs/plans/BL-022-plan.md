# BL-022: Self-hosted beta-interest landing page, GDPR legal pages, local beta sign-ups, and `/app` story route - implementation plan

## Goal
Serve a calm, self-hosted beta landing page at `/`, GDPR-compliant `/privacy` and
`/imprint` pages for `bravepocket.com`, a duplicate-safe local beta sign-up endpoint
at `POST /api/beta-signup`, and the existing interactive story app at `/app` — with
self-hosted Nunito fonts, zero external requests, zero cookies, and zero new npm
dependencies.

## Approach
Keep the existing plain-HTML/CSS/JS + Express 5 architecture (ADR-005):
1. Extract official SIL OFL 1.1 Nunito WOFF2 files (`latin` + `latin-ext` for weights
   400, 700, 800) and `OFL.txt` from `@fontsource/nunito` (verified via `npm view
   @fontsource/nunito dist.integrity` SHA-512 checksum; temp download removed so no
   runtime dependency is added to `package.json`) into `public/fonts/`, and declare
   `@font-face` rules with `unicode-range` and `font-display: swap` in `public/style.css`.
2. Move the existing story app HTML from `public/index.html` to `public/app.html`,
   switching its asset links to root-relative paths (`/style.css`, `/safety.js`,
   `/fallback.js`, `/app.js`) and adding subtle navigation links to `/`, `/privacy`,
   and `/imprint`.
3. Render `/` via `renderLandingPage({ landingOnly })` in `src/pages.js` paired with
   `public/landing.js` for the bedtime-themed landing page and accessible GDPR beta
   sign-up form with exact copy from `BL-022.md` §6.1 (omitting `/app` links when
   `landingOnly` is `true`).
4. Add `src/beta-signup.js` for strict validation, honeypot filtering, serialized
   deduplication, and append-only JSONL persistence in `<DATA_DIR>/beta-signups.jsonl`.
5. Add `renderPrivacyPage` and `renderImprintPage` in `src/pages.js` to server-render
   `/privacy` and `/imprint` with HTML-escaped `CONTACT_EMAIL` and `CONTACT_PHONE`
   environment defaults (and omitting `/app` links when `landingOnly` is `true`).
6. Wire the new routes (`GET /`, `GET /api/health`, `GET /privacy`, `GET /imprint`,
   `POST /api/beta-signup`), optional `PUBLIC_LANDING_ONLY` / `landingOnly` gating
   (blocking `/app`, `/app/`, `/app.html`, `/api/config`, `/api/plan`, `/api/story`
   with `404` when enabled), Express JSON syntax error handler (returning JSON `400`),
   and security/privacy headers (`CSP`, `X-Content-Type-Options`, `Referrer-Policy`)
   into `src/app.js` without changing `/api/config`, `/api/plan`, or `/api/story`
   when `landingOnly` is `false`.

## Files
- `public/fonts/nunito-latin-400.woff2`, `public/fonts/nunito-latin-ext-400.woff2`,
  `public/fonts/nunito-latin-700.woff2`, `public/fonts/nunito-latin-ext-700.woff2`,
  `public/fonts/nunito-latin-800.woff2`, `public/fonts/nunito-latin-ext-800.woff2`,
  `public/fonts/OFL.txt` - new - self-hosted Nunito font files and SIL OFL 1.1 license
- `public/app.html` - new (moved from `public/index.html`) - interactive story app with root-relative asset paths and Home/Privacy/Imprint links (`public/index.html` removed since `GET /` is server-rendered by `src/pages.js`)
- `public/landing.js` - new - client-side form submission, inline validation, loading/success/error states
- `public/style.css` - modified - `@font-face` declarations for self-hosted Nunito (`latin` + `latin-ext` `unicode-range`) plus landing page, form, honeypot (`.hp-field`), legal page, and footer styles
- `src/beta-signup.js` - new - exports `BETA_SUCCESS_MESSAGE`, `CONSENT_VERSION`, `validateBetaSignup(body)`, `createBetaSignupStore({ dataDir })`
- `src/pages.js` - new - exports `escapeHtml(str)`, `renderLandingPage({ landingOnly })`, `renderPrivacyPage({ contactEmail, contactPhone, landingOnly })`, `renderImprintPage({ contactEmail, contactPhone, landingOnly })`
- `src/app.js` - modified - security/privacy headers, JSON syntax error handler, `express.static(publicDir, { index: false })`, `GET /`, `GET /api/health`, `GET /app`, `GET /app/`, `GET /privacy`, `GET /privacy/`, `GET /imprint`, `GET /imprint/`, `POST /api/beta-signup` with dedicated rate limit, and `PUBLIC_LANDING_ONLY` / `landingOnly` gating
- `test/beta-signup.test.js` - new - automated tests `BL-022-T01` through `BL-022-T15`
- `.env.example` - modified - document optional `DATA_DIR`, `CONTACT_EMAIL`, `CONTACT_PHONE`, `PUBLIC_LANDING_ONLY`
- `architecture.md`, `docs/SETUP.md`, `backlog.md`, `project-status.md`, `learnings.md` - modified - docs and status updates

## Module contracts
- `src/beta-signup.js`:
  - `BETA_SUCCESS_MESSAGE = "Thank you! We'll be in touch about the beta."`
  - `CONSENT_VERSION = "2026-11-30"`
  - `validateBetaSignup(body)`:
    - Input: raw parsed JSON value from `req.body` (non-plain-object values such as `null`, arrays, or primitives are treated as `{}` so validation returns `{ ok: false, error: "Please enter a valid email address." }` without throwing)
    - Output: `{ ok: true, honeypot: true }` | `{ ok: true, honeypot: false, value: { email, firstName, consentBeta: true, confirmAdult: true } }` | `{ ok: false, error: string }`
  - `createBetaSignupStore({ dataDir })`:
    - Input: `{ dataDir: string }`
    - Output: `{ filePath: string, save(value): Promise<{ created: boolean }> }`
    - Uses an in-process promise chain to serialize read-check-append, ensures `dataDir` with mode `0o700`, writes UTF-8 JSONL with mode `0o600`, skips duplicate emails, and ignores blank/corrupted lines when scanning.
- `src/pages.js`:
  - `escapeHtml(value)` -> escapes `&`, `<`, `>`, `"`, `'`
  - `renderLandingPage({ landingOnly })` -> complete HTML document string
  - `renderPrivacyPage({ contactEmail, contactPhone, landingOnly })` -> complete HTML document string
  - `renderImprintPage({ contactEmail, contactPhone, landingOnly })` -> complete HTML document string
- `src/app.js`:
  - `createApp({ client, provider, env = process.env, limit, signupLimit, dataDir, landingOnly } = {})`
  - Resolves `dataDir` from explicit option -> `envStr(env?.DATA_DIR)` -> `path.join(repoRoot, "data")`; relative paths from either `dataDir` or `env.DATA_DIR` are resolved against `repoRoot` (`path.resolve(repoRoot, raw)`).
  - Resolves `contactEmail` from `envStr(env?.CONTACT_EMAIL) || "hello@bravepocket.com"`.
  - Resolves `contactPhone` from `envStr(env?.CONTACT_PHONE) || "+49 15679 572869"`.
  - Resolves `isLandingOnly` from explicit boolean `landingOnly` -> `envStr(env?.PUBLIC_LANDING_ONLY).toLowerCase() === "true"`.
  - Applies `signupLimit` (default `{ windowMs: 10 * 60 * 1000, max: 10 }`) to `POST /api/beta-signup`.

## New dependencies
None. Uses Node 20+ built-in `node:fs/promises`, `node:path`, and existing `express` 5.3.0.

## Steps
1. Verify `@fontsource/nunito` package metadata and `dist.integrity` checksum via `npm view`, extract the 6 WOFF2 files (`latin` + `latin-ext` for weights 400, 700, 800) and `LICENSE` (`OFL.txt`) into `public/fonts/`, and remove the temporary tarball; verify `wOF2` magic headers.
2. Implement `src/beta-signup.js` (validation, honeypot, serialized JSONL store) and `src/pages.js` (HTML-escaped `/privacy` and `/imprint` templates).
3. Move `public/index.html` to `public/app.html` with root-relative asset paths and Home/Privacy/Imprint links.
4. Build `public/index.html`, `public/landing.js`, and extend `public/style.css` with `@font-face` rules (`unicode-range` for `latin` and `latin-ext`) and landing/form/legal styles.
5. Wire routes, JSON syntax error handler, rate limiting, and security/privacy headers in `src/app.js`; update `.env.example`.
6. Write `test/beta-signup.test.js` covering `BL-022-T01` through `BL-022-T14`.
7. Run `bash scripts/verify.sh` and `bash scripts/scan-secrets.sh`; verify all 68 tests (54 existing + 14 new) pass.
8. Verify rendered pages (`/`, `/privacy`, `/imprint`, `/app`) at 360 px and 1280 px viewports for zero external requests, zero cookies, and no horizontal overflow.
9. Update `architecture.md`, `docs/SETUP.md`, `backlog.md`, `project-status.md`, and `learnings.md`.
10. Open PR, run independent code review and security review, fix any High/Medium findings, and re-run `bash scripts/verify.sh`.

## Automated tests
- `BL-022-T01`..`T03`: landing page content/headers, zero external font/CDN references, 6 WOFF2 files + `OFL.txt`, `/app` & `/app/` routing and existing story API compatibility.
- `BL-022-T04`..`T06`: `/privacy` and `/imprint` required GDPR/Impressum details, env overrides, and XSS escaping.
- `BL-022-T07`..`T13`: valid sign-up persistence, optional first name, strict validation + malformed JSON 400, duplicate anti-enumeration (including concurrent requests), honeypot silent drop, rate limiting, and unwritable `DATA_DIR` handling.
- `BL-022-T14`..`T15`: all 6 self-hosted Nunito WOFF2 files served with `200`; `PUBLIC_LANDING_ONLY` / `landingOnly: true` mode serves `/`, `/privacy`, `/imprint`, `/api/health`, `POST /api/beta-signup` without `/app` links and returns `404` for `/app`, `/app/`, `/app.html`, `/api/config`, `/api/plan`, `/api/story`.

## Human acceptance test
See `docs/requirements/BL-022.md` section 10.

## Architecture impact
- Adds `src/beta-signup.js` and `src/pages.js`.
- Moves story app HTML to `public/app.html` so `/` serves the landing page.
- Adds gitignored local file storage (`data/beta-signups.jsonl`) for beta sign-ups only (story app remains stateless).
- Adds ADR-007 in `architecture.md`.

## Risks
- **Relative paths on `/app`:** Forgetting to switch `style.css` or `app.js` to root-relative paths in `public/app.html` would break `/app/` (with trailing slash). Mitigated by `BL-022-T03`.
- **Concurrent duplicate writes:** Two simultaneous requests for the same email could race if read-then-append is not serialized. Mitigated by an in-process promise queue and tested in `BL-022-T10`.
- **German diacritics in Nunito:** Using a Latin-only subset would drop `ß` in `Ludwig-Erhard-Straße`. Mitigated by bundling both `latin` and `latin-ext` WOFF2 subsets with `unicode-range` and checking rendering in the browser.
- **PII in logs or git:** Logging request bodies or writing outside gitignored `data/` could leak emails. Mitigated by never logging email/firstName, using `DATA_DIR` defaulting to `data/`, and verifying `git status` and `scan-secrets.sh`.

## Out of scope
- Outbound emails / double opt-in confirmation.
- Admin dashboard for viewing sign-ups.
- Cloudflare Tunnel / host deployment (`BL-002`).
- Changes to AI prompts, safety filters, or story streaming.

---
Approved by user: [x] on 2026-11-30 (with PUBLIC_LANDING_ONLY mode for bravepocket.com)
