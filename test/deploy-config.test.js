import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../src/app.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(name) {
  return fs.readFile(path.join(root, name), "utf8");
}

function serviceBlock(yaml, name, next) {
  const start = `\n  ${name}:\n`;
  const from = yaml.indexOf(start);
  assert.ok(from >= 0, `missing service ${name}`);
  const rest = yaml.slice(from + start.length);
  const end = rest.indexOf(next);
  assert.ok(end > 0, `missing end of service ${name}`);
  return rest.slice(0, end);
}

test("BL-002-T01 Dockerfile uses node:22-alpine, non-root node, and /data", async () => {
  const docker = await read("Dockerfile");
  const from = docker.indexOf("FROM node:22-alpine");
  const install = docker.indexOf("RUN npm ci --omit=dev --ignore-scripts");
  const data = docker.indexOf("RUN mkdir -p /data && chown node:node /data && chmod 700 /data");
  const user = docker.indexOf("\nUSER node\n");
  assert.ok(from >= 0 && install > from && data > install && user > data);
  assert.match(docker, /^ENV NODE_ENV=production PORT=3000 DATA_DIR=\/data$/m);
  assert.match(docker, /^EXPOSE 3000$/m);
  assert.match(docker, /^CMD \["node", "src\/server\.js"\]$/m);
});

test("BL-002-T02 .dockerignore excludes secrets, git metadata, and local data", async () => {
  const text = await read(".dockerignore");
  const lines = new Set(text.split("\n").map((line) => line.trim()).filter(Boolean));
  for (const entry of [".git", ".env", ".env.*", "node_modules", "data", "*.jsonl", "docs", "test", "eval", ".review", ".claude"]) {
    assert.ok(lines.has(entry), entry);
  }
});

test("BL-002-T03 docker-compose.yml isolates the tunnel credential from web", async () => {
  const yaml = await read("docker-compose.yml");
  assert.doesNotMatch(yaml, /env_file/);
  const web = serviceBlock(yaml, "web", "\n  cloudflared:\n");
  const cloud = serviceBlock(yaml, "cloudflared", "\nvolumes:\n");

  assert.match(web, /build: \./);
  assert.match(web, /image: kidly-storiez-web:local/);
  assert.doesNotMatch(web, /TUNNEL_TOKEN/);
  assert.match(web, /PUBLIC_LANDING_ONLY: "\$\{PUBLIC_LANDING_ONLY:-true\}"/);
  assert.match(web, /CONTACT_EMAIL: "\$\{CONTACT_EMAIL:-hello@bravepocket\.com\}"/);
  assert.match(web, /DATA_DIR: \/data/);
  assert.match(web, /kidly-data:\/data/);
  assert.match(web, /\$\{BIND_ADDR:-127\.0\.0\.1\}:\$\{HOST_PORT:-3000\}:3000/);
  assert.match(web, /\/api\/health/);
  assert.match(web, /restart: unless-stopped/);
  assert.match(web, /init: true/);
  assert.match(web, /cap_drop:\n      - ALL/);
  assert.match(web, /no-new-privileges:true/);
  assert.match(web, /\$\{MEM_LIMIT:-512m\}/);

  assert.match(cloud, /profiles:\n      - tunnel/);
  assert.match(cloud, /image: cloudflare\/cloudflared:\d{4}\.\d+\.\d+/);
  assert.doesNotMatch(cloud, /image: cloudflare\/cloudflared:latest/);
  assert.match(cloud, /command: tunnel --no-autoupdate run/);
  assert.doesNotMatch(cloud, /--token/);
  assert.match(cloud, /TUNNEL_TOKEN: "\$\{TUNNEL_TOKEN:-\}"/);
  assert.doesNotMatch(cloud, /NVIDIA_API_KEY|ANTHROPIC_API_KEY|PLAN_SECRET/);
  assert.match(cloud, /condition: service_healthy/);
  assert.match(cloud, /cap_drop:\n      - ALL/);
  assert.match(cloud, /no-new-privileges:true/);
  assert.match(yaml, /^volumes:\n  kidly-data: \{\}$/m);
});

test("BL-002-T04 .env.example lists deploy variables with empty values", async () => {
  const text = await read(".env.example");
  for (const key of [
    "TUNNEL_TOKEN", "PLAN_SECRET", "HOST_PORT", "BIND_ADDR", "MEM_LIMIT",
    "PUBLIC_LANDING_ONLY", "DATA_DIR", "CONTACT_EMAIL", "CONTACT_PHONE",
  ]) {
    assert.match(text, new RegExp(`^${key}=\\s*$`, "m"), key);
  }
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    assert.match(line, /^[A-Z0-9_]+=\s*$/, line);
  }
});

test("BL-002-T05 docs/DEPLOY_TUNNEL.md is the public deploy runbook", async () => {
  const doc = await read("docs/DEPLOY_TUNNEL.md");
  const setup = await read("docs/SETUP.md");
  const readme = await read("README.md");
  assert.match(setup, /DEPLOY_TUNNEL\.md/);
  assert.match(readme, /docs\/DEPLOY_TUNNEL\.md/);

  assert.match(doc, /http:\/\/web:3000/);
  assert.match(doc, /docker compose --profile tunnel up -d --build/);
  assert.match(doc, /\/api\/health/);
  assert.match(doc, /docker compose port web 3000/);
  assert.match(doc, /GET/);
  assert.match(doc, /"\$base\/app"/);
  assert.match(doc, /"\$base\/app\.html"/);
  assert.match(doc, /"\$base\/api\/config"/);
  assert.match(doc, /-X POST "\$base\/api\/plan"/);
  assert.match(doc, /-X POST "\$base\/api\/story"/);
  assert.match(doc, /kidly-data/);
  assert.match(doc, /docker compose down -v/);
  assert.match(doc, /beta-signups\.backup\.jsonl/);
  assert.match(doc, /umask 077/);
  assert.match(doc, /docker compose stop web/);
  assert.match(doc, /TARGET_EMAIL=.*docker compose run --rm --no-deps --user node -e TARGET_EMAIL web node -e/);
  assert.match(doc, /process\.env\.TARGET_EMAIL/);
  assert.match(doc, /\/data\/beta-signups\.jsonl\.tmp/);
  assert.match(doc, /0600/);
  assert.match(doc, /finally/);
  assert.match(doc, /trim\(\)\.toLowerCase\(\)/);
  assert.match(doc, /malformed/);
  assert.match(doc, /Date\.now\(\) - 365 \* 24 \* 60 \* 60 \* 1000/);
  assert.match(doc, /createdAt/);
  assert.match(doc, /docker compose up -d --wait web/);
  assert.doesNotMatch(doc, /grep -vi/);
  assert.match(doc, /Provided Tunnel token is not valid\./);
  assert.match(doc, /exit `255`/);

  assert.doesNotMatch(doc, /\.ts\.net|tailscale/i);
  assert.doesNotMatch(doc, /(?:^|[^\d])(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3})(?!\d)/);
  assert.doesNotMatch(doc, /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/);
  assert.doesNotMatch(doc, /sk-ant-[A-Za-z0-9_-]{10,}/);
});

test("BL-002-T06 landing-only Compose defaults serve the public pages and keep sign-ups", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "kidly-deploy-"));
  const env = {
    PUBLIC_LANDING_ONLY: "true",
    CONTACT_EMAIL: "hello@bravepocket.com",
    CONTACT_PHONE: "+49 15679 572869",
    DATA_DIR: dir,
  };
  const signup = {
    email: "parent@example.com",
    firstName: "Alex",
    consentBeta: true,
    confirmAdult: true,
  };
  const file = path.join(dir, "beta-signups.jsonl");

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

  try {
    await withServer(createApp({ env }), async (base) => {
      for (const route of ["/", "/privacy", "/imprint", "/api/health", "/style.css", "/landing.js"]) {
        const res = await fetch(base + route);
        assert.equal(res.status, 200, route);
      }
      const privacy = await (await fetch(base + "/privacy")).text();
      const imprint = await (await fetch(base + "/imprint")).text();
      for (const html of [privacy, imprint]) {
        assert.ok(html.includes("hello@bravepocket.com"));
        assert.ok(html.includes("+49 15679 572869"));
      }
      for (const route of ["/app", "/app.html", "/api/config"]) {
        assert.equal((await fetch(base + route)).status, 404, route);
      }
      for (const route of ["/api/plan", "/api/story"]) {
        const res = await fetch(base + route, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        assert.equal(res.status, 404, route);
      }
      const saved = await fetch(base + "/api/beta-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(signup),
      });
      assert.equal(saved.status, 200);
      const stored = (await fs.readFile(file, "utf8")).trim().split("\n");
      assert.equal(stored.length, 1);
      assert.equal(JSON.parse(stored[0]).email, "parent@example.com");
    });

    await withServer(createApp({ env }), async (base) => {
      const again = await fetch(base + "/api/beta-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...signup, email: " Parent@Example.com " }),
      });
      assert.equal(again.status, 200);
      const stored = (await fs.readFile(file, "utf8")).trim().split("\n").filter(Boolean);
      assert.equal(stored.length, 1);
      assert.equal(JSON.parse(stored[0]).email, "parent@example.com");
    });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
