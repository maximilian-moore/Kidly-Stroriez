# Deploy bravepocket.com with Docker and a Cloudflare Tunnel

This runbook publishes the beta landing page (`PUBLIC_LANDING_ONLY=true`) at
`https://bravepocket.com`. The host opens no inbound ports. `cloudflared` makes an
outbound connection to Cloudflare, and Cloudflare routes the public hostname to
`http://web:3000` on the Compose network.

Nothing here belongs in git except this runbook. The tunnel credential and any AI
keys stay in the host's untracked `.env` (mode `0600`).

## What you need

- Docker Engine and Docker Compose v2.
- A Cloudflare account that manages DNS for `bravepocket.com`.
- A Cloudflare Zero Trust tunnel you create in the dashboard. Copy its credential
  into `.env` on the host. Do not paste it into chat, a ticket, or a commit.

## 1. Configure the host

On the server, from a checkout of `main`:

```bash
cp .env.example .env
chmod 600 .env
```

Set these in `.env`:

```bash
PUBLIC_LANDING_ONLY=true
CONTACT_EMAIL=hello@bravepocket.com
CONTACT_PHONE=+49 15679 572869
TUNNEL_TOKEN=
```

Paste the tunnel credential after `TUNNEL_TOKEN=`. Leave it empty only if you are
starting the web container without the tunnel.

Optional:

- `HOST_PORT` — host port published for local checks. Default `3000`. If `3000` is
  already in use, set `HOST_PORT=3001`. The process inside the container still listens
  on `3000`, so the tunnel target stays `http://web:3000`.
- `BIND_ADDR` — default `127.0.0.1`, so the published port is reachable only from the
  host. Leave that default in place when the tunnel is how visitors arrive.
- `MEM_LIMIT` — memory limit for `web`. Default `512m`.
- `PLAN_SECRET` — leave empty for this milestone. See "Story app later" below.

`docker compose up` without `--profile tunnel` does not need `TUNNEL_TOKEN`, and it
does not need a `.env` file. Defaults are `PUBLIC_LANDING_ONLY=true`,
`CONTACT_EMAIL=hello@bravepocket.com`, and `DATA_DIR=/data`.

## 2. Point the tunnel at the web container

In Cloudflare Zero Trust, open **Networks → Tunnels**, then the tunnel whose
credential is in `.env`. Add a public hostname:

| Public hostname | Service |
|---|---|
| `bravepocket.com` | `http://web:3000` |

`web` is the Compose service name. Do not target a host port, and do not add
`--token` or a tunnel name to `docker-compose.yml`. The credential is passed only as
the `TUNNEL_TOKEN` environment variable on the `cloudflared` service.

## 3. Start

Web only, including a machine with no `.env`:

```bash
docker compose up -d --build
```

Web plus tunnel:

```bash
docker compose --profile tunnel up -d --build
```

`cloudflared` waits until `web` is healthy (`GET /api/health`) before it starts.

Check both:

```bash
docker compose --profile tunnel ps
```

`web` should be `healthy` and `cloudflared` should be `Up`.

## 4. Verify

Host-side checks use `docker compose port web 3000`, which follows `HOST_PORT` and
`BIND_ADDR`.

```bash
curl -fsS "http://$(docker compose port web 3000)/api/health"
```

That prints `{"ok":true}`.

These routes return `200`: `/`, `/privacy`, `/imprint`, `/style.css`, `/landing.js`,
and files under `/fonts/`.

These return `404`. Use `GET` for the pages and `POST` for the story APIs:

```bash
base="http://$(docker compose port web 3000)"
curl -s -o /dev/null -w "%{http_code}\n" "$base/app"
curl -s -o /dev/null -w "%{http_code}\n" "$base/app.html"
curl -s -o /dev/null -w "%{http_code}\n" "$base/api/config"
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$base/api/plan"
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$base/api/story"
```

Then open `https://bravepocket.com/`, `/privacy`, and `/imprint`. The legal pages
show `hello@bravepocket.com` and the Hamburg controller details. `/app` is a `404`,
not the story prototype.

Sign-ups are appended to `/data/beta-signups.jsonl` on the named volume `kidly-data`.
Read them with:

```bash
docker compose exec -u node web cat /data/beta-signups.jsonl
```

The file survives `docker compose restart`, `docker compose down` followed by `up`,
and image rebuilds.

**Never run `docker compose down -v` on this host.** `-v` deletes `kidly-data` and
every sign-up in it.

## 5. When the tunnel does not connect

`web` can stay healthy on its loopback port while `cloudflared` restarts. Read its
logs:

```bash
docker compose logs cloudflared
```

- An empty `TUNNEL_TOKEN` makes `cloudflared` exit `255`. The log says a tunnel ID
  or name is required.
- A malformed credential logs `Provided Tunnel token is not valid.`

Fix the `TUNNEL_TOKEN=` line in `.env` (mode `0600`) and run
`docker compose --profile tunnel up -d` again. Do not add `--token` or a tunnel name
to `docker-compose.yml`.

## 6. Back up sign-ups

Run this while `web` is up, before you edit the file. Write backups outside the git
checkout inside a `umask 077` subshell so the file is created with mode `0600` from
the start and never enters the repository or Docker build context:

```bash
mkdir -p -m 700 "$HOME/bravepocket-backups"
(umask 077 && docker compose exec -u node web cat /data/beta-signups.jsonl > "$HOME/bravepocket-backups/beta-signups.backup.jsonl")
```

Keep that backup off the public checkout and off any machine you do not control.
A backup is another copy of the same email addresses.

## 7. GDPR erasure and retention

`/privacy` says addresses are kept for at most 12 months or until the beta ends,
whichever comes first. Edit the live file only while `web` is stopped, so the rewrite
cannot race an append.

Always:

1. Back up first (section 6).
2. `docker compose stop web`.
3. Rewrite as the non-root user `node`, via `/data/beta-signups.jsonl.tmp`.
4. Delete old local backups and take a fresh backup from the rewritten file so withdrawn
   or expired addresses are not retained in backups.
5. Confirm `/data/beta-signups.jsonl.tmp` is gone.
6. `docker compose up -d --wait web` and confirm `web` is `healthy`.

The one-off container writes kept lines verbatim to `/data/beta-signups.jsonl.tmp`,
sets mode `0600`, renames that file onto `/data/beta-signups.jsonl`, and deletes
`/data/beta-signups.jsonl.tmp` in a `finally` block if something fails. Running as
`node` keeps `node:node` ownership.

### Withdrawal

Pass the address to erase via `TARGET_EMAIL` (never paste an untrusted email directly
into the JavaScript source). The script normalizes it with `trim().toLowerCase()`,
drops every line whose parsed `email` matches, and also drops a malformed line whose
raw lowercased text contains that address. It prints how many malformed lines it
dropped.

```bash
docker compose stop web
TARGET_EMAIL='person@example.com' docker compose run --rm --no-deps --user node -e TARGET_EMAIL web node -e '
import fs from "node:fs/promises";
const file = "/data/beta-signups.jsonl";
const tmp = "/data/beta-signups.jsonl.tmp";
const target = (process.env.TARGET_EMAIL || "").trim().toLowerCase();
if (!target) { console.error("Set TARGET_EMAIL"); process.exit(1); }
let droppedMalformed = 0;
try {
  let text = "";
  try { text = await fs.readFile(file, "utf8"); }
  catch (err) { if (err.code !== "ENOENT") throw err; }
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  const kept = [];
  for (const line of lines) {
    if (line.trim() === "") { kept.push(line); continue; }
    let row = null;
    try { row = JSON.parse(line); } catch { row = null; }
    const email = row && typeof row.email === "string" ? row.email.trim().toLowerCase() : "";
    if (email === target) continue;
    if (!row && line.toLowerCase().includes(target)) { droppedMalformed += 1; continue; }
    kept.push(line);
  }
  await fs.writeFile(tmp, kept.length ? kept.join("\n") + "\n" : "", { mode: 0o600 });
  await fs.chmod(tmp, 0o600);
  await fs.rename(tmp, file);
  console.log("malformed lines dropped: " + droppedMalformed);
} finally {
  await fs.rm(tmp, { force: true });
}
'
```

Delete old local backups and recreate a fresh backup from the rewritten file so the
withdrawn address is not retained in any backup copy:

```bash
rm -f "$HOME/bravepocket-backups/beta-signups.backup.jsonl"
(umask 077 && docker compose run --rm --no-deps --user node web cat /data/beta-signups.jsonl > "$HOME/bravepocket-backups/beta-signups.backup.jsonl")
```

### Retention (12 months)

The cutoff is `Date.now() - 365 * 24 * 60 * 60 * 1000` (UTC, 365 days). Lines whose
parsed `createdAt` is `<= cutoff` are dropped. A line that cannot be parsed, or that
has no valid `createdAt`, is kept and counted so you can inspect it.

```bash
docker compose stop web
docker compose run --rm --no-deps --user node web node -e '
import fs from "node:fs/promises";
const file = "/data/beta-signups.jsonl";
const tmp = "/data/beta-signups.jsonl.tmp";
const cutoff = Date.now() - 365 * 24 * 60 * 60 * 1000;
let warned = 0;
try {
  let text = "";
  try { text = await fs.readFile(file, "utf8"); }
  catch (err) { if (err.code !== "ENOENT") throw err; }
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  const kept = [];
  for (const line of lines) {
    if (line.trim() === "") { kept.push(line); continue; }
    let row = null;
    try { row = JSON.parse(line); } catch { row = null; }
    const created = Date.parse(row && row.createdAt);
    if (!row || Number.isNaN(created)) { warned += 1; kept.push(line); continue; }
    if (created <= cutoff) continue;
    kept.push(line);
  }
  await fs.writeFile(tmp, kept.length ? kept.join("\n") + "\n" : "", { mode: 0o600 });
  await fs.chmod(tmp, 0o600);
  await fs.rename(tmp, file);
  console.log("lines kept without a valid createdAt: " + warned);
} finally {
  await fs.rm(tmp, { force: true });
}
'
```

Apply the same cutoff to backups, or delete them and back up again from the rewritten
file. At the end of the beta, delete `/data/beta-signups.jsonl` and every backup copy
instead of rewriting.

### After a withdrawal or a retention cleanup

```bash
docker compose run --rm --no-deps --user node web node -e '
import fs from "node:fs/promises";
fs.access("/data/beta-signups.jsonl.tmp").then(() => { console.error("tmp still present"); process.exit(1); }, () => console.log("no tmp file"));
'
docker compose up -d --wait web
curl -fsS "http://$(docker compose port web 3000)/api/health"
```

`web` should return to `healthy`. `{"ok":true}` confirms it.

## 8. Update the app

```bash
git pull
docker compose --profile tunnel up -d --build
```

Do not pass `-v`. The named volume keeps `/data/beta-signups.jsonl`.

## 9. Rotate the tunnel credential

1. In Cloudflare Zero Trust, create a new credential for this tunnel and revoke the
   old one after the new one is running.
2. Replace the value of `TUNNEL_TOKEN=` in `.env`. Keep the file mode `0600`.
3. Recreate the tunnel container: `docker compose --profile tunnel up -d`.

The value never goes on a command line and never goes into the `web` container.
`web` does not use `env_file`.

## 10. Founder demo login, or keep the story app closed

`PUBLIC_LANDING_ONLY` defaults to `true`, so `/app`, `/login`, and the story APIs
return 404. The landing page and beta sign-up stay public.

To open the founder demo on bravepocket.com, set these in `.env` (mode `0600`)
and leave the values out of git:

- `PUBLIC_LANDING_ONLY=false`
- `DEMO_LOGIN_EMAIL` — the founder sign-in email
- `DEMO_LOGIN_PASSWORD` — the founder sign-in password
- `DEMO_SESSION_SECRET` — a long random string so the session stays valid across
  container restarts
- `NVIDIA_API_KEY` or `ANTHROPIC_API_KEY`, plus `PLAN_SECRET`, only when the demo
  should generate live stories

Compose passes `DEMO_LOGIN_EMAIL`, `DEMO_LOGIN_PASSWORD`, and `DEMO_SESSION_SECRET`
only to `web`, never to `cloudflared`. Then run `docker compose up -d --build web`.
Founders open `/login` or `/app` directly. The landing page does not link to `/app`.

If production is missing either demo credential, the server stays landing-only
and does not open `/app`.

To close the demo, set `PUBLIC_LANDING_ONLY=true` (or clear both demo credentials)
and run `docker compose up -d --build web`. `/` and beta sign-up keep working.
`/app` and `/login` return 404.
