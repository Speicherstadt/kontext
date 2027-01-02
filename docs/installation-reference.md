---
title: "Server settings reference"
description: >-
  Every setting in deploy/.env and every variable the Kontext server reads, with defaults, and how
  to pass the ones that compose.yaml does not forward.
---

# Server reference

Look up a setting here. More: [Hardening and blocklists](installation-hardening.md) · [Reverse proxy](installation-reverse-proxy.md) · [Troubleshooting](installation-troubleshooting.md).

## Settings at a glance { #einstellungen-im-uberblick }

### `deploy/.env` (Compose) { #deployenv-compose }

`compose.yaml` reads this file and passes each service only what it needs from it; `backup.sh` reads all of it. With Quadlet it doesn't exist: there the values are in the `.container` files and in `kontext.env`, `livekit.env` …, the backup values in `backup.env`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `KONTEXT_DOMAIN` | – | Kontext's address in the browser: certificate (Caddy), `https://<…>` as `BETTER_AUTH_URL`, Stalwart's public address |
| `STALWART_HOSTNAME` | – | name of the mail server (MX, reverse DNS) |
| `MAIL_DOMAIN` | empty | the mail domain: Caddy serves `mta-sts.<…>` (MTA-STS) and `openpgpkey.<…>` (WKD) |
| `ACME_EMAIL` | – | address for Let's Encrypt (with the profile `https`) |
| `TAILSCALE_IP` | `127.0.0.1` | where Stalwart's admin (port 8080) listens; with Tailscale, the server's Tailscale address |
| `KONTEXT_SECRET` | – | required, at least 32 characters; becomes `BETTER_AUTH_SECRET` |
| `STALWART_ADMIN_KEY` | empty | API key for [Company admin](installation-company-admin.md#firmenverwaltung-einschalten) |
| `STALWART_BLOB_KEY` | empty | Stalwart encrypts mail and files with it (`openssl rand -base64 32`); once set, never change it ([Encrypt storage](installation.md#speicher-verschlusseln)) |
| `KONTEXT_VERSION` | – | required: version of the `tristanteu/kontext` image |
| `STALWART_VERSION` | – | required: version of `stalwartlabs/stalwart` (without “v”), raised together with `KONTEXT_VERSION` |
| `COMPOSE_PROFILES` | – | `https` or `proxy`, plus `calls` and `documents` ([profiles](#profiles)) |
| `KONTEXT_TRUSTED_PROXIES` | empty | only with `proxy`: the reverse proxy in front, as Caddy sees it ([details](#profiles)) |
| `KONTEXT_HTTP_PORT` | `8081` | with `proxy`: Caddy's port on `127.0.0.1` |
| `LIVEKIT_SECRET` | empty | secret for LiveKit and LiveKit SIP; empty: no calls |
| `SCHREIBZEUG_URL` | empty | address of Documents; empty: no module |
| `SCHREIBZEUG_CLIENT_SECRET` | empty | secret with which Schreibzeug signs in to Kontext |
| `SCHREIBZEUG_VERSION` | `latest` | version of the `tristanteu/schreibzeug` image |
| `PLACES_URL` | Photon by komoot | place suggestions; empty: off ([Location suggestions](installation-modules.md#ortsvorschlage)) |
| `KONTEXT_APP_NAME`, `KONTEXT_APP_COLOR` | `Kontext`, `gray` | name and icon color of the app, until set in Company admin ([App name and icon](installation-modules.md#app-name)) |
| `RESTIC_REPOSITORY`, `RESTIC_PASSWORD` | – | target and password of the [backups](installation-backups.md#5-backups) |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | – | keys for an S3 target |
| `BACKUP_WARN_GB` | `8` | from this backup size on, `backup.sh` writes a warning |

### Profiles and trusted proxies { #profiles }

- **`https`:** Caddy on ports 80 and 443 with its certificates.
- **`proxy`:** [behind a reverse proxy](installation-reverse-proxy.md).
- **`calls`:** LiveKit, LiveKit SIP, Redis. **`documents`:** Schreibzeug.
- **`KONTEXT_TRUSTED_PROXIES`:** address or network, several in quotes. Only from there does Caddy take the client's address. Empty, as with `https`: nobody.

### The Kontext server { #der-kontext-server }

What the server itself reads. `compose.yaml` sets only the lines under `kontext: environment:`; with Quadlet they are in `kontext.container` and `kontext.env`. The image sets `PORT=3000`, `STATIC_DIR=/app/dist`, `DATABASE_PATH=/data/kontext.db` and `NODE_ENV=production`. The defaults in the table are those without the image (development).

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `18090` | port of the server (3000 in the image) |
| `STALWART_URL` | `http://127.0.0.1:18080` | Stalwart's HTTP, direct (in Compose `http://stalwart:8080`) |
| `BETTER_AUTH_URL` | `http://localhost:5173` | public address of Kontext |
| `BETTER_AUTH_SECRET` | – | required, at least 32 characters, not `change-me`: signs the sessions, encrypts the Stalwart tokens |
| `DATABASE_PATH` | `.dev/server/kontext.db` | the SQLite database (in the image `/data/kontext.db`) |
| `SIGN_IN_PER_MINUTE` | `10` | sign-ins per minute and IP address |
| `TRUSTED_PROXIES` | empty | trusted proxies for `X-Forwarded-For`, comma-separated IPs or CIDRs; empty: one hop in loopback/private networks |
| `STALWART_ADMIN_KEY` | empty | API key (`API_…`) or `name:passwort` for Company admin |
| `DOH_URL` | `https://cloudflare-dns.com/dns-query` | DNS over HTTPS (JSON API) for “Email security” and the S/MIME certificate search |
| `SMIME_ROOTS` | empty | PEM file with additional S/MIME authorities, such as a public-sector PKI; easier under *Administration → S/MIME authorities* |
| `LIVEKIT_URL` | empty | LiveKit's API as the server reaches it (in Compose `http://livekit:7880`) |
| `LIVEKIT_API_KEY` | empty | LiveKit key (in Compose `kontext`) |
| `LIVEKIT_API_SECRET` | empty | LiveKit secret, at least 32 characters; without these three, no calls |
| `LIVEKIT_PUBLIC_URL` | empty | where browsers reach LiveKit, if not via Kontext's address (`/rtc` via Caddy) |
| `PHONE_SIP_HOST` | host of `BETTER_AUTH_URL` | where the phone boxes reach LiveKit SIP |
| `PHONE_SIP_PORT` | `5060` | SIP port (TCP) for that |
| `SCHREIBZEUG_URL` | empty | address of Schreibzeug; with it, “Documents” is available |
| `SCHREIBZEUG_CLIENT_ID` | `schreibzeug` | client ID of Schreibzeug (its `OIDC_CLIENT_ID`) |
| `SCHREIBZEUG_CLIENT_SECRET` | empty | its `OIDC_CLIENT_SECRET`, at least 32 characters |
| `PLACES_URL` | `https://photon.komoot.io/api/` | Photon for place suggestions; empty: off |
| `KONTEXT_APP_NAME` | `Kontext` | name of the app, up to 40 characters, until set in Company admin |
| `KONTEXT_APP_COLOR` | `gray` | color of its icon ([colors](installation-modules.md#app-name)), until set in Company admin |
| `STATIC_DIR` | empty | the built app; if set, the server serves it as well |
| `NODE_ENV` | – | `production` in the image; otherwise development values (a fixed secret, admin and LiveKit for development) |

Only for tests: `MAIL_SYNC_ALLOW_PLAIN`, `UNSUBSCRIBE_ANY_TARGET`, `CALENDAR_SUBSCRIBE_ANY_TARGET`, `PUSH_ANY_ENDPOINT`, `SNOOZE_TICK_MS`, `SECOND_STEP_TICK_MS`, `REMINDER_TICK_MS`, `RULE_TASK_TICK_MS`, `OVERDUE_TICK_MS`, `M365_LOGIN_URL` and `GRAPH_URL` (see [Stand-ins for other services](development-stand-ins.md)).

## Variables Compose does not pass on { #not-passed }

`DOH_URL`, `SMIME_ROOTS`, `LIVEKIT_PUBLIC_URL`, `PHONE_SIP_HOST`, `PHONE_SIP_PORT`, `SIGN_IN_PER_MINUTE` and `TRUSTED_PROXIES`, entered in `.env`, don't arrive in the container.

With Compose, add each as a line under `kontext: environment:` in `deploy/compose.yaml`. It is a local change: if a `git pull` hits the same spot, run `git stash` before and `git stash pop` after. A PEM file for `SMIME_ROOTS` also has to get into the container:

```yaml
  kontext:
    environment:
      # … the existing lines
      SMIME_ROOTS: /etc/kontext/smime-roots.pem
      DOH_URL: https://<eigener DoH-Dienst mit JSON-API>/dns-query
    volumes:
      - kontext-data:/data
      - ./smime-roots.pem:/etc/kontext/smime-roots.pem:ro
```

The file then sits next to it as `deploy/smime-roots.pem` and must be readable for the user `bun` in the container (`chmod 644`).

With Quadlet, the variables go into `kontext.env` and the file via `Volume=/opt/kontext/deploy/smime-roots.pem:/etc/kontext/smime-roots.pem:ro` into `kontext.container`; then `systemctl daemon-reload` and `systemctl restart kontext`.
