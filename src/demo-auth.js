import crypto from "node:crypto";

export const SESSION_COOKIE_NAME = "bravepocket_demo_session";
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

function envStr(value) {
  return typeof value === "string" ? value.trim() : "";
}

function emailConfigured(value) {
  return envStr(value).length > 0;
}

function passwordConfigured(value) {
  return typeof value === "string" && value.trim().length > 0;
}

// explicitLandingOnly wins, then a half-set credential pair, then both credentials,
// then production with neither (fail closed), otherwise local open mode.
export function resolveAccessMode(env, landingOnly) {
  const explicitLandingOnly = typeof landingOnly === "boolean"
    ? landingOnly
    : envStr(env?.PUBLIC_LANDING_ONLY).toLowerCase() === "true";
  if (explicitLandingOnly) return { mode: "landing-only" };

  const emailSet = emailConfigured(env?.DEMO_LOGIN_EMAIL);
  const passwordSet = passwordConfigured(env?.DEMO_LOGIN_PASSWORD);
  if (emailSet !== passwordSet) {
    console.warn("Demo login is incomplete: set both DEMO_LOGIN_EMAIL and DEMO_LOGIN_PASSWORD. Falling back to landing-only mode.");
    return { mode: "landing-only" };
  }
  if (emailSet && passwordSet) return { mode: "demo-gate" };

  if (envStr(env?.NODE_ENV).toLowerCase() === "production") {
    console.warn("Production is missing demo login credentials. Falling back to landing-only mode so /app is not public.");
    return { mode: "landing-only" };
  }
  return { mode: "open" };
}

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest();
}

function b64url(value) {
  return Buffer.from(value).toString("base64url");
}

export function createDemoAuth({ email, password, secret, ttlSeconds = SESSION_TTL_SECONDS, now = () => Date.now() }) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const passwordBytes = typeof password === "string" ? password : "";
  const baseSecret = (typeof secret === "string" && secret.trim())
    ? secret.trim()
    : crypto.randomBytes(32).toString("hex");
  const signingKey = crypto.createHmac("sha256", baseSecret).update(`${normalizedEmail}\0${passwordBytes}`).digest();

  function verifyCredentials(submittedEmail, submittedPassword) {
    const emailOk = typeof submittedEmail === "string" && submittedEmail.trim().length > 0;
    const passwordOk = typeof submittedPassword === "string" && submittedPassword.length > 0;
    const emailMatch = crypto.timingSafeEqual(
      sha256(emailOk ? submittedEmail.trim().toLowerCase() : "\0"),
      sha256(normalizedEmail),
    );
    const passwordMatch = crypto.timingSafeEqual(
      sha256(passwordOk ? submittedPassword : "\0"),
      sha256(passwordBytes),
    );
    return emailOk && passwordOk && emailMatch && passwordMatch;
  }

  function createToken() {
    const iat = Math.floor(now() / 1000);
    const payload = JSON.stringify({ sub: normalizedEmail, iat, exp: iat + ttlSeconds });
    const payloadB64 = b64url(payload);
    const sigB64 = b64url(crypto.createHmac("sha256", signingKey).update(payloadB64).digest());
    return `${payloadB64}.${sigB64}`;
  }

  function verifyToken(token) {
    if (typeof token !== "string") return false;
    const parts = token.split(".");
    if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
    const given = Buffer.from(parts[1], "base64url");
    const expected = crypto.createHmac("sha256", signingKey).update(parts[0]).digest();
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return false;
    let data;
    try {
      data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    } catch {
      return false;
    }
    if (!data || typeof data !== "object" || data.sub !== normalizedEmail) return false;
    if (!Number.isFinite(data.iat) || !Number.isFinite(data.exp)) return false;
    const nowSec = Math.floor(now() / 1000);
    if (data.exp <= nowSec || data.iat > nowSec + 60) return false;
    return true;
  }

  function readSessionCookies(cookieHeader) {
    if (typeof cookieHeader !== "string" || cookieHeader.length === 0) return [];
    const values = [];
    for (const segment of cookieHeader.split(";")) {
      const trimmed = segment.trim();
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      if (trimmed.slice(0, eq).trim() !== SESSION_COOKIE_NAME) continue;
      values.push(trimmed.slice(eq + 1));
    }
    return values;
  }

  function isAuthenticated(req) {
    return readSessionCookies(req?.headers?.cookie).some((value) => verifyToken(value));
  }

  function sessionCookieHeader(token, { secure } = {}) {
    return `${SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ttlSeconds}${secure ? "; Secure" : ""}`;
  }

  function clearSessionCookieHeader({ secure } = {}) {
    return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
  }

  return {
    verifyCredentials,
    createToken,
    verifyToken,
    readSessionCookies,
    isAuthenticated,
    sessionCookieHeader,
    clearSessionCookieHeader,
  };
}
