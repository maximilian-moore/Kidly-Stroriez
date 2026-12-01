# Blockers

Choices taken during autonomous runs, waiting for the user. Nothing here blocks the build.

## BL-023
- The HMAC is computed over the base64url payload (the text before the `.`), then the digest is base64url-encoded. The requirement says to sign with the derived key and does not name the signed bytes. This is the usual stateless-token layout, so a restart or a secret change invalidates the cookie. (2026-12-01)
- `console.warn` text for a half-set credential pair is `Demo login is incomplete: set both DEMO_LOGIN_EMAIL and DEMO_LOGIN_PASSWORD. Falling back to landing-only mode.` Production without both credentials warns `Production is missing demo login credentials. Falling back to landing-only mode so /app is not public.` The requirement asks for one warning that explains why, not a fixed sentence. (2026-12-01)
- The login card title is an `h2` (`Founder demo sign-in`) so the existing `.signup-card h2` spacing applies. The requirement names the title, not the heading level. (2026-12-01)
