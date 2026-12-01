import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp, signPlan } from "../src/app.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CSP = "default-src 'self'; font-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'";
const SUCCESS = { ok: true, message: "Thank you! We'll be in touch about the beta." };
const fonts = [400, 700, 800].flatMap((weight) => [
  `nunito-latin-${weight}.woff2`,
  `nunito-latin-ext-${weight}.woff2`,
]);

const notes = { age: 5, hero: "pip", happened: "Fought over a toy car", felt: "Angry", did: "Grabbed it" };
const plan = { title: "T", theme: "Sharing", lesson: "Share", setting: "Meadow", echo: "Like today", choices: ["a", "b"] };

function fakeClient() {
  return {
    beta: {
      messages: {
        async create() {
          return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ safe: true, ...plan }) }] };
        },
        stream() {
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

async function withServer(app, fn) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
  }
}

async function withDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "kidly-beta-"));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const post = (base, body, extra = {}) => fetch(`${base}/api/beta-signup`, {
  method: "POST",
  headers: { "Content-Type": "application/json", ...extra.headers },
  body: extra.raw ?? JSON.stringify(body),
});

const valid = (email = "parent@example.com") => ({
  email, firstName: "Alex", consentBeta: true, confirmAdult: true,
});

async function lines(dir) {
  try {
    const text = await fs.readFile(path.join(dir, "beta-signups.jsonl"), "utf8");
    return text.split("\n").filter((line) => line.trim());
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

function assertNoAppLink(html) {
  assert.doesNotMatch(html, /href\s*=\s*["'][^"']*\/app(?:\.html)?\/?["']/);
}

test("BL-022-T01 GET / is the beta landing page with privacy headers and no cookie", async () => {
  await withServer(createApp({ client: null, env: {} }), async (base) => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /text\/html/);
    const html = await res.text();
    for (const text of [
      "Now in beta testing",
      "Turn today into tonight's story.",
      "Made from your child's day",
      "Your child chooses what happens",
      "You approve every story first",
    ]) assert.ok(html.includes(text), text);
    assert.match(html, /href="\/app"/);
    assert.match(html, /href="\/privacy"/);
    assert.match(html, /href="\/imprint"/);
    assert.equal(res.headers.get("set-cookie"), null);
    assert.equal(res.headers.get("content-security-policy"), CSP);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
    assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { ok: true });
  });
});

test("BL-022-T02 self-hosted Nunito files have no external font or CDN references", async () => {
  const banned = ["fonts.googleapis.com", "fonts.gstatic.com", "cdn.jsdelivr.net", "unpkg.com", "cdnjs.cloudflare.com"];
  async function walk(dir) {
    const found = [];
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) found.push(...await walk(full));
      else found.push(full);
    }
    return found;
  }
  const files = [...await walk(path.join(root, "public")), path.join(root, "src", "pages.js")];
  for (const file of files) {
    const text = (await fs.readFile(file)).toString("latin1");
    for (const host of banned) assert.equal(text.includes(host), false, `${file} mentions ${host}`);
  }
  for (const name of fonts) {
    const bytes = await fs.readFile(path.join(root, "public", "fonts", name));
    assert.equal(bytes.subarray(0, 4).toString("ascii"), "wOF2", name);
  }
  const license = await fs.readFile(path.join(root, "public", "fonts", "OFL.txt"), "utf8");
  assert.match(license, /SIL Open Font License, Version 1\.1/);
});

test("BL-022-T03 /app serves the story prototype and the story API still works", async () => {
  const sig = signPlan(plan, notes);
  await withServer(createApp({ client: fakeClient(), env: {} }), async (base) => {
    for (const route of ["/app", "/app/"]) {
      const res = await fetch(`${base}${route}`);
      assert.equal(res.status, 200, route);
      const html = await res.text();
      for (const asset of ["/style.css", "/safety.js", "/fallback.js", "/app.js"]) assert.ok(html.includes(asset), asset);
      assert.match(html, /href="\/"/);
    }
    assert.deepEqual(await (await fetch(`${base}/api/config`)).json(), { live: true });
    const planned = await fetch(`${base}/api/plan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(notes),
    });
    assert.equal(planned.status, 200);
    const plannedBody = await planned.json();
    assert.equal(plannedBody.theme, "Sharing");
    assert.equal(plannedBody.sig, sig);
    const story = await fetch(`${base}/api/story`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...notes, plan, approved: true, sig, partIndex: 0, history: [] }),
    });
    assert.equal(story.status, 200);
    const events = (await story.text()).trim().split("\n").map((line) => JSON.parse(line));
    assert.ok(events.some((event) => event.type === "text"));
    assert.ok(events.some((event) => event.type === "options"));
  });
});

test("BL-022-T04 GET /privacy names the controller, hosting, and GDPR basis", async () => {
  await withServer(createApp({ client: null, env: {} }), async (base) => {
    for (const route of ["/privacy", "/privacy/"]) {
      const res = await fetch(`${base}${route}`);
      assert.equal(res.status, 200, route);
      const html = await res.text();
      for (const text of [
        "bravepocket.com",
        "Maximilian Moore",
        "c/o IP-Management #9448",
        "Ludwig-Erhard-Straße 18",
        "20459 Hamburg",
        "hello@bravepocket.com",
        "+49 15679 572869",
        "Cloudflare",
        "Anthropic",
        "NVIDIA",
        "Art. 6(1)(a)",
        "12 months",
        "Beta unsubscribe / deletion",
      ]) assert.ok(html.includes(text), text);
      assert.ok(!html.includes("Tunnel"), "does not expose tunnel transport detail");
      assert.ok(!html.includes("self-hosted in"), "does not expose self-hosted topology detail");
      assert.equal(res.headers.get("set-cookie"), null);
    }
  });
});

test("BL-022-T05 GET /imprint shows the provider identity", async () => {
  await withServer(createApp({ client: null, env: {} }), async (base) => {
    for (const route of ["/imprint", "/imprint/"]) {
      const res = await fetch(`${base}${route}`);
      assert.equal(res.status, 200, route);
      const html = await res.text();
      for (const text of [
        "bravepocket.com",
        "Maximilian Moore",
        "c/o IP-Management #9448",
        "Ludwig-Erhard-Straße 18",
        "20459 Hamburg",
        "hello@bravepocket.com",
        "+49 15679 572869",
        "§ 18 Abs. 2 MStV",
      ]) assert.ok(html.includes(text), text);
      assert.equal(res.headers.get("set-cookie"), null);
    }
  });
});

test("BL-022-T06 contact details from the environment are escaped", async () => {
  const env = { CONTACT_EMAIL: 'ada"<script>@example.com', CONTACT_PHONE: "+49 <script>" };
  await withServer(createApp({ client: null, env }), async (base) => {
    for (const route of ["/privacy", "/imprint"]) {
      const html = await (await fetch(`${base}${route}`)).text();
      assert.match(html, /ada&quot;&lt;script&gt;@example.com/);
      assert.match(html, /\+49 &lt;script&gt;/);
      assert.doesNotMatch(html, /<script>/);
    }
  });
});

test("BL-022-T07 a valid sign-up is stored once, without an IP or child details", async () => {
  await withDir(async (dir) => {
    await withServer(createApp({ client: null, env: {}, dataDir: dir }), async (base) => {
      const res = await post(base, { ...valid(" Parent@Example.com "), firstName: "\r\nAlex\x1b\x07\n" });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), SUCCESS);
      const stored = (await lines(dir)).map((line) => JSON.parse(line));
      assert.equal(stored.length, 1);
      assert.equal(stored[0].email, "parent@example.com");
      assert.equal(stored[0].firstName, "Alex");
      assert.equal(stored[0].consentBeta, true);
      assert.equal(stored[0].confirmAdult, true);
      assert.equal(stored[0].consentVersion, "2026-11-30");
      assert.match(stored[0].createdAt, /^\d{4}-\d{2}-\d{2}T/);
      assert.deepEqual(Object.keys(stored[0]).sort(), ["confirmAdult", "consentBeta", "consentVersion", "createdAt", "email", "firstName"]);
    });
  });
});

test("BL-022-T08 an omitted first name is stored as an empty string", async () => {
  await withDir(async (dir) => {
    await withServer(createApp({ client: null, env: {}, dataDir: dir }), async (base) => {
      const body = valid();
      delete body.firstName;
      const res = await post(base, body);
      assert.equal(res.status, 200);
      assert.equal(JSON.parse((await lines(dir))[0]).firstName, "");
    });
  });
});

test("BL-022-T09 invalid sign-ups are rejected and nothing is written", async () => {
  await withDir(async (dir) => {
    await withServer(createApp({ client: null, env: {}, dataDir: dir }), async (base) => {
      const cases = [
        [{ consentBeta: true, confirmAdult: true }, "Please enter a valid email address."],
        [valid("not-an-email"), "Please enter a valid email address."],
        [{ ...valid(), consentBeta: false }, "Please agree to be contacted about the beta."],
        [{ ...valid(), consentBeta: "true" }, "Please agree to be contacted about the beta."],
        [{ ...valid(), confirmAdult: false }, "Please confirm that you are 18 or older."],
        [{ ...valid(), confirmAdult: "true" }, "Please confirm that you are 18 or older."],
        [{ ...valid(), firstName: 12 }, "First name must be text."],
      ];
      for (const [body, error] of cases) {
        const res = await post(base, body);
        assert.equal(res.status, 400);
        assert.deepEqual(await res.json(), { error });
      }
      for (const raw of ["{", "null", "[]", "\"hello\""]) {
        const res = await post(base, null, { raw });
        assert.equal(res.status, raw === "{" ? 400 : 400);
        const payload = await res.json();
        assert.equal(payload.error, raw === "{"
          ? "Invalid JSON request body."
          : "Please enter a valid email address.");
      }
      assert.deepEqual(await lines(dir), []);
    });
  });
});

test("BL-022-T10 a duplicate email, including concurrent requests, is not stored twice", async () => {
  await withDir(async (dir) => {
    await fs.writeFile(path.join(dir, "beta-signups.jsonl"), [
      "",
      "not json",
      JSON.stringify({ email: "kept@example.com", firstName: "", consentBeta: true, confirmAdult: true, consentVersion: "2026-11-30", createdAt: "2026-11-30T00:00:00.000Z" }),
      "",
    ].join("\n"));
    await withServer(createApp({ client: null, env: {}, dataDir: dir }), async (base) => {
      const again = await post(base, valid(" Kept@Example.com "));
      assert.equal(again.status, 200);
      assert.deepEqual(await again.json(), SUCCESS);
      const [first, second] = await Promise.all([
        post(base, valid(" Parent@Example.com ")),
        post(base, { email: "parent@example.com", consentBeta: true, confirmAdult: true }),
      ]);
      assert.equal(first.status, 200);
      assert.equal(second.status, 200);
      assert.deepEqual(await first.json(), SUCCESS);
      assert.deepEqual(await second.json(), SUCCESS);
      const stored = [];
      for (const line of await lines(dir)) {
        try { stored.push(JSON.parse(line)); } catch { /* seeded corrupted line */ }
      }
      assert.deepEqual(stored.map((row) => row.email), ["kept@example.com", "parent@example.com"]);
    });
  });
});

test("BL-022-T11 a filled honeypot looks like success and writes nothing", async () => {
  await withDir(async (dir) => {
    await withServer(createApp({ client: null, env: {}, dataDir: dir }), async (base) => {
      const res = await post(base, { email: "not-an-email", website: "https://spam.test" });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), SUCCESS);
      assert.deepEqual(await lines(dir), []);
    });
  });
});

test("BL-022-T12 sign-up requests are rate limited per IP", async () => {
  await withDir(async (dir) => {
    const app = createApp({ client: null, env: {}, dataDir: dir, signupLimit: { windowMs: 60_000, max: 2 } });
    await withServer(app, async (base) => {
      assert.equal((await post(base, valid("one@example.com"))).status, 200);
      assert.equal((await post(base, valid("two@example.com"))).status, 200);
      const limited = await post(base, valid("three@example.com"));
      assert.equal(limited.status, 429);
      assert.deepEqual(await limited.json(), { error: "Too many sign-up attempts. Please try again in a few minutes." });
      assert.equal((await lines(dir)).length, 2);
    });
  });
});

test("BL-022-T13 an unwritable data directory returns 500 and no personal data in the response", async () => {
  await withDir(async (dir) => {
    const blocked = path.join(dir, "not-a-directory");
    await fs.writeFile(blocked, "x");
    await withServer(createApp({ client: null, env: {}, dataDir: blocked }), async (base) => {
      const res = await post(base, valid());
      assert.equal(res.status, 500);
      assert.deepEqual(await res.json(), { error: "Could not save your sign-up right now. Please try again later." });
    });
  });
});

test("BL-022-T14 every self-hosted Nunito file is served", async () => {
  await withServer(createApp({ client: null, env: {} }), async (base) => {
    for (const name of fonts) {
      const res = await fetch(`${base}/fonts/${name}`);
      assert.equal(res.status, 200, name);
      const bytes = Buffer.from(await res.arrayBuffer());
      assert.ok(bytes.length > 0, name);
      assert.equal(bytes.subarray(0, 4).toString("ascii"), "wOF2", name);
    }
  });
});

test("BL-022-T15 landing-only mode hides the story app and its APIs", async () => {
  async function check(make) {
    await withDir(async (dir) => {
      await withServer(make(dir), async (base) => {
        for (const route of ["/", "/privacy", "/imprint"]) {
          const res = await fetch(`${base}${route}`);
          assert.equal(res.status, 200, route);
          assertNoAppLink(await res.text());
        }
        assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { ok: true });
        const saved = await post(base, valid("beta@example.com"));
        assert.equal(saved.status, 200);
        assert.deepEqual(await saved.json(), SUCCESS);
        for (const asset of ["/style.css", "/landing.js", "/fonts/nunito-latin-400.woff2"]) {
          assert.equal((await fetch(`${base}${asset}`)).status, 200, asset);
        }
        for (const route of [
          "/app", "/app/", "/app.html", "/App.html", "/%61pp.html",
          "/app.js", "/safety.js", "/fallback.js",
          "/api/config", "/api/config/", "/API/CONFIG",
        ]) {
          assert.equal((await fetch(`${base}${route}`)).status, 404, route);
        }
        for (const route of ["/api/plan", "/api/plan/", "/API/PLAN", "/api/story", "/api/story/", "/API/STORY"]) {
          const res = await fetch(`${base}${route}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(notes),
          });
          assert.equal(res.status, 404, route);
        }
      });
    });
  }
  await check((dir) => createApp({ client: fakeClient(), env: {}, landingOnly: true, dataDir: dir }));
  await check((dir) => createApp({ client: fakeClient(), env: { PUBLIC_LANDING_ONLY: " TRUE " }, dataDir: dir }));
});
