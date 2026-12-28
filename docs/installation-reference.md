---
description: >-
  All settings, hardening, blocklists, running behind a reverse proxy and troubleshooting.
---

# Server reference

## Settings at a glance { #einstellungen-im-uberblick }

### `deploy/.env` (Compose) { #deployenv-compose }

`compose.yaml` reads this file and passes each service only what it needs from it;
`backup.sh` reads all of it. With Quadlet it doesn't exist: there the values are in the
`.container` files and in `kontext.env`, `livekit.env` …, the backup values in `backup.env`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `KONTEXT_DOMAIN` | – | address of Kontext in the browser; Caddy fetches the certificate, Kontext gets `https://<…>` as `BETTER_AUTH_URL`, Stalwart as its public address |
| `STALWART_HOSTNAME` | – | name of the mail server (MX, reverse DNS) |
| `MAIL_DOMAIN` | empty | the mail domain: Caddy serves `mta-sts.<…>` (MTA-STS) and `openpgpkey.<…>` (WKD) |
| `ACME_EMAIL` | – | address for Let's Encrypt (with the profile `https`) |
| `TAILSCALE_IP` | `127.0.0.1` | where Stalwart's admin (port 8080) listens; with Tailscale, the server's Tailscale address |
| `KONTEXT_SECRET` | – | required, at least 32 characters; becomes `BETTER_AUTH_SECRET` |
| `STALWART_ADMIN_KEY` | empty | API key for [Company admin](installation-company-admin.md#firmenverwaltung-einschalten) |
| `STALWART_BLOB_KEY` | empty | key with which Stalwart encrypts mail and files (`openssl rand -base64 32`); once set, never change it ([Encrypt storage](installation.md#speicher-verschlusseln)) |
| `KONTEXT_VERSION` | – | required: version of the `tristanteu/kontext` image |
| `STALWART_VERSION` | – | required: version of the `stalwartlabs/stalwart` image (without “v”), raised together with `KONTEXT_VERSION` |
| `COMPOSE_PROFILES` | – | `https` (Caddy on ports 80 and 443 with its certificates) or `proxy` ([behind a reverse proxy](#hinter-einem-reverse-proxy)), plus `calls` (LiveKit, LiveKit SIP, Redis) and `documents` (Schreibzeug) |
| `KONTEXT_TRUSTED_PROXIES` | empty | only with `proxy`: the reverse proxy in front, as Caddy sees it (address or network, several in quotes); only from there does Caddy take the client's address. Empty, as with `https`: nobody |
| `KONTEXT_HTTP_PORT` | `8081` | with `proxy`: Caddy's port on `127.0.0.1` |
| `LIVEKIT_SECRET` | empty | secret for LiveKit and LiveKit SIP; empty: no calls |
| `SCHREIBZEUG_URL` | empty | address of Documents; empty: no module |
| `SCHREIBZEUG_CLIENT_SECRET` | empty | secret with which Schreibzeug signs in to Kontext |
| `SCHREIBZEUG_VERSION` | `latest` | version of the `tristanteu/schreibzeug` image |
| `PLACES_URL` | Photon by komoot | place suggestions; empty: off ([Place suggestions](installation-modules.md#ortsvorschlage)) |
| `RESTIC_REPOSITORY`, `RESTIC_PASSWORD` | – | target and password of the [backups](installation-backups.md#5-backups) |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | – | keys for an S3 target |
| `BACKUP_WARN_GB` | `8` | from this backup size on, `backup.sh` writes a warning |

### The Kontext server { #der-kontext-server }

What the server itself reads (`server/env.ts`). `compose.yaml` sets only the lines under
`kontext: environment:`; with Quadlet they are in `kontext.container` and `kontext.env`. The
image sets `PORT=3000`, `STATIC_DIR=/app/dist`, `DATABASE_PATH=/data/kontext.db` and
`NODE_ENV=production`. The defaults in the table are those without the image (development).

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `18090` | port of the server (3000 in the image) |
| `STALWART_URL` | `http://127.0.0.1:18080` | Stalwart's HTTP, direct (in Compose `http://stalwart:8080`) |
| `BETTER_AUTH_URL` | `http://localhost:5173` | public address of Kontext |
| `BETTER_AUTH_SECRET` | – | required, at least 32 characters, not `change-me`: signs the sessions, encrypts the Stalwart tokens |
| `DATABASE_PATH` | `.dev/server/kontext.db` | the SQLite database (in the image `/data/kontext.db`) |
| `SIGN_IN_PER_MINUTE` | `10` | sign-ins per minute and IP address |
| `TRUSTED_PROXIES` | empty | comma-separated IP addresses or CIDRs of trusted proxies for `X-Forwarded-For`; empty defaults to one proxy hop in loopback/private networks (Caddy in Compose) |
| `STALWART_ADMIN_KEY` | empty | API key (`API_…`) or `name:passwort` for Company admin |
| `DOH_URL` | `https://cloudflare-dns.com/dns-query` | DNS over HTTPS (JSON API) for “Email security” and the search for S/MIME certificates |
| `SMIME_ROOTS` | empty | path to a PEM file with additional trusted S/MIME authorities, such as a public-sector PKI; easier in Company admin under “S/MIME authorities” |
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
| `STATIC_DIR` | empty | the built app; if set, the server serves it as well |
| `NODE_ENV` | – | `production` in the image; otherwise the server uses development values (a fixed secret, admin and LiveKit from `dev/config.ts`) |

Only for tests: `MAIL_SYNC_ALLOW_PLAIN`, `UNSUBSCRIBE_ANY_TARGET`, `CALENDAR_SUBSCRIBE_ANY_TARGET`, `PUSH_ANY_ENDPOINT`,
`SNOOZE_TICK_MS`, `SECOND_STEP_TICK_MS`, `REMINDER_TICK_MS`, `RULE_TASK_TICK_MS`, `OVERDUE_TICK_MS`, `M365_LOGIN_URL` and `GRAPH_URL`
(see [Development](development.md)).

**Variables that `compose.yaml` does not pass on** (`DOH_URL`, `SMIME_ROOTS`,
`LIVEKIT_PUBLIC_URL`, `PHONE_SIP_HOST`, `PHONE_SIP_PORT`, `SIGN_IN_PER_MINUTE`,
`TRUSTED_PROXIES`): entered in `.env`,
they don't arrive in the container. With Compose, they belong as a line under
`kontext: environment:` in `deploy/compose.yaml`, a local change; if a `git pull` hits
the same spot, run `git stash` before and `git stash pop` after. A PEM file for `SMIME_ROOTS` also
has to get into the container:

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

The file then sits next to it as `deploy/smime-roots.pem` and must be readable for the user `bun` in the
container (`chmod 644`). With Quadlet, the variables go into `kontext.env` and the
file via `Volume=/opt/kontext/deploy/smime-roots.pem:/etc/kontext/smime-roots.pem:ro` into
`kontext.container`; then `systemctl daemon-reload` and `systemctl restart kontext`.

## Hardening { #hartung }

Kontext, Schreibzeug and Stalwart run hardened (`deploy/compose.yaml`, in the Quadlets `ReadOnly`,
`DropCapability`, `NoNewPrivileges`):

- The container's file system is read-only except for the volume `/data` and `/tmp` (in memory), the process
  has no capabilities and cannot gain new privileges.
- Everything the servers write (database, files in the chat, photos, the migration from Outlook including
  `readpst`) lives in `/data`.
- The helpers are hardened the same way: LiveKit and LiveKit SIP (open to the internet for calls and
  telephony) run as an unprivileged user, Redis as its own user `redis`, Caddy keeps only the right to bind
  ports 80 and 443; each of them also has a memory limit.
- Kontext's image contains only the packages the server loads at runtime, no build tools; CI starts it
  hardened like this and checks that every import resolves.

If you need to change something in the container as root, allow the required capability for that one call
(example under [Updates](installation-updates.md#6-updates)).

Stalwart needs an exception: it runs as uid 2000 and opens the mail ports 25, 465, 587 and
993 through a capability on its binary (`NET_BIND_SERVICE`). This one stays allowed
(`cap_add`, in the Quadlet `AddCapability`); without it, Stalwart does not start at all. Stalwart writes only
to its volumes and to `/tmp`. CI starts Stalwart's image hardened like this and checks that the
mail ports are open and SMTP answers (`docker/check-stalwart.sh`).

Kontext's image runs on [Wolfi](https://github.com/wolfi-dev/os) instead of Debian: current
versions of the system packages and few known vulnerabilities. Wolfi has no package for `readpst`; so the
image builds it itself from the libpst sources
([pst-format/libpst](https://github.com/pst-format/libpst), pinned to a commit), and
CI compares its output with that of Debian's `pst-utils`. The user `bun` has UID 1000
as before, so existing volumes stay readable.

## Blocklists { #sperrlisten }

Stalwart's spam filter queries blocklists via DNS for every mail, above all Spamhaus: whether the IP
of the sender (ZEN) or its domain and the links in the mail (DBL) are known as spam.
Spamhaus does not accept queries through public resolvers (Google, Cloudflare, Quad9 …) or from
large shared hosting environments. Through a public resolver it answers
`127.255.255.254` (“blocked”), and the same through netcup's (checked in November 2026).
Stalwart scores that with 0 points (`RBL_SPAMHAUS_BLOCKED_OPENRESOLVER`) and silently keeps filtering without
Spamhaus.

That is why a resolver of its own runs next to Stalwart, **Unbound** (`unbound` in
`deploy/compose.yaml`, `deploy/quadlet/unbound.container`): it resolves by itself, without the hosting provider's
resolver, and queries Spamhaus from the server's own IP. Stalwart gets it as its DNS
(`dns:` or `DNS=10.89.250.53`); it has the fixed address `10.89.250.53` in Kontext's network and
cannot be reached from outside. Hardened like Stalwart; it needs `NET_BIND_SERVICE` for port 53
as well as `SETUID` and `SETGID` to then run as its own user. Its volume `unbound-data`
holds only the DNSSEC key of the root zone.

Check whether Stalwart gets answers:

```bash
podman exec stalwart getent ahostsv4 2.0.0.127.zen.spamhaus.org   # Compose: docker compose -f deploy/compose.yaml exec stalwart getent …
```

Correct are `127.0.0.2`, `127.0.0.4` and `127.0.0.10` (Spamhaus's test entries);
`127.255.255.254` means the query still goes through a blocked resolver.

`127.255.255.255` means too many queries, `127.255.255.252` a typo in the name of the list.

The resolver of your own is not enough on its own: Spamhaus requires that the querying IP can be
attributed. So the server's reverse DNS must point to your own mail server
(`mail.firma.de`), not to a generic name of the hosting provider. You need it for sending mail
anyway ([Setting up a VPS, step 5](vps.md#5-mail-sperre-aufheben)).

**Terms of use.** The free queries are meant for non-commercial use by small
and medium organizations with a correspondingly small volume; Spamhaus gives no number for this,
and there is no entitlement to it. Internet providers, commercial spam filter services
and networks with a lot of mail need a subscription
([Fair Use Policy](https://www.spamhaus.org/blocklists/dnsbl-fair-use-policy/),
[FAQ](https://www.spamhaus.org/faqs/dnsbl-usage/)). A company's own
mail server and running Kontext for customers are not explicitly mentioned in the terms; if in doubt, ask
Spamhaus. The free access with your own key (*Blocklists via DNS Query*,
formerly Data Query Service) is no solution for commercial use: it is only for small
non-commercial organizations and private individuals, up to 100,000 queries a day
([terms](https://www.spamhaus.com/terms-of-use-fair-use-policy-for-free-data-query-service/)).

## Behind an existing reverse proxy (Traefik, Coolify) { #hinter-einem-reverse-proxy }

If Traefik already holds ports 80 and 443 on the server, as with Coolify, Kontext's Caddy runs only as
the distributor over HTTP: no ports 80 and 443 of its own, no certificates. It keeps every way of
`deploy/Caddyfile` (`/dav`, autoconfig, Exchange, `/rtc`, MTA-STS, WKD, Schreibzeug, the live streams), so
Traefik needs one route for all of Kontext's names and gets their certificates. This is described for
Compose; the Quadlet files always bring Caddy with ports 80 and 443.

In `deploy/.env`:

```bash
COMPOSE_PROFILES=proxy,calls,documents   # "proxy" instead of "https"
KONTEXT_TRUSTED_PROXIES=10.89.250.0/24   # where Traefik comes from, as Caddy sees it
```

`KONTEXT_TRUSTED_PROXIES` is needed: only from there does Caddy take the client's address and scheme
(`X-Forwarded-For`, `X-Forwarded-Proto`). Without it, everyone shares Traefik's address: Kontext's limit
for failed sign-ins hits all users at once, and Stalwart bans nobody, because that address is among the
allowed IPs of [step 3](installation.md#3-stalwart-einrichten). Caddy takes the rightmost address
that is not a trusted proxy, so an address a client sends along itself does not count, and hands
Kontext, Stalwart and Schreibzeug exactly that one; they need no setting of their own. Several
addresses or networks go in quotes, separated by spaces (`backup.sh` reads `.env` as a shell script).

Traefik reaches Caddy in one of two ways:

- **Shared network** (Traefik in a container, as with Coolify): Traefik joins Kontext's network
  `kontext_default` (`10.89.250.0/24`, the value above). With Coolify, add it to the proxy's
  configuration (the server's *Proxy* tab) in both places, in the service's `networks:` list and under
  the top-level `networks:` with `external: true`, so it survives a restart of the proxy; otherwise
  `docker network connect kontext_default <traefik-container>`.
  Traefik then sends to `http://kontext-caddy-http-1:80`.
- **Port on 127.0.0.1** (a proxy running directly on the server): Caddy listens on
  `127.0.0.1:8081` (`KONTEXT_HTTP_PORT`). With Docker, these connections reach Caddy from the network's
  gateway `10.89.250.1`, which `10.89.250.0/24` includes.

Stalwart's admin keeps port 8080 on `127.0.0.1` (or `TAILSCALE_IP`); Kontext has no setting for the
port. If Traefik publishes 8080 too, Stalwart does not start: Coolify's proxy does by default
(`8080:8080` under `ports:` in its configuration, the *Proxy* tab), so remove that line there and
restart the proxy.
The mail ports and the ports for calls stay published.

An example for Traefik's file provider (with Coolify, as a dynamic configuration in the *Proxy* tab;
the names of the entry points and the certificate resolver as in your Traefik):

```yaml
http:
  routers:
    kontext:
      rule: Host(`kontext.firma.de`) || Host(`dokumente.firma.de`) || Host(`mta-sts.firma.de`) || Host(`openpgpkey.firma.de`)
      entryPoints: [https]
      service: kontext
      tls:
        certResolver: letsencrypt
    # Only for the mail server's certificate via HTTP-01 (step 3)
    mail-acme:
      rule: Host(`mail.firma.de`) && PathPrefix(`/.well-known/acme-challenge/`)
      entryPoints: [http]
      service: stalwart-acme
  services:
    kontext:
      loadBalancer:
        servers:
          - url: http://kontext-caddy-http-1:80   # port on 127.0.0.1: http://127.0.0.1:8081
    stalwart-acme:
      loadBalancer:
        servers:
          - url: http://kontext-stalwart-1:8080   # port on 127.0.0.1: http://127.0.0.1:8080
```

The route `mail-acme` only gets the request if Traefik lets it. A certificate resolver with
`httpChallenge` (Coolify uses one on the entry point `http`) answers every
`/.well-known/acme-challenge/` on that entry point itself, ahead of all other routes, and returns 404
for tokens it does not know, so Stalwart's challenge never arrives. Allow other routes there in
Traefik's static configuration (from Traefik 2.11.9 and 3.1.3):

```yaml
entryPoints:
  http:
    allowACMEByPass: true   # CLI: --entrypoints.http.allowACMEByPass=true
```

Traefik's own challenge route then only has the normal priority, the length of its rule (42
characters). `mail-acme` is longer and only takes `mail.firma.de`. But every other route on that entry
point with a longer rule now takes the challenges for its names too, and Traefik no longer renews their
certificates over HTTP-01. Coolify writes such a route on `http` for each application
(``Host(`…`) && PathPrefix(`/`)``, longer from 16 characters in the name). With Coolify, or if you
cannot change the static configuration, or Traefik redirects all of port 80 to HTTPS at the entry
point (`http.redirections`; from Traefik 3.6.10 that redirect leaves the challenges out), use DNS-01
for the mail server.

The route lists every name Caddy serves: `KONTEXT_DOMAIN`, `mta-sts.` and `openpgpkey.` of
`MAIL_DOMAIN`, and the name of `SCHREIBZEUG_URL` (only with Documents). Give it no `compress` or
`buffering` middleware: `/api/live` and `/jmap/eventsource` must arrive unbuffered and uncompressed, and
ActiveSync keeps a request open for minutes, so leave the entry point's `writeTimeout` at 0 (Traefik's
default). [Backups and restoring](installation-backups.md) work as described there; the volumes keep their names.

## Troubleshooting { #fehlersuche }

The logs: `docker compose -f deploy/compose.yaml logs <dienst>` (Compose) or
`podman logs <dienst>` (Quadlet), for the backup `journalctl -u kontext-backup`.

- **Obvious spam lands in the inbox:** look at the spam score in the mail's details
  and check whether Stalwart reaches the blocklists
  ([Blocklists](#sperrlisten)): `podman exec stalwart getent ahostsv4 2.0.0.127.zen.spamhaus.org`
  must show `127.0.0.2`. If it shows `127.255.255.254`, Stalwart is not querying via Unbound
  (`DNS=` in `stalwart.container` or `dns:` in `compose.yaml` is missing, or `unbound` is not running).
  Otherwise use “Mark as spam”: the filter learns from it.

- **Nobody can sign in anymore, even with the right password:** Stalwart has blocked Kontext's address.
  Kontext signs everyone in from one address; without the entry **`10.89.250.0/24`** among
  the allowed IPs ([Set up Stalwart](installation.md#3-stalwart-einrichten), step 6), Stalwart blocks
  it after 100 failed attempts a day. Add the entry and delete the block: Stalwart keeps
  it as `BlockedIp` (via the API `x:BlockedIp/get`, then `x:BlockedIp/set` with `destroy`;
  helper in [Set up a VPS, step 10](vps.md#10-stalwart-ohne-oberflache-einrichten)). With
  a block duration (step 7) it expires on its own. If Kontext's log says `Stalwart lehnt
  die Anmeldung für Kontext ab` (Stalwart rejects the sign-in for Kontext), the OAuth client `kontext` or its scope `full` is missing
  (step 12, [Stalwart 1.0.3](installation-updates.md#stalwart-103)); if `invalid_scope` appears with it, it's the scope.
- **For one person, the app only shows “Something went wrong”:** Stalwart has blocked this
  person's address (`Banned due to authentication errors … remoteIp = <ihre Adresse>` in Stalwart's
  log), for example because Kontext up to 0.1.16 kept sending old tokens after the move to Stalwart 1.0.
  Delete the block with `x:BlockedIp/set` and `destroy`, and then trigger the action
  `ReloadBlockedIps` (`x:Action/set` with `{"@type":"ReloadBlockedIps"}`). Without it, Stalwart 1.0
  keeps the block in memory and keeps answering with 403, even though it is no longer
  in the list.
- **No certificate, the browser warns:** Caddy fetches the certificates at startup
  (`logs caddy`). The A records must point to the server beforehand and, with Cloudflare, must
  not go through the proxy (see [Server and DNS](installation.md#1-server-und-dns)); ports 80 and 443 must
  be open. If the server asked before the records existed, its resolver remembers that for a while
  ([Set up a VPS, step 7](vps.md#7-dns-bei-cloudflare)).
- **Mail doesn't arrive or lands in spam:** port 25 unblocked by the provider, reverse DNS
  set ([Set up a VPS, step 5](vps.md#5-mail-sperre-aufheben)), SPF, DKIM and DMARC
  set; Company admin checks what is missing under “Email security”. Blocklists:
  [Set up a VPS, step 12](vps.md#12-mail-umstellen).
- **“Schreibzeug antwortet nicht” (Schreibzeug is not answering) in Kontext's log:** harmless at first start if
  Schreibzeug didn't find Kontext yet ([Set up a VPS, step 9](vps.md#9-kontext-mit-quadlet-starten)).
  If it persists, check whether `SCHREIBZEUG_URL` is in DNS (`getent hosts dokumente.firma.de` on the
  server) and the service is running (`logs schreibzeug`).
- **New mail only appears after reloading:** push needs a connection that a proxy
  doesn't buffer. It doesn't work through the Cloudflare proxy (see [Server and DNS](installation.md#1-server-und-dns));
  a proxy of your own in front of Caddy must pass `/api/live` and `/jmap/eventsource` through unbuffered and
  uncompressed, as `deploy/Caddyfile` itself does ([Behind an existing reverse proxy](#hinter-einem-reverse-proxy)).
- **Behind a reverse proxy, one person's failed sign-ins lock out everyone, or Stalwart bans nobody:**
  `KONTEXT_TRUSTED_PROXIES` is missing or doesn't contain the address Traefik comes from
  ([Behind an existing reverse proxy](#hinter-einem-reverse-proxy)).
- **Calls without sound or video:** TCP 7881 and UDP 7882 open, behind NAT set `node_ip`
  ([Calls](installation-modules.md#anrufe)).
- **The phone box doesn't register with the phone system:** see [Telephony](installation-modules.md#telefonie), “If the
  box does not register with the phone system”; a box before v0.1.4 can't do it.
- **“Control isn’t set up on the server” under Backup:** the systemd units are
  not installed or not running ([Backups](installation-backups.md#5-backups)).
- **Additional mailboxes are missing in the settings, invitations have no buttons:**
  `STALWART_ADMIN_KEY` is missing ([Turn on Company admin](installation-company-admin.md#firmenverwaltung-einschalten)).
  If only Company admin is missing, your own account in Stalwart doesn't have the role
  `Firmenverwaltung (Kontext)` yet ([The boss's account](installation.md#chef-konto)).
