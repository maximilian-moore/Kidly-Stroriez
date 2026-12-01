import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import Anthropic from "@anthropic-ai/sdk";
import { HEROES, SYSTEM_PROMPT, planPrompt, partPrompt } from "./prompts.js";
import { MarkerSplitter, parsePartTail, parsePlan } from "./parse.js";
import { createNvidiaProvider } from "./nvidia.js";
import { BETA_SUCCESS_MESSAGE, CONSENT_VERSION, createBetaSignupStore, validateBetaSignup } from "./beta-signup.js";
import { createDemoAuth, resolveAccessMode } from "./demo-auth.js";
import { renderImprintPage, renderLandingPage, renderLoginPage, renderPrivacyPage } from "./pages.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(here, "..");
const publicDir = path.join(repoRoot, "public");
const CSP = "default-src 'self'; font-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'";

const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const EFFORT = process.env.CLAUDE_EFFORT || "low";
// Signs plans the server wrote, so /api/story only writes stories from a plan this
// server produced for exactly these notes (SR-03, SR-05). A fresh secret per start
// is fine for the demo: a restart only means making the plan again.
const PLAN_SECRET = process.env.PLAN_SECRET || crypto.randomBytes(32).toString("hex");

const REFUSAL_MESSAGE = "We could not make a story from these notes. Try describing the day a little differently.";

export function signPlan(plan, notes) {
  const n = notes;
  const payload = JSON.stringify([plan.title, plan.theme, plan.lesson, plan.setting, plan.echo, plan.choices,
    n.age, n.hero, n.happened, n.felt, n.did]);
  return crypto.createHmac("sha256", PLAN_SECRET).update(payload).digest("hex");
}

function validSignature(plan, notes, sig) {
  if (typeof sig !== "string" || sig.length !== 64) return false;
  const expected = Buffer.from(signPlan(plan, notes), "hex");
  const given = Buffer.from(sig, "hex");
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

// Small in-memory rate limit per visitor, so a public demo URL cannot run up cost.
function rateLimit({ windowMs = 10 * 60 * 1000, max = 40, message = "Too many stories for now. Try again in a few minutes." } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || "unknown";
    const entry = hits.get(key);
    if (!entry || now - entry.start > windowMs) {
      hits.set(key, { start: now, count: 1 });
      if (hits.size > 5000) for (const [k, v] of hits) if (now - v.start > windowMs) hits.delete(k);
      return next();
    }
    entry.count += 1;
    if (entry.count > max) return res.status(429).json({ error: message });
    return next();
  };
}

// Shared request settings. Low effort keeps the first words quick (NFR-01).
// Server-side fallback re-runs a safety-declined request on another model.
const baseParams = (system) => ({
  model: MODEL,
  max_tokens: 4000,
  output_config: { effort: EFFORT },
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
  system,
});

const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const envStr = (v) => (typeof v === "string" ? v.trim() : "");

// Validate the parent's input. Returns { value } or { error }.
function readNotes(body) {
  const age = Number(body?.age);
  const hero = text(body?.hero, 20);
  const happened = text(body?.happened, 600);
  if (!Number.isInteger(age) || age < 3 || age > 9) return { error: "Age must be between 3 and 9." };
  if (!HEROES[hero]) return { error: "Please pick a hero." };
  if (!happened) return { error: "Please say what happened today." };
  return {
    value: { age, hero, happened, felt: text(body?.felt, 400), did: text(body?.did, 400) },
  };
}

function readPlan(raw) {
  if (!raw || typeof raw !== "object") return null;
  const choices = Array.isArray(raw.choices) ? raw.choices.map((c) => text(c, 200)).filter(Boolean) : [];
  if (choices.length < 2) return null;
  return {
    title: text(raw.title, 80),
    theme: text(raw.theme, 200),
    lesson: text(raw.lesson, 300),
    setting: text(raw.setting, 200),
    echo: text(raw.echo, 400),
    choices: choices.slice(0, 2),
  };
}

// Text of the reply. If a safety fallback switched models mid-reply, only the text
// after the last switch counts.
const replyText = (message) => {
  const lastSwitch = message.content.map((b) => b.type).lastIndexOf("fallback");
  return message.content.slice(lastSwitch + 1).filter((b) => b.type === "text").map((b) => b.text).join("");
};

export function createAnthropicProvider(anthropic) {
  return {
    label: "live (Claude)",

    async plan({ system, user, signal }) {
      const message = await anthropic.beta.messages.create(
        { ...baseParams(system), messages: [{ role: "user", content: user }] },
        { signal }
      );
      if (message.stop_reason === "refusal") return { refused: true, text: "" };
      return { refused: false, text: replyText(message) };
    },

    async *streamStory({ system, user, signal }) {
      const stream = anthropic.beta.messages.stream(
        { ...baseParams(system), messages: [{ role: "user", content: user }] },
        { signal }
      );
      const onAbort = () => stream.abort?.();
      if (signal) {
        if (signal.aborted) onAbort();
        else signal.addEventListener("abort", onAbort, { once: true });
      }
      try {
        for await (const event of stream) {
          if (signal?.aborted) return;
          // A safety fallback switched models: start this part again on screen.
          if (event.type === "content_block_start" && event.content_block?.type === "fallback") {
            yield { type: "reset" };
          } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            yield { type: "text", text: event.delta.text };
          }
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") yield { type: "refused" };
      } finally {
        if (signal) signal.removeEventListener("abort", onAbort);
      }
    },
  };
}

export function resolveProvider(env = process.env, { fetchImpl, timeoutMs } = {}) {
  const mode = envStr(env?.AI_PROVIDER).toLowerCase() || "auto";
  const nvidiaKey = envStr(env?.NVIDIA_API_KEY);
  const anthropicKey = envStr(env?.ANTHROPIC_API_KEY);

  if (!["auto", "nvidia", "anthropic"].includes(mode)) {
    console.warn(`Unknown AI_PROVIDER "${mode}"; falling back to offline mode.`);
    return { provider: null, label: "offline demo story only" };
  }

  if (mode === "nvidia" || (mode === "auto" && nvidiaKey)) {
    if (!nvidiaKey) return { provider: null, label: "offline demo story only" };
    const provider = createNvidiaProvider({
      apiKey: nvidiaKey,
      model: envStr(env?.NVIDIA_MODEL) || undefined,
      baseUrl: envStr(env?.NVIDIA_BASE_URL) || undefined,
      planReasoning: envStr(env?.NVIDIA_PLAN_REASONING) || undefined,
      storyReasoning: envStr(env?.NVIDIA_STORY_REASONING) || undefined,
      fetchImpl,
      timeoutMs,
    });
    return { provider, label: provider.label };
  }

  if (mode === "anthropic" || (mode === "auto" && anthropicKey)) {
    if (!anthropicKey) return { provider: null, label: "offline demo story only" };
    const provider = createAnthropicProvider(new Anthropic({ apiKey: anthropicKey }));
    return { provider, label: provider.label };
  }

  return { provider: null, label: "offline demo story only" };
}

function watchDisconnect(res) {
  const ac = new AbortController();
  let closed = false;
  const onClose = () => {
    if (!res.writableEnded) {
      closed = true;
      ac.abort();
    }
  };
  res.on("close", onClose);
  return {
    signal: ac.signal,
    isClosed: () => closed,
    cleanup: () => res.off("close", onClose),
  };
}

export function createApp({ client, provider, env = process.env, limit, signupLimit, loginLimit, dataDir, landingOnly } = {}) {
  let activeProvider = null;
  if (provider !== undefined) activeProvider = provider;
  else if (client !== undefined) activeProvider = client ? createAnthropicProvider(client) : null;
  else activeProvider = resolveProvider(env).provider;

  const access = resolveAccessMode(env, landingOnly);
  const isLandingOnly = access.mode === "landing-only";
  const demoGateEnabled = access.mode === "demo-gate";
  const hideAppLinks = isLandingOnly || demoGateEnabled;
  const gateMail = env?.DEMO_LOGIN_EMAIL;
  const gatePw = env?.DEMO_LOGIN_PASSWORD;
  const gateKey = env?.DEMO_SESSION_SECRET;
  const auth = demoGateEnabled
    ? createDemoAuth({ email: gateMail, password: gatePw, secret: gateKey })
    : null;
  const contactEmail = envStr(env?.CONTACT_EMAIL) || "hello@bravepocket.com";
  const contactPhone = envStr(env?.CONTACT_PHONE) || "+49 15679 572869";
  const rawDataDir = (typeof dataDir === "string" && dataDir.trim())
    ? dataDir.trim()
    : (envStr(env?.DATA_DIR) || path.join(repoRoot, "data"));
  const signups = createBetaSignupStore({ dataDir: path.resolve(repoRoot, rawDataDir) });

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    res.setHeader("Content-Security-Policy", CSP);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });
  app.use(express.json({ limit: "32kb", strict: false }));
  app.use((err, _req, res, next) => {
    if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON request body." });
    return next(err);
  });
  // No global static mount outside open mode: percent-encoded paths like /%61pp.html must 404.
  if (access.mode === "open") {
    app.use(express.static(publicDir, { index: false }));
  } else {
    app.get("/style.css", (_req, res) => { res.sendFile("style.css", { root: publicDir }); });
    app.get("/landing.js", (_req, res) => { res.sendFile("landing.js", { root: publicDir }); });
    if (demoGateEnabled) app.get("/login.js", (_req, res) => { res.sendFile("login.js", { root: publicDir }); });
    app.use("/fonts", express.static(path.join(publicDir, "fonts"), { index: false }));
  }

  const html = (body) => (_req, res) => { res.type("html").send(body); };
  app.get("/", html(renderLandingPage({ landingOnly: hideAppLinks })));
  app.get(["/privacy", "/privacy/"], html(renderPrivacyPage({ contactEmail, contactPhone, landingOnly: hideAppLinks })));
  app.get(["/imprint", "/imprint/"], html(renderImprintPage({ contactEmail, contactPhone, landingOnly: hideAppLinks })));
  app.get("/api/health", (_req, res) => res.json({ ok: true }));

  if (!isLandingOnly) {
    const requireAuth = demoGateEnabled ? (req, res, next) => {
      res.setHeader("Cache-Control", "no-store");
      if (!auth.isAuthenticated(req)) return res.status(401).json({ error: "Authentication required." });
      return next();
    } : null;
    const beforeLimit = requireAuth ? [requireAuth] : [];

    if (demoGateEnabled) {
      app.get(["/login", "/login/"], (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        if (auth.isAuthenticated(req)) return res.redirect(302, "/app");
        res.type("html").send(renderLoginPage());
      });

      const loginRule = { windowMs: 15 * 60 * 1000, max: 10, ...loginLimit };
      app.post("/api/login", rateLimit({
        windowMs: loginRule.windowMs,
        max: loginRule.max,
        message: "Too many sign-in attempts. Please try again in a few minutes.",
      }), (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        const givenEmail = req.body?.email;
        const given = req.body?.password;
        if (typeof givenEmail !== "string" || typeof given !== "string" || givenEmail.trim().length === 0 || given.length === 0) {
          return res.status(400).json({ error: "Please enter your email and password." });
        }
        if (!auth.verifyCredentials(givenEmail, given)) {
          return res.status(401).json({ error: "Invalid email or password." });
        }
        res.setHeader("Set-Cookie", auth.sessionCookieHeader(auth.createToken(), { secure: Boolean(req.secure) }));
        return res.json({ ok: true });
      });

      app.post("/api/logout", (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Set-Cookie", auth.clearSessionCookieHeader({ secure: Boolean(req.secure) }));
        return res.json({ ok: true });
      });

      app.get(["/app", "/app/", "/app.html"], (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        if (!auth.isAuthenticated(req)) return res.redirect(302, "/login");
        res.sendFile("app.html", { root: publicDir });
      });
      for (const file of ["app.js", "safety.js", "fallback.js"]) {
        app.get(`/${file}`, (req, res) => {
          res.setHeader("Cache-Control", "no-store");
          if (!auth.isAuthenticated(req)) return res.status(401).json({ error: "Authentication required." });
          res.sendFile(file, { root: publicDir });
        });
      }
    } else {
      app.get(["/app", "/app/"], (_req, res) => { res.sendFile("app.html", { root: publicDir }); });
    }

    app.use("/api/plan", ...beforeLimit, rateLimit(limit));
    app.use("/api/story", ...beforeLimit, rateLimit(limit && { ...limit, max: limit.max * 3 }));

    app.get("/api/config", ...beforeLimit, (_req, res) => {
      const body = { live: Boolean(activeProvider) };
      if (demoGateEnabled) body.demoAuth = true;
      res.json(body);
    });

    // Step 3/4: propose (or revise) the story plan. Nothing is written yet (FR-13).
    app.post("/api/plan", async (req, res) => {
      const { value, error } = readNotes(req.body);
      if (error) return res.status(400).json({ error });
      if (!activeProvider) return res.status(503).json({ error: "offline" });

      const previousPlan = readPlan(req.body.previousPlan);
      const changeRequest = text(req.body.changeRequest, 400);
      const watcher = watchDisconnect(res);
      try {
        const reply = await activeProvider.plan({
          system: SYSTEM_PROMPT,
          user: planPrompt({ ...value, previousPlan, changeRequest }),
          signal: watcher.signal,
        });
        if (watcher.isClosed()) return;
        if (reply.refused) return res.json({ safe: false, message: REFUSAL_MESSAGE });
        const plan = parsePlan(reply.text);
        if (plan.safe === false) return res.json(plan);
        return res.json({ ...plan, sig: signPlan(plan, value) });
      } catch (err) {
        if (watcher.isClosed()) return;
        console.error("plan failed:", err?.status ?? "", err?.message);
        return res.status(502).json({ error: "The story helper is not available right now." });
      } finally {
        watcher.cleanup();
      }
    });

    // Step 5: stream one part of the story as NDJSON lines:
    // {"type":"text","text":"..."} ... then {"type":"options",...} or {"type":"end",...}
    app.post("/api/story", async (req, res) => {
      const { value, error } = readNotes(req.body);
      if (error) return res.status(400).json({ error });
      const plan = readPlan(req.body.plan);
      // SR-05: the child only sees content the parent approved at plan level.
      if (!plan || req.body.approved !== true || !validSignature(plan, value, req.body.sig)) {
        return res.status(400).json({ error: "The plan must be approved first." });
      }
      const partIndex = Number(req.body.partIndex);
      if (![0, 1, 2].includes(partIndex)) return res.status(400).json({ error: "Bad part." });
      const history = (Array.isArray(req.body.history) ? req.body.history : [])
        .slice(0, partIndex)
        .map((h) => ({ text: text(h?.text, 1500), choice: text(h?.choice, 120) }));
      if (history.length !== partIndex) return res.status(400).json({ error: "Story history is incomplete." });
      if (!activeProvider) return res.status(503).json({ error: "offline" });

      res.status(200);
      res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
      res.setHeader("Cache-Control", demoGateEnabled ? "no-store, no-cache, no-transform" : "no-cache, no-transform");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders();
      const send = (obj) => res.write(JSON.stringify(obj) + "\n");

      const isLast = partIndex === 2;
      let splitter = new MarkerSplitter();
      let refused = false;
      const watcher = watchDisconnect(res);

      try {
        for await (const event of activeProvider.streamStory({
          system: SYSTEM_PROMPT,
          user: partPrompt({ ...value, plan, history, partIndex }),
          signal: watcher.signal,
        })) {
          if (watcher.isClosed()) return;
          if (event.type === "reset") {
            splitter = new MarkerSplitter();
            send({ type: "reset" });
          } else if (event.type === "text") {
            const out = splitter.push(event.text);
            if (out) send({ type: "text", text: out });
          } else if (event.type === "refused") {
            refused = true;
            send({ type: "error", error: "refused" });
            break;
          }
        }
        if (watcher.isClosed()) return;
        if (refused) return res.end();
        const rest = splitter.flush();
        if (rest) send({ type: "text", text: rest });
        const tail = parsePartTail(splitter.tail, isLast);
        if (isLast) send({ type: "end", ...tail });
        else if (tail.options.length >= 2) send({ type: "options", options: tail.options });
        else send({ type: "error", error: "no-options" });
      } catch (err) {
        if (watcher.isClosed()) return;
        console.error("story failed:", err?.status ?? "", err?.message);
        send({ type: "error", error: "unavailable" });
      } finally {
        watcher.cleanup();
      }
      if (!watcher.isClosed()) res.end();
    });
  }

  const signupRule = { windowMs: 10 * 60 * 1000, max: 10, ...signupLimit };
  app.post("/api/beta-signup", rateLimit({
    windowMs: signupRule.windowMs,
    max: signupRule.max,
    message: "Too many sign-up attempts. Please try again in a few minutes.",
  }), async (req, res) => {
    const result = validateBetaSignup(req.body);
    if (!result.ok) return res.status(400).json({ error: result.error });
    if (result.honeypot) return res.json({ ok: true, message: BETA_SUCCESS_MESSAGE });
    try {
      await signups.save({
        ...result.value,
        consentVersion: CONSENT_VERSION,
        createdAt: new Date().toISOString(),
      });
      return res.json({ ok: true, message: BETA_SUCCESS_MESSAGE });
    } catch (err) {
      console.error("beta signup save failed:", err?.code ?? "", err?.message ?? "");
      return res.status(500).json({ error: "Could not save your sign-up right now. Please try again later." });
    }
  });

  return app;
}
