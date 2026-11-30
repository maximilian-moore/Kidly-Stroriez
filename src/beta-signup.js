import fs from "node:fs/promises";
import path from "node:path";

export const BETA_SUCCESS_MESSAGE = "Thank you! We'll be in touch about the beta.";
export const CONSENT_VERSION = "2026-11-30";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CONTROL_RE = /[\x00-\x1f\x7f]/g;

function plainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeEmail(raw) {
  if (typeof raw !== "string") return "";
  const email = raw.trim().toLowerCase();
  if (email.length < 3 || email.length > 254) return "";
  if (/[\s\x00-\x1f\x7f]/.test(email)) return "";
  if (!EMAIL_RE.test(email)) return "";
  return email;
}

function normalizeFirstName(raw) {
  if (raw === undefined || raw === null || raw === "") return { ok: true, value: "" };
  if (typeof raw !== "string") return { ok: false };
  return { ok: true, value: raw.replace(CONTROL_RE, "").trim().slice(0, 80) };
}

export function validateBetaSignup(body) {
  const input = plainObject(body) ? body : {};
  if (typeof input.website === "string" && input.website.trim() !== "") {
    return { ok: true, honeypot: true };
  }
  const email = normalizeEmail(input.email);
  if (!email) return { ok: false, error: "Please enter a valid email address." };
  const firstName = normalizeFirstName(input.firstName);
  if (!firstName.ok) return { ok: false, error: "First name must be text." };
  if (input.consentBeta !== true) return { ok: false, error: "Please agree to be contacted about the beta." };
  if (input.confirmAdult !== true) return { ok: false, error: "Please confirm that you are 18 or older." };
  return {
    ok: true,
    honeypot: false,
    value: { email, firstName: firstName.value, consentBeta: true, confirmAdult: true },
  };
}

async function appendSignup(dataDir, filePath, value) {
  await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
  await fs.chmod(dataDir, 0o700);
  let text = "";
  try {
    text = await fs.readFile(filePath, "utf8");
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  const seen = new Set();
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const row = JSON.parse(trimmed);
      if (row && typeof row.email === "string") seen.add(row.email.trim().toLowerCase());
    } catch {
      // A corrupted line must not block later sign-ups.
    }
  }
  if (seen.has(value.email)) return { created: false };
  const record = {
    email: value.email,
    firstName: value.firstName,
    consentBeta: true,
    confirmAdult: true,
    consentVersion: value.consentVersion,
    createdAt: value.createdAt,
  };
  await fs.appendFile(filePath, `${JSON.stringify(record)}\n`, { encoding: "utf8", mode: 0o600 });
  await fs.chmod(filePath, 0o600);
  return { created: true };
}

export function createBetaSignupStore({ dataDir }) {
  const filePath = path.join(dataDir, "beta-signups.jsonl");
  let chain = Promise.resolve();
  function save(value) {
    const run = chain.then(() => appendSignup(dataDir, filePath, value));
    chain = run.then(() => {}, () => {});
    return run;
  }
  return { filePath, save };
}
