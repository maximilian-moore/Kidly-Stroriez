const DEFAULT_EMAIL = "hello@bravepocket.com";
const DEFAULT_PHONE = "+49 15679 572869";

export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function contact(value, fallback) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return escapeHtml(trimmed || fallback);
}

function shell({ title, main, script = "" }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#141a3a">
  <title>${title}</title>
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='90'%3E%F0%9F%8C%99%3C/text%3E%3C/svg%3E">
  <link rel="stylesheet" href="/style.css">
</head>
<body>
  <div class="sky" aria-hidden="true"></div>
  ${main}
  ${script}
</body>
</html>
`;
}

function tryPrototype(landingOnly, label) {
  if (landingOnly) return "";
  return `<a href="/app">${label}</a>`;
}

function footer(landingOnly, { wide = false, home = false } = {}) {
  const app = landingOnly ? "" : `<a href="/app">Try prototype</a>`;
  const homeLink = home ? `<a href="/">Home</a>` : "";
  return `<footer class="${wide ? "landing-footer" : "site-footer"}">
    ${homeLink}
    <a href="/privacy">Privacy Policy</a>
    <a href="/imprint">Imprint</a>
    ${app}
  </footer>`;
}

export function renderLandingPage({ landingOnly = false } = {}) {
  const prototype = landingOnly
    ? ""
    : `<a class="btn secondary" href="/app">Try the story prototype</a>`;
  const main = `<main class="landing">
    <header class="landing-header">
      <a class="brand-link" href="/">🌙 BravePocket Stories</a>
      ${tryPrototype(landingOnly, "Try prototype")}
    </header>
    <section class="hero">
      <p class="badge">Now in beta testing</p>
      <h1>Turn today into tonight's story.</h1>
      <p>Jot down a moment from your child's day, approve the story plan first, and read a calm bedtime tale together. Along the way, your child picks what the hero does next and discovers gentle lessons before sleep.</p>
      <div class="cta-row">
        <a class="btn primary" href="#beta-signup">Join the beta</a>
        ${prototype}
      </div>
    </section>
    <ul class="points">
      <li class="card point">
        <span class="point-icon" aria-hidden="true">✨</span>
        <h2>Made from your child's day</h2>
        <p>Turn real everyday moments into a gentle bedtime story with imaginary animal heroes — no real names ever enter the story.</p>
      </li>
      <li class="card point">
        <span class="point-icon" aria-hidden="true">🧭</span>
        <h2>Your child chooses what happens</h2>
        <p>At two key moments your child decides what the hero does next and sees how each choice feels.</p>
      </li>
      <li class="card point">
        <span class="point-icon" aria-hidden="true">🛡️</span>
        <h2>You approve every story first</h2>
        <p>Review and adjust the theme, lesson, and choice moments before a single word of the story is written.</p>
      </li>
    </ul>
    <section id="beta-signup" class="card signup-card">
      <h2>Request beta access</h2>
      <form id="beta-form" method="post" action="/api/beta-signup">
        <label class="field">Email address
          <input name="email" type="email" required maxlength="254" autocomplete="email">
        </label>
        <label class="field">First name (optional)
          <input name="firstName" type="text" maxlength="80" autocomplete="given-name">
        </label>
        <p class="hint">Only your own details — please do not enter anything about children.</p>
        <input class="hp-field" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true">
        <label class="check">
          <input name="consentBeta" type="checkbox" required>
          <span>I agree to receive email updates about the BravePocket Stories beta. I can withdraw my consent at any time by email (see <a href="/privacy">Privacy Policy</a>).</span>
        </label>
        <label class="check">
          <input name="confirmAdult" type="checkbox" required>
          <span>I confirm that I am 18 years of age or older.</span>
        </label>
        <button class="btn primary" type="submit">Request beta access</button>
        <p id="signup-error" class="form-alert" role="alert" hidden></p>
        <p id="signup-status" class="form-status" role="status" aria-live="polite" hidden></p>
      </form>
    </section>
  </main>
  ${footer(landingOnly, { wide: true })}`;
  return shell({
    title: "BravePocket Stories",
    main,
    script: `<script src="/landing.js"></script>`,
  });
}

function legalHeader(landingOnly) {
  return `<header class="legal-header">
    <a class="brand-link" href="/">🌙 BravePocket Stories</a>
    <nav class="top-nav">
      <a href="/">Home</a>
      ${tryPrototype(landingOnly, "Try prototype")}
    </nav>
  </header>`;
}

export function renderPrivacyPage({ contactEmail, contactPhone, landingOnly = false } = {}) {
  const email = contact(contactEmail, DEFAULT_EMAIL);
  const phone = contact(contactPhone, DEFAULT_PHONE);
  const main = `<main class="legal">
    ${legalHeader(landingOnly)}
    <h1>Privacy Policy</h1>
    <p>This policy explains how bravepocket.com handles the beta sign-up and, when it is available, the interactive story prototype.</p>
    <section class="card">
      <h2>Controller</h2>
      <p>Maximilian Moore, c/o IP-Management #9448, Ludwig-Erhard-Straße 18, 20459 Hamburg, Germany.</p>
      <p>Email: <a href="mailto:${email}">${email}</a></p>
      <p>Phone: <a href="tel:${phone}">${phone}</a></p>
      <p>Domain: bravepocket.com</p>
    </section>
    <section class="card">
      <h2>Hosting and transport</h2>
      <p>bravepocket.com is self-hosted in Germany behind Cloudflare Tunnel, which operates as a technical reverse proxy for routing and security. No marketing or analytics trackers are loaded.</p>
    </section>
    <section class="card">
      <h2>Beta sign-up form data</h2>
      <p>The beta form collects only the email address you submit, an optional first name, your confirmation of beta contact consent, your confirmation that you are 18 or older, and the timestamp and version of that consent. No children's details are collected on the beta form.</p>
    </section>
    <section class="card">
      <h2>Purpose and legal basis</h2>
      <p>We use this information to contact interested adults about the BravePocket Stories beta. The legal basis is explicit consent under GDPR Art. 6(1)(a).</p>
    </section>
    <section class="card">
      <h2>Cookies, analytics, and fonts</h2>
      <p>We set no tracking, analytics, or advertising cookies. Fonts are self-hosted. The site does not request Google Fonts or any other third-party font service.</p>
      <p>Public pages (/, /privacy, /imprint, and the beta sign-up) set no cookies. Signing in to the protected /app demo sets one strictly-necessary HttpOnly session cookie (bravepocket_demo_session, SameSite=Lax, 12 hours, Secure over HTTPS) solely to maintain the authenticated demo session. It is used only when logging into /app, under § 25 Abs. 2 Nr. 2 TDDDG and GDPR Art. 6(1)(f).</p>
    </section>
    <section class="card">
      <h2>Interactive story prototype</h2>
      <p>On the interactive story prototype, the child's first name stays only in the browser and is never sent to the server or the AI model. The parent's day notes, age, and hero choice are forwarded to the configured AI provider (Anthropic or NVIDIA NIM) solely to generate tonight's story and are not stored on the server after the request completes.</p>
    </section>
    <section class="card">
      <h2>Retention</h2>
      <p>Beta sign-up entries are stored locally for at most 12 months or until the end of the beta, whichever comes first, or deleted sooner if you withdraw consent.</p>
    </section>
    <section class="card">
      <h2>Withdrawal of consent and your rights</h2>
      <p>You can withdraw consent at any time with effect for the future by emailing <a href="mailto:${email}">${email}</a> with the subject "Beta unsubscribe / deletion".</p>
      <p>You have the rights of access, rectification, erasure, restriction, data portability, and objection under GDPR Arts. 15–21, and the right to lodge a complaint with a supervisory authority under Art. 77, such as Der Hamburgische Beauftragte für Datenschutz und Informationsfreiheit.</p>
    </section>
  </main>
  ${footer(landingOnly, { home: true })}`;
  return shell({ title: "Privacy Policy — BravePocket Stories", main });
}

export function renderImprintPage({ contactEmail, contactPhone, landingOnly = false } = {}) {
  const email = contact(contactEmail, DEFAULT_EMAIL);
  const phone = contact(contactPhone, DEFAULT_PHONE);
  const main = `<main class="legal">
    ${legalHeader(landingOnly)}
    <h1>Imprint</h1>
    <section class="card">
      <p>Domain: bravepocket.com</p>
      <p>Maximilian Moore<br>c/o IP-Management #9448<br>Ludwig-Erhard-Straße 18<br>20459 Hamburg<br>Germany</p>
      <p>Email: <a href="mailto:${email}">${email}</a></p>
      <p>Phone: <a href="tel:${phone}">${phone}</a></p>
      <p>Responsible for content pursuant to § 18 Abs. 2 MStV: Maximilian Moore, c/o IP-Management #9448, Ludwig-Erhard-Straße 18, 20459 Hamburg, Germany.</p>
    </section>
  </main>
  ${footer(landingOnly, { home: true })}`;
  return shell({ title: "Imprint — BravePocket Stories", main });
}

export function renderLoginPage() {
  const main = `<main class="legal">
    <header class="legal-header">
      <a class="brand-link" href="/">🌙 BravePocket Stories</a>
      <nav class="top-nav">
        <a href="/">Home</a>
      </nav>
    </header>
    <section class="card signup-card">
      <h2>Founder demo sign-in</h2>
      <p>Sign in with your demo credentials to open the story prototype.</p>
      <form id="login-form" method="post" action="/api/login">
        <label class="field">Email
          <input id="login-email" name="email" type="email" required maxlength="254" autocomplete="username">
        </label>
        <label class="field">Password
          <input id="login-password" name="password" type="password" required maxlength="256" autocomplete="current-password">
        </label>
        <button class="btn primary" type="submit">Sign in</button>
        <p id="login-error" class="form-alert" role="alert" hidden></p>
      </form>
    </section>
  </main>
  ${footer(true, { home: true })}`;
  return shell({
    title: "Sign in — BravePocket Stories",
    main,
    script: `<script src="/login.js"></script>`,
  });
}
