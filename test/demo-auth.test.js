import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp, signPlan } from "../src/app.js";
import { createDemoAuth, resolveAccessMode, SESSION_TTL_SECONDS } from "../src/demo-auth.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CSP = "default-src 'self'; font-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'";
const EMAIL = "founder@bravepocket.com";
const pw = "demo-pw";
const key = "signkey";
const notes = { age: 5, hero: "pip", happened: "Fought over a toy car", felt: "Angry", did: "Grabbed it" };
const plan = { title: "T", theme: "Sharing", lesson: "Share", setting: "Meadow", echo: "Like today", choices: ["Share the car", "Ask nicely"] };

function demoEnv(extra = {}) {
  return {
    PUBLIC_LANDING_ONLY: "false",
    DEMO_LOGIN_EMAIL: EMAIL,
    DEMO_LOGIN_PASSWORD: pw,
    DEMO_SESSION_SECRET: key,
    ...extra,
  };
}

function fakeClient() {
  const calls = [];
  return {
    calls,
    beta: {
      messages: {
        async create(params) {
          calls.push(params);
          return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ safe: true, ...plan }) }] };
        },
        stream(params) {
          calls.push(params);
          return {
            async *[Symbol.asyncIterator]() {
              yield { type: "content_block_delta", delta: { type: "text_delta", text: "Pip found a kite.\n@@" } };
              yield { type: "content_block_delta", delta: { type: "text_delta", text: '@\n{"options":["Share","Grab"]}' } };
            },
            async finalMessage() {
              return { stop_reason: "end_turn", content: [] };
            },
          };
        },
      },
    },
  };
}

function cookieList(res) {
  const raw = res.headers["set-cookie"];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

function sessionValue(res) {
  const line = cookieList(res).find((item) => item.startsWith("bravepocket_demo_session="));
  if (!line) return "";
  return line.slice("bravepocket_demo_session=".length).split(";")[0];
}

function request(base, route, { method = "GET", headers = {}, body } = {}) {
  const url = new URL(base);
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: route,
      method,
      headers,
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString("utf8"),
      }));
    });
    req.on("error", reject);
    if (body !== undefined) req.end(body);
    else req.end();
  });
}

const get = (base, route, headers) => request(base, route, { headers });
const postJson = (base, route, payload, headers = {}) => request(base, route, {
  method: "POST",
  headers: { "Content-Type": "application/json", ...headers },
  body: JSON.stringify(payload),
});

async function withServer(app, fn) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function withDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "kidly-demo-"));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function withWarns(fn) {
  const warns = [];
  const orig = console.warn;
  console.warn = (...args) => { warns.push(args.map(String).join(" ")); };
  try {
    await fn(warns);
  } finally {
    console.warn = orig;
  }
}

async function demoApp(dir, extra = {}, client = fakeClient()) {
  return createApp({ client, env: demoEnv(extra.env), dataDir: dir, loginLimit: extra.loginLimit });
}

function assertNoAppLink(html) {
  assert.doesNotMatch(html, /href\s*=\s*["'][^"']*\/app(?:\.html)?\/?["']/);
}

function tamper(token) {
  const at = token.indexOf(".") + 1;
  const next = token[at] === "A" ? "B" : "A";
  return token.slice(0, at) + next + token.slice(at + 1);
}

test("BL-023-T01 createDemoAuth checks credentials and signed tokens", () => {
  let clock = 1_700_000_000_000;
  const auth = createDemoAuth({
    email: " Founder@BravePocket.com ",
    password: "pw",
    secret: "sec",
    now: () => clock,
  });
  assert.equal(auth.verifyCredentials(" founder@bravepocket.com ", "pw"), true);
  assert.equal(auth.verifyCredentials("founder@bravepocket.com", "pw "), false);
  assert.equal(auth.verifyCredentials("other@bravepocket.com", "nope"), false);
  assert.equal(auth.verifyCredentials("other@bravepocket.com", "pw"), false);
  assert.equal(auth.verifyCredentials("founder@bravepocket.com", "nope"), false);
  assert.equal(auth.verifyCredentials("", "pw"), false);
  assert.equal(auth.verifyCredentials("founder@bravepocket.com", ""), false);
  assert.equal(auth.verifyCredentials(null, "pw"), false);
  assert.equal(auth.verifyCredentials("founder@bravepocket.com", null), false);
  assert.equal(auth.verifyCredentials(1, 2), false);

  const token = auth.createToken();
  assert.equal(auth.verifyToken(token), true);
  assert.equal(token.split(".").length, 2);
  assert.equal(auth.verifyToken(tamper(token)), false);
  assert.equal(auth.verifyToken("not-a-token"), false);
  assert.equal(auth.verifyToken("a.b.c"), false);
  assert.equal(auth.verifyToken(""), false);
  assert.equal(auth.verifyToken(null), false);

  for (const other of [
    { email: "other@bravepocket.com", password: "pw", secret: "sec" },
    { email: " Founder@BravePocket.com ", password: "other", secret: "sec" },
    { email: " Founder@BravePocket.com ", password: "pw", secret: "other" },
  ]) {
    assert.equal(createDemoAuth({ ...other, now: () => clock }).verifyToken(token), false);
  }

  clock += SESSION_TTL_SECONDS * 1000 + 1000;
  assert.equal(auth.verifyToken(token), false);

  clock = 1_700_000_000_000;
  const future = auth.createToken();
  clock -= 120 * 1000;
  assert.equal(auth.verifyToken(future), false);
});

test("BL-023-T02 readSessionCookies and Set-Cookie formatting", () => {
  const auth = createDemoAuth({ email: "a@b.co", password: "pw", secret: "sec" });
  assert.deepEqual(auth.readSessionCookies("bravepocket_demo_session=abc"), ["abc"]);
  assert.deepEqual(
    auth.readSessionCookies("other=1; bravepocket_demo_session=ab=c; foo=bar"),
    ["ab=c"],
  );
  assert.deepEqual(
    auth.readSessionCookies("bravepocket_demo_session=one; bravepocket_demo_session=two"),
    ["one", "two"],
  );
  assert.deepEqual(auth.readSessionCookies("bravepocket_demo_session_extra=no; xbravepocket_demo_session=no"), []);
  assert.deepEqual(auth.readSessionCookies(""), []);
  assert.deepEqual(auth.readSessionCookies(undefined), []);

  const token = auth.createToken();
  const stale = tamper(token);
  assert.equal(auth.isAuthenticated({
    headers: { cookie: `bravepocket_demo_session=${stale}; bravepocket_demo_session=${token}` },
  }), true);
  assert.equal(auth.isAuthenticated({ headers: { cookie: `other=${token}` } }), false);

  assert.equal(
    auth.sessionCookieHeader("tok", { secure: false }),
    "bravepocket_demo_session=tok; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200",
  );
  assert.equal(
    auth.sessionCookieHeader("tok", { secure: true }),
    "bravepocket_demo_session=tok; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200; Secure",
  );
  assert.equal(
    auth.clearSessionCookieHeader({ secure: false }),
    "bravepocket_demo_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
  );
  assert.equal(
    auth.clearSessionCookieHeader({ secure: true }),
    "bravepocket_demo_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure",
  );
});

test("BL-023-T03 public routes stay zero-cookie and use BravePocket Stories", async () => {
  await withDir(async (dir) => {
    await withServer(await demoApp(dir), async (base) => {
      for (const route of ["/", "/privacy", "/imprint", "/api/health", "/style.css", "/landing.js", "/login.js", "/fonts/nunito-latin-400.woff2"]) {
        const res = await get(base, route);
        assert.equal(res.status, 200, route);
        assert.deepEqual(cookieList(res), [], route);
      }
      const saved = await postJson(base, "/api/beta-signup", {
        email: "parent@example.com",
        firstName: "Alex",
        consentBeta: true,
        confirmAdult: true,
      });
      assert.equal(saved.status, 200);
      assert.deepEqual(cookieList(saved), []);

      for (const route of ["/", "/privacy", "/imprint"]) {
        const html = (await get(base, route)).body;
        assertNoAppLink(html);
        assert.match(html, /BravePocket Stories/);
        assert.doesNotMatch(html, /Kidly Storiez/);
        assert.match(html, /<title>[^<]*BravePocket Stories[^<]*<\/title>/);
      }
      const home = (await get(base, "/")).body;
      assert.match(home, /🌙 BravePocket Stories/);
      assert.match(home, /BravePocket Stories beta/);
      const privacy = (await get(base, "/privacy")).body;
      assert.match(privacy, /BravePocket Stories beta/);
    });
  });
});

test("BL-023-T04 unauthenticated app routes do not reach the AI", async () => {
  await withDir(async (dir) => {
    const client = fakeClient();
    await withServer(await demoApp(dir, {}, client), async (base) => {
      for (const route of ["/app", "/app/", "/app.html", "/App.html"]) {
        const res = await get(base, route);
        assert.equal(res.status, 302, route);
        assert.equal(res.headers.location, "/login");
        assert.equal(res.headers["cache-control"], "no-store");
      }
      for (const route of ["/%61pp.html", "/%61pp.js"]) {
        assert.equal((await get(base, route)).status, 404, route);
      }
      for (const route of ["/app.js", "/safety.js", "/fallback.js"]) {
        const res = await get(base, route);
        assert.equal(res.status, 401, route);
        assert.equal(res.headers["cache-control"], "no-store");
        assert.deepEqual(JSON.parse(res.body), { error: "Authentication required." });
      }
      const config = await get(base, "/api/config");
      assert.equal(config.status, 401);
      assert.equal(config.headers["cache-control"], "no-store");
      for (const route of ["/api/plan", "/api/story"]) {
        const res = await postJson(base, route, notes);
        assert.equal(res.status, 401, route);
        assert.equal(res.headers["cache-control"], "no-store");
        assert.deepEqual(JSON.parse(res.body), { error: "Authentication required." });
      }
      assert.equal(client.calls.length, 0);
    });
  });
});

test("BL-023-T05 GET /login and rejected POST /api/login set no session", async () => {
  await withDir(async (dir) => {
    await withServer(await demoApp(dir), async (base) => {
      const page = await get(base, "/login");
      assert.equal(page.status, 200);
      assert.equal(page.headers["cache-control"], "no-store");
      assert.equal(page.headers["content-security-policy"], CSP);
      assert.deepEqual(cookieList(page), []);
      assert.match(page.body, /<title>Sign in — BravePocket Stories<\/title>/);
      assert.match(page.body, /🌙 BravePocket Stories/);
      assert.doesNotMatch(page.body, /Kidly Storiez/);
      assert.match(page.body, /<form id="login-form" method="post" action="\/api\/login">/);
      assert.match(page.body, /id="login-email"/);
      assert.match(page.body, /id="login-password"/);

      const missing = await postJson(base, "/api/login", {});
      assert.equal(missing.status, 400);
      assert.deepEqual(JSON.parse(missing.body), { error: "Please enter your email and password." });
      assert.deepEqual(cookieList(missing), []);

      const badJson = await request(base, "/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{",
      });
      assert.equal(badJson.status, 400);
      assert.deepEqual(JSON.parse(badJson.body), { error: "Invalid JSON request body." });

      const wrong = await postJson(base, "/api/login", { email: EMAIL, password: "nope" });
      assert.equal(wrong.status, 401);
      assert.deepEqual(JSON.parse(wrong.body), { error: "Invalid email or password." });
      assert.deepEqual(cookieList(wrong), []);
    });
  });
});

test("BL-023-T06 a valid login opens /app and the story APIs", async () => {
  await withDir(async (dir) => {
    await withServer(await demoApp(dir), async (base) => {
      const loggedIn = await postJson(base, "/api/login", { email: ` ${EMAIL.toUpperCase()} `, password: pw });
      assert.equal(loggedIn.status, 200);
      assert.deepEqual(JSON.parse(loggedIn.body), { ok: true });
      const cookie = cookieList(loggedIn)[0];
      assert.match(cookie, /bravepocket_demo_session=[^;]+/);
      assert.match(cookie, /HttpOnly/);
      assert.match(cookie, /SameSite=Lax/);
      assert.match(cookie, /Path=\//);
      assert.match(cookie, /Max-Age=43200/);
      assert.doesNotMatch(cookie, /Secure/);
      const token = sessionValue(loggedIn);
      const headers = { cookie: `bravepocket_demo_session=${token}` };

      const secure = await postJson(base, "/api/login", { email: EMAIL, password: pw }, { "X-Forwarded-Proto": "https" });
      assert.match(cookieList(secure)[0], /; Secure$/);

      const loginAgain = await get(base, "/login", headers);
      assert.equal(loginAgain.status, 302);
      assert.equal(loginAgain.headers.location, "/app");

      const appPage = await get(base, "/app", headers);
      assert.equal(appPage.status, 200);
      assert.match(appPage.body, /<title>BravePocket Stories<\/title>/);
      assert.match(appPage.body, /BravePocket <span>Stories<\/span>/);
      assert.doesNotMatch(appPage.body, /Kidly Storiez/);
      assert.equal((await get(base, "/app.html", headers)).status, 200);
      assert.equal((await get(base, "/app.js", headers)).status, 200);

      const config = await get(base, "/api/config", headers);
      assert.equal(config.status, 200);
      assert.deepEqual(JSON.parse(config.body), { live: true, demoAuth: true });

      const planned = await postJson(base, "/api/plan", notes, headers);
      assert.equal(planned.status, 200);
      const plannedBody = JSON.parse(planned.body);
      assert.equal(plannedBody.sig, signPlan(plan, notes));

      const story = await postJson(base, "/api/story", {
        ...notes, plan, approved: true, sig: plannedBody.sig, partIndex: 0, history: [],
      }, headers);
      assert.equal(story.status, 200);
      assert.equal(story.headers["cache-control"], "no-store, no-cache, no-transform");
      const events = story.body.trim().split("\n").map((line) => JSON.parse(line));
      assert.ok(events.some((event) => event.type === "text"));
      assert.ok(events.some((event) => event.type === "options"));
    });
  });
});

test("BL-023-T07 logout clears the cookie and bad tokens are rejected", async () => {
  await withDir(async (dir) => {
    await withServer(await demoApp(dir), async (base) => {
      const loggedIn = await postJson(base, "/api/login", { email: EMAIL, password: pw });
      const token = sessionValue(loggedIn);
      const logout = await request(base, "/api/logout", {
        method: "POST",
        headers: { cookie: `bravepocket_demo_session=${token}`, "X-Forwarded-Proto": "https" },
      });
      assert.equal(logout.status, 200);
      assert.deepEqual(JSON.parse(logout.body), { ok: true });
      const cleared = cookieList(logout)[0];
      assert.match(cleared, /bravepocket_demo_session=/);
      assert.match(cleared, /Max-Age=0/);
      assert.match(cleared, /HttpOnly/);
      assert.match(cleared, /SameSite=Lax/);
      assert.match(cleared, /; Secure$/);

      const tampered = tamper(token);
      const expiredAuth = createDemoAuth({
        email: EMAIL,
        password: pw,
        secret: key,
        now: () => Date.now() - (13 * 60 * 60 * 1000),
      });
      for (const bad of [tampered, expiredAuth.createToken()]) {
        const page = await get(base, "/app", { cookie: `bravepocket_demo_session=${bad}` });
        assert.equal(page.status, 302);
        assert.equal(page.headers.location, "/login");
        const config = await get(base, "/api/config", { cookie: `bravepocket_demo_session=${bad}` });
        assert.equal(config.status, 401);
      }
    });
  });
});

test("BL-023-T08 POST /api/login rate limit is configurable", async () => {
  await withDir(async (dir) => {
    await withServer(await demoApp(dir, { loginLimit: { windowMs: 60_000, max: 2 } }), async (base) => {
      assert.equal((await postJson(base, "/api/login", { email: EMAIL, password: "nope" })).status, 401);
      assert.equal((await postJson(base, "/api/login", { email: EMAIL, password: "nope" })).status, 401);
      const limited = await postJson(base, "/api/login", { email: EMAIL, password: pw });
      assert.equal(limited.status, 429);
      assert.deepEqual(JSON.parse(limited.body), { error: "Too many sign-in attempts. Please try again in a few minutes." });
    });
  });
});

test("BL-023-T09 access mode fails closed and eval ignores demo env", async () => {
  await withDir(async (dir) => {
    const closed = [
      "/login", "/login/", "/login.js", "/app", "/app.html", "/api/config",
    ];
    async function expectClosed(app) {
      await withServer(app, async (base) => {
        for (const route of closed) assert.equal((await get(base, route)).status, 404, route);
        for (const route of ["/api/login", "/api/logout"]) {
          assert.equal((await request(base, route, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 404, route);
        }
        for (const route of ["/api/plan", "/api/story"]) {
          assert.equal((await postJson(base, route, notes)).status, 404, route);
        }
      });
    }

    await expectClosed(createApp({
      client: fakeClient(),
      env: demoEnv({ PUBLIC_LANDING_ONLY: "true" }),
      dataDir: dir,
    }));

    await withServer(createApp({
      client: fakeClient(),
      env: demoEnv({ PUBLIC_LANDING_ONLY: "true" }),
      landingOnly: false,
      dataDir: dir,
    }), async (base) => {
      assert.equal((await get(base, "/login")).status, 200);
    });

    await withServer(createApp({
      client: null,
      env: { PUBLIC_LANDING_ONLY: "true", NODE_ENV: "development" },
      landingOnly: false,
      dataDir: dir,
    }), async (base) => {
      assert.equal((await get(base, "/app")).status, 200);
      assert.equal((await get(base, "/login")).status, 404);
      const config = JSON.parse((await get(base, "/api/config")).body);
      assert.equal(config.live, false);
      assert.equal("demoAuth" in config, false);
    });

    await withWarns(async (warns) => {
      const app = createApp({
        client: null,
        env: { NODE_ENV: "production", PUBLIC_LANDING_ONLY: "false" },
        dataDir: dir,
      });
      assert.equal(warns.length, 1);
      await expectClosed(app);
    });

    await withWarns(async (warns) => {
      const app = createApp({
        client: null,
        env: { NODE_ENV: "production" },
        landingOnly: false,
        dataDir: dir,
      });
      assert.equal(warns.length, 1);
      await expectClosed(app);
    });

    for (const env of [
      { DEMO_LOGIN_EMAIL: EMAIL, NODE_ENV: "development" },
      { DEMO_LOGIN_PASSWORD: pw, NODE_ENV: "test" },
    ]) {
      await withWarns(async (warns) => {
        const app = createApp({ client: null, env, dataDir: dir });
        assert.equal(warns.length, 1);
        await expectClosed(app);
      });
    }

    await withServer(createApp({ client: null, env: { NODE_ENV: "development" }, dataDir: dir }), async (base) => {
      assert.equal((await get(base, "/app")).status, 200);
      assert.equal((await get(base, "/login")).status, 404);
      const config = JSON.parse((await get(base, "/api/config")).body);
      assert.equal("demoAuth" in config, false);
    });

    const evalSource = await fs.readFile(path.join(root, "eval", "run.js"), "utf8");
    assert.match(evalSource, /createApp\(\{ provider, env: \{\}, limit: \{ windowMs: 60_000, max: 100_000 \} \}\)/);
    assert.equal(resolveAccessMode({ NODE_ENV: "production", PUBLIC_LANDING_ONLY: "true" }).mode, "landing-only");
    assert.equal(resolveAccessMode({ DEMO_LOGIN_EMAIL: EMAIL, DEMO_LOGIN_PASSWORD: pw }, false).mode, "demo-gate");
  });
});

test("BL-023-T10 GET /privacy discloses the demo session cookie and sets none", async () => {
  await withDir(async (dir) => {
    await withServer(await demoApp(dir), async (base) => {
      const res = await get(base, "/privacy");
      assert.equal(res.status, 200);
      assert.deepEqual(cookieList(res), []);
      assert.match(res.body, /bravepocket_demo_session/);
      assert.match(res.body, /HttpOnly/);
      assert.match(res.body, /SameSite=Lax/);
      assert.match(res.body, /12 hours/);
      assert.match(res.body, /used only when logging into \/app/);
      assert.match(res.body, /set no cookies/);
    });
  });
});

test("BL-023-T11 compose and env example keep demo secrets on web only", async () => {
  const yaml = await fs.readFile(path.join(root, "docker-compose.yml"), "utf8");
  const webStart = yaml.indexOf("\n  web:\n");
  const cloudStart = yaml.indexOf("\n  cloudflared:\n");
  const web = yaml.slice(webStart, cloudStart);
  const cloud = yaml.slice(cloudStart);
  for (const key of ["DEMO_LOGIN_EMAIL", "DEMO_LOGIN_PASSWORD", "DEMO_SESSION_SECRET"]) {
    assert.match(web, new RegExp(`${key}: "\\$\\{${key}:-\\}"`));
    assert.equal(cloud.includes(key), false, key);
  }
  assert.match(web, /PUBLIC_LANDING_ONLY: "\$\{PUBLIC_LANDING_ONLY:-true\}"/);
  assert.doesNotMatch(yaml, /env_file/);

  const example = await fs.readFile(path.join(root, ".env.example"), "utf8");
  for (const key of ["DEMO_LOGIN_EMAIL", "DEMO_LOGIN_PASSWORD", "DEMO_SESSION_SECRET"]) {
    assert.match(example, new RegExp(`^${key}=\\s*$`, "m"));
  }
});

test("BL-023-T12 client, login script, and deploy doc match the gate", async () => {
  const appHtml = await fs.readFile(path.join(root, "public", "app.html"), "utf8");
  const appJs = await fs.readFile(path.join(root, "public", "app.js"), "utf8");
  const loginJs = await fs.readFile(path.join(root, "public", "login.js"), "utf8");
  const doc = await fs.readFile(path.join(root, "docs", "DEPLOY_TUNNEL.md"), "utf8");

  assert.match(appHtml, /<title>BravePocket Stories<\/title>/);
  assert.match(appHtml, /BravePocket <span>Stories<\/span>/);
  assert.match(appHtml, /<button id="logout-btn"[^>]*hidden>Sign out<\/button>/);
  assert.doesNotMatch(appHtml, /Kidly Storiez/);

  assert.match(appJs, /demoAuth/);
  assert.match(appJs, /logout-btn/);
  assert.match(appJs, /\/api\/logout/);
  assert.match(appJs, /fetch\("\/api\/config"\)[\s\S]*status === 401[\s\S]*goToLogin\(/);
  assert.match(appJs, /fetch\("\/api\/plan"[\s\S]*status === 401[\s\S]*goToLogin\(/);
  assert.match(appJs, /fetch\("\/api\/story"[\s\S]*status === 401[\s\S]*goToLogin\(/);

  assert.match(loginJs, /preventDefault\(\)/);
  assert.match(loginJs, /fetch\("\/api\/login"/);
  assert.match(loginJs, /JSON\.stringify\(\{ email: email\.value, password: entered \}\)/);

  assert.match(doc, /DEMO_LOGIN_EMAIL/);
  assert.match(doc, /DEMO_LOGIN_PASSWORD/);
  assert.match(doc, /DEMO_SESSION_SECRET/);
  assert.match(doc, /PUBLIC_LANDING_ONLY=false/);
  assert.match(doc, /PUBLIC_LANDING_ONLY=true/);
  assert.match(doc, /\/login/);
  assert.doesNotMatch(doc, /sk-ant-[A-Za-z0-9_-]{10,}/);
  assert.doesNotMatch(doc, /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/);
  assert.doesNotMatch(doc, /(?:^|[^\d])(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(?!\d)/m);
});
