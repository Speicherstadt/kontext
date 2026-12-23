---
description: >-
  Install Kontext on your own server: DNS, Docker Compose or Podman Quadlet, setting up Stalwart,
  Company admin, calls, phone box, documents, backups with Restic and restoring, updates, all
  settings and troubleshooting.
---

# Installation

One server per customer. It needs Docker (or Podman), a static IPv4 address and a domain.
For ten users, a small VPS is enough (2 vCPU, 4 GB RAM, 80 GB SSD).
Secure a new VPS first: [Setting up a VPS – first steps](vps.md).
No server of your own or no IT of your own? Kontext is available hosted or through an IT service provider
from the partner program, see [Hosted or with a partner](hosted.md).

## 1. Server and DNS { #1-server-und-dns }

Check first: the provider must not block port 25, and you must be able to set the reverse DNS record (PTR)
of the IP.

| Record  | Name                             | Value                                                               |
| ------- | -------------------------------- | ------------------------------------------------------------------- |
| A       | `mail.firma.de`                  | IP of the server                                                    |
| A       | `kontext.firma.de`             | IP of the server                                                    |
| A       | `dokumente.firma.de`             | IP of the server (only with [Documents](#dokumente))                |
| A       | `mta-sts.firma.de`               | IP of the server (MTA-STS, see below)                               |
| A       | `openpgpkey.firma.de`            | IP of the server (OpenPGP keys via WKD)                             |
| MX      | `firma.de`                       | `10 mail.firma.de`                                                  |
| TXT     | `firma.de`                       | `v=spf1 mx -all`                                                    |
| TXT     | `<selector>._domainkey.firma.de` | DKIM key from Stalwart                                              |
| TXT     | `_dmarc.firma.de`                | `v=DMARC1; p=none; rua=mailto:dmarc@firma.de` (later `quarantine`)  |
| PTR     | IP of the server                 | `mail.firma.de` (set at the provider)                               |

In addition, for encryption in transit ([concept](encryption.md)): **MTA-STS** and **TLS-RPT**
require other mail servers to deliver to `firma.de` only encrypted, and report
problems. Stalwart shows the matching records under *Domains → firma.de → DNS Records*
(`_mta-sts.firma.de`, `mta-sts.firma.de`, `_smtp._tls.firma.de`) and writes the policy;
Caddy serves it at `https://mta-sts.firma.de` (this needs `MAIL_DOMAIN=firma.de` in
`deploy/.env`). With DNSSEC at the provider, **DANE** comes on top (a
TLSA record, also from Stalwart). Company admin checks which of these are set.

!!! warning "Cloudflare"
    If the DNS is at Cloudflare, all records for mail and Kontext must be **“DNS only”**
    (gray cloud). No mail and no JMAP push gets through the Cloudflare proxy.

## 2. Starting { #2-starten }

```bash
# The configuration (compose.yaml, .env.example, Caddyfile, backups); the programs come from Docker Hub
git clone https://github.com/Speicherstadt/kontext /opt/kontext && cd /opt/kontext
cp deploy/.env.example deploy/.env
chmod 600 deploy/.env            # only root may read the secrets
nano deploy/.env                 # domain, mail server name, secret, backup target
docker compose -f deploy/compose.yaml up -d   # pulls the images from Docker Hub and starts them
```

For `KONTEXT_SECRET`, use a long random string (`openssl rand -base64 48`); it
signs the sessions and encrypts the Stalwart tokens. Replace all `change-me` placeholders:
Kontext does not start with them, `backup.sh` does not back up. Leave `STALWART_ADMIN_KEY`
empty for now; it is added in step 3 ([Turning on Company admin](#firmenverwaltung-einschalten)).
`STALWART_BLOB_KEY` (`openssl rand -base64 32`) encrypts the storage; keep it in your password manager
([Encrypting and compressing storage](#speicher-verschlusseln)).
All settings are listed under [Settings at a glance](#einstellungen-im-uberblick). For calls in the chat, also
set `LIVEKIT_SECRET` and open **TCP 7881 and UDP 7882** in the firewall (see
[Calls](#anrufe)). With `https` in `COMPOSE_PROFILES` (as in `.env.example`), Caddy takes ports 80 and 443
and gets the certificate for `KONTEXT_DOMAIN` by itself; if another reverse proxy already has them, see
[Behind an existing reverse proxy](#hinter-einem-reverse-proxy). With Podman, the Quadlet files are in
`deploy/quadlet/` (copy them to `/etc/containers/systemd/`, `systemctl daemon-reload`); domain
and addresses are written in each file itself, and each service gets only its own
settings (`kontext.env`, `livekit.env` … with `chmod 600`), none of them `deploy/.env`.

### Hardening { #hartung }

Kontext, Schreibzeug and Stalwart run hardened (`deploy/compose.yaml`, in the Quadlets `ReadOnly`,
`DropCapability`, `NoNewPrivileges`): the container's file system is read-only except for
the volume `/data` and `/tmp` (in memory), the process has no capabilities and cannot
gain new privileges. The helpers are hardened the same way: LiveKit and LiveKit SIP (open to the
internet for calls and telephony) run as an unprivileged user, Redis as its own user `redis`, Caddy
keeps only the right to bind ports 80 and 443; each of them also has a memory limit. Everything the
servers write (database, files in the chat, photos, the migration from Outlook including `readpst`)
lives in `/data`. Kontext's image contains only the
packages the server loads at runtime, no build tools; CI starts it hardened like this and
checks that every import resolves. If you need to change something in the container as root, allow the required
capability for that one call (example under [Updates](#6-updates)).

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

### Blocklists { #sperrlisten }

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

### Behind an existing reverse proxy (Traefik, Coolify) { #hinter-einem-reverse-proxy }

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
allowed IPs of step 3. Caddy takes the rightmost address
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
default). Backups and restoring work as described below; the volumes keep their names.

## 3. Setting up Stalwart { #3-stalwart-einrichten }

Stalwart's own admin interface listens only on the server itself (`127.0.0.1:8080`), never on the
internet. From your own computer, use an SSH tunnel, then `http://localhost:8080` in the browser:

```bash
ssh -L 8080:127.0.0.1:8080 root@<server>
```

If you use Tailscale, enter the server's Tailscale address instead (`TAILSCALE_IP` in
`deploy/.env`, with Quadlet in `stalwart.container`) and reach it at
`http://<tailscale-ip>:8080`. On first start, a temporary admin password is in the log
(`docker compose -f deploy/compose.yaml logs stalwart`, with Podman `podman logs stalwart`); after
every restart before setup, there is a new one.

1. Create the **domain** `firma.de`, generate a DKIM key and put it into DNS as a TXT record.
2. **TLS** for `mail.firma.de` via ACME, so it has a valid certificate on 465 and 993. Easiest is DNS-01
   with an API token of the DNS provider (Cloudflare, Hetzner, INWX, IONOS, netcup and others, or RFC 2136),
   because port 443 belongs to Caddy. [Behind a reverse proxy](#hinter-einem-reverse-proxy), HTTP-01 works
   too: the proxy hands `http://mail.firma.de/.well-known/acme-challenge/` to Stalwart's port 8080 (the
   route `mail-acme` in the example there, with Traefik's `allowACMEByPass`), and the ACME provider in
   Stalwart gets the challenge type *HTTP-01* (`challengeType`; Stalwart answers it on that port,
   `crates/http/src/request.rs`).
   Careful: with DNS management, Stalwart itself publishes the
   records that are checked under *Publish DNS records* – after the initial setup with a
   token, that includes **MX, SPF and DMARC `p=reject`**. If the domain's mail still runs elsewhere, it is
   switched over immediately. Until the migration, check only *DKIM*
   ([without the interface](vps.md#10-stalwart-ohne-oberflache-einrichten)).
3. Create **port 587** (submission with STARTTLS) under *Network → Listeners*: Stalwart's
   default has only 465, many mail programs use 587.
4. **Run the [setup command](#einrichtungsbefehl)** – required, not optional: it registers
   Kontext as an OAuth client (step 12), allows directory queries (step 13), makes
   availability visible only through calendar sharing, and creates the
   role, account and API key for [Company admin](#firmenverwaltung-einschalten);
   enter the key as `STALWART_ADMIN_KEY`, then create the boss's account. The boss then creates further
   employees and shared mailboxes in Kontext themselves.
5. Under *Settings → Network → HTTP → General*, section *Proxy*, choose
   *X-Forwarded-For header* as the **Client IP source** (`clientIpSource: xForwardedFor`) and leave *Trusted proxy hops*
   at 1 (`forwardedHops`), so Stalwart sees the real IP addresses for CalDAV/CardDAV and Autoconfig (through Caddy).
   Stalwart takes the last entry, which Caddy sets.
6. Under *Security → Allowed IPs*, enter the container network **`10.89.250.0/24`**
   (`AllowedIp`). Kontext signs everyone in from its one address; without the entry,
   Stalwart blocks this address after 100 failed attempts a day (`authBanRate`) – and with it
   Kontext for everyone. Kontext itself slows down password guessing: 10 failed attempts per
   username in 15 minutes, plus 10 sign-ins per IP address per minute.
7. Under *Security*, set a **ban duration** (`authBanPeriod`, `scanBanPeriod`, e.g. one
   day). Without a duration, a ban lasts forever.
8. Under *Search*, set the **default language** to German (`de-DE`). Stalwart then builds
   German word stems, even for short mails whose language it cannot detect reliably.
9. Under *JMAP*, set **concurrent requests** (`maxConcurrentRequests`) to 16.
   Otherwise Stalwart allows 4 per person – for all tabs and devices together; Kontext sends more at once
   on startup (folders of each mailbox, list, conversations), and Stalwart rejects anything above
   that. Kontext retries a request rejected this way a few more times after a short pause
   (`src/jmap/client.ts`); only then does it show an error.
10. In the calendar settings (`x:CalendarScheduling`), **turn off HTTP RSVP**
    (`httpRsvpEnable: false`), but leave scheduling itself (`enable`) on. Kontext sends
    invitations with its own buttons; Stalwart's buttons would point to an address where
    Caddy answers (see [Invitations](architecture.md#einladungen)). The buttons in Kontext's
    invitations need Company admin (the key below).
11. In the SMTP authentication settings (`x:MtaStageAuth`, `saslMechanisms`), delete the second rule,
    which offers `oauthbearer` and `xoauth2` on 587 **without TLS**, so that only
    `local_port != 25 && is_tls` → `[plain, login, oauthbearer, xoauth2]` remains. Otherwise a
    token would travel in plain text if someone strips STARTTLS from the connection. Kontext
    itself sends via JMAP, not via SMTP.
12. **Kontext as an OAuth client** – required, otherwise nobody can sign in; the
    [setup command](#einrichtungsbefehl) takes care of it. By hand: under *Management → Directory → OAuth
    Clients*, create a client with the *Client ID* `kontext`, the *Redirect URI*
    `https://kontext.invalid/oauth` (never called) and the scope **Full** (`full`),
    without a secret. Stalwart 1.0 accepts only clients it knows, and gives a token only the scopes the
    client allows; `full` gives Kontext's token all rights of the account that the settings and
    Company admin need (see [Sign-in](architecture.md#anmeldung)). Only a superuser may set the scope
    `full`. If the entry is missing, Kontext writes `Stalwart
    lehnt die Anmeldung für Kontext ab (Unknown client id)` to the log on sign-in; if the scope is missing, `… ab
    (invalid_scope)`.
13. **Allow directory queries** – also done by the setup command; by hand under
    *Settings → Sharing* (`x:Sharing`, `allowDirectoryQueries: true`), then reload the settings
    (*Reload*). Required: without it, Kontext finds no colleagues (sharing, new chat, free times when inviting); Stalwart 1.0
    otherwise rejects `Principal/query` (`The administrator has disabled directory queries`).

### Setup command { #einrichtungsbefehl }

A command in the Kontext container sets up what Kontext needs in Stalwart. It asks for
Stalwart's admin credentials (name, e.g. `admin@firma.de`, and password, which is not
shown); the credentials stay only in memory, nothing of them is written or printed:

```bash
docker compose -f deploy/compose.yaml exec kontext bun server/setup-stalwart.ts
podman exec -it kontext bun server/setup-stalwart.ts      # with Quadlet
```

It makes sure that

- the **OAuth client** `kontext` with the redirect URI `https://kontext.invalid/oauth` and the
  scope `full` exists (step 12); for an older client without `full`, it adds the scope;
- **directory queries** are allowed, and then reloads the settings (step 13);
- **availability** is visible only through calendar sharing: it turns off Stalwart's
  `shareFreeBusy` (from Stalwart 1.2), which otherwise shows everyone's availability to everyone, even when
  someone has chosen “No access” in Kontext;
- Stalwart's **booking pages and polls** are off: Stalwart 1.3 turns on `bookingEnable` and
  `pollEnable` in `x:CalendarScheduling` by default, but Kontext does not support them yet and Caddy
  does not route their public pages (`/book`, `/poll`), so people could create bookings and polls
  that nobody can reach. Only the two switches change, no data; turning them on again in Stalwart
  brings everything back;
- the **role** `Kontext-Server` with exactly the rights from [Turning on Company
  admin](#firmenverwaltung-einschalten) exists (it inherits *User*), plus the **account**
  `kontext-server@firma.de` with this role and a random password, and an
  **API key** for this account;
- the **storage is encrypted and compressed** ([Encrypting and compressing
  storage](#speicher-verschlusseln)).

It prints the new key once, as the line `STALWART_ADMIN_KEY=API_…`: enter it in `deploy/.env`
(with Quadlet in `deploy/kontext.env`) and restart Kontext
(`docker compose -f deploy/compose.yaml up -d`, with Quadlet `systemctl restart kontext`).

The command changes only what is missing: if client, role, account or key already exist, it says so
and at most adds missing rights or the scope; it does not create a second key.
That is why it belongs to every update ([Updates](#6-updates)). If the key is lost, delete it
in Stalwart on the account `kontext-server@` and run the command again. If
Stalwart has several domains, `--domain firma.de` picks the one for the account the first time; after that
it sticks to the account's domain. Without a terminal (for example in
a script), it takes the credentials from the environment variable `STALWART_ADMIN` (`name:passwort`).
What exactly it does is in `server/stalwart-setup.ts`. If Stalwart is older than this Kontext version
needs, Stalwart refuses rights it does not know yet and the command says so: first raise
`STALWART_VERSION` to the version from `deploy/.env.example` ([Updates](#6-updates)), then run it again.

Stalwart lets the admin pass on only rights it has itself. If Stalwart was updated from a
version before 1.0.2, its admin role lacks the rights for encryption
(`sysEncryption…`, `sysExternalPublicKey…`). The command then sets up everything else and leaves out
only the rights for [encryption by Stalwart](encryption.md#verschlusseln-durch-stalwart);
a notice says so. To use it, give the admin role these rights as Stalwart's
[changelog for 1.0.2](https://github.com/stalwartlabs/stalwart/blob/main/CHANGELOG.md) describes,
and run the command again.

Then sign in at `https://kontext.firma.de`. On a phone, choose “Add to Home Screen”
in the browser: Kontext then starts like an app and stays signed in.

### Calls { #anrufe }

Calls and meetings in the chat run over LiveKit, which `compose.yaml` starts with the profile `calls`
(`calls` in `COMPOSE_PROFILES` in `.env`; `.env.example` has `https,calls,documents`). This needs:

- `LIVEKIT_SECRET` in `.env`: at least 32 characters (`openssl rand -base64 48`). Kontext and
  LiveKit use the same one.
- **TCP 7881** and **UDP 7882** open in the server's firewall (and at the provider). Audio and video
  go through them; joining the call goes through Caddy (`https://kontext.firma.de/rtc`).
- LiveKit finds the server's public IP by itself (STUN). If the server is behind NAT, enter
  `node_ip: <öffentliche IP>` under `rtc` in `deploy/livekit.yaml` and set
  `use_external_ip: false`.

With Podman: also copy `deploy/quadlet/livekit.container`, put `LIVEKIT_KEYS="kontext: <secret>"` in
`/opt/kontext/deploy/livekit.env` and the same secret as `LIVEKIT_API_SECRET` in
`kontext.env`. Without a secret, calls stay off; everything else works as before.

For ten people, the small VPS is enough; a video call with three people needs about
3–5 Mbit/s per participant in each direction at the server.

### Telephony { #telefonie }

For the company number to ring in Kontext too and to make calls from Kontext, you need
LiveKit SIP and Redis on the server (already included in the profile `calls`) and a phone box in the office.

**On the server:** additionally open **TCP 5060** (SIP from the boxes) and
**UDP 20000–20100** (voice) in the firewall. Kontext registers the boxes with LiveKit SIP itself;
Settings → Telephony shows whether that worked. The telephony settings are part of
Company admin and therefore also need `STALWART_ADMIN_KEY`.

With Podman, `redis.container` and `livekit-sip.container` go to `/etc/containers/systemd/` in addition to
`livekit.container` (see [Calls](#anrufe)), plus `/opt/kontext/deploy/livekit-sip.env`
with `SIP_CONFIG_BODY` on one line and the LiveKit secret as `api_secret`. The commands
for this are in [Setting up a VPS, step 9](vps.md#9-kontext-mit-quadlet-starten); then
`systemctl daemon-reload` and `systemctl start redis livekit livekit-sip`.

**In your phone system:** The box registers there as a SIP device (an IP phone), and the numbers
stay in the phone system. That can be a phone system in the office network, such as a FRITZ!Box, or a
cloud phone system on the internet. Create a SIP device of its own for Kontext,
note its username and password, and set which numbers it responds to and which one it calls with. For
direct extensions, create another SIP device per number that responds only to that number and calls
with it, and enter it in Kontext under “Other numbers”.

- **FRITZ!Box:** Telephony → Telephony Devices → Configure New Device → “Telephone (with and without
  answering machine)” → “LAN/WLAN (IP telephone)”, name “Kontext”.
- **Cloud phone system:** a new SIP device that rings together with the existing phones, see
  [Telephony → Existing cloud phone system](telephony.md#bestehende-cloud-telefonanlage).

**In Kontext:** Settings → Telephony, under “Phone system sign-in”: the **SIP registrar**, the
username and password of the SIP device; choose who should ring, then “Pair box”. The page shows by
itself as soon as the box is connected and registered with the phone system.

- **Phone system in the office network:** its IP as the registrar, with a FRITZ!Box usually
  `192.168.178.1`. A name like `fritz.box` works too: the box resolves it to IPv4 itself, because it
  also points to the FRITZ!Box's IPv6 address, and Asterisk speaks only IPv4.
- **Cloud phone system:** the provider's registrar and turn on “Cloud phone system”, see
  [Telephony → Existing cloud phone system](telephony.md#bestehende-cloud-telefonanlage).

**The box:** a device in the office network that is always on – a used thin client (Futro S740,
Wyse 5070), Raspberry Pi with SSD, the company server or a NAS with Docker. Wired is best.
Only one file goes onto the device, `deploy/box.compose.yaml` – downloaded (the version in the
path matching the Kontext server) or with the whole repository (`git clone`, then
`-f deploy/box.compose.yaml`):

```bash
mkdir -p /opt/kontext-box && cd /opt/kontext-box
curl -fsSLO https://raw.githubusercontent.com/Speicherstadt/kontext/v0.1.6/deploy/box.compose.yaml
echo KONTEXT_VERSION=0.1.6 > .env      # the same version as the server; without this line: latest
KONTEXT_URL=https://kontext.firma.de PAIRING_CODE=K7QM-4XPA \
  docker compose -f box.compose.yaml up -d
```

The code is in Kontext under Settings → Telephony → “Pair box” and is only needed on the
first start. `box.compose.yaml` uses the image `tristanteu/kontext-box` in the version
from `KONTEXT_VERSION` (Compose reads the `.env` in the file's folder), otherwise `latest`. For an
update, raise the version there, then `docker compose -f box.compose.yaml pull` and
`docker compose -f box.compose.yaml up -d`; the box does not update itself.

The box needs a **fixed address in the LAN** (in a FRITZ!Box under Home Network → Network →
device → “Always assign this network device the same IPv4 address”). It needs no open ports
to the outside, only outgoing to Kontext (HTTPS, 443) and the Kontext server on TCP 5060 and
UDP 20000–20100; with a cloud phone system also outgoing SIP and voice over UDP to the provider
(it registers every minute, so the router keeps the way back open). If a firewall runs on the device,
allow 5070 TCP+UDP, 10000–10200 UDP and 8089 TCP from the LAN. SIP on 5070 listens only after pairing; before that there is only the status page.

**Desk phones (Snom):** in Kontext, create them under Telephony → Desk phones with their MAC address,
then in the phone (web interface → Advanced → Update) enter
`http://<box>:8089/snom/{mac}.xml` as the setting URL and restart; it fetches its account and settings
from the box. For this, the box needs a fixed address in the LAN. It hands out the password only on the
first fetch; after a reset of the phone, delete the desk phone in Kontext and
create it again. If the phone was previously registered with your phone system (say the FRITZ!Box), delete that
device there: the box is now its phone system; only the SIP device “Kontext” stays in your phone system.

With Podman: copy `deploy/quadlet/kontext-box.container` to `/etc/containers/systemd/`
(it can also be downloaded on its own as above), `systemctl daemon-reload`, `systemctl start kontext-box`;
after a reboot, the box starts by itself. The file names `Image=…/kontext-box:latest`; better to
enter the server's version there (`kontext-box:0.1.6`). For an update, raise the version,
`systemctl daemon-reload`, `podman pull docker.io/tristanteu/kontext-box:<version>` and
`systemctl restart kontext-box` – with `latest`, a restart does not fetch a new image. Without a code at start, the box shows a form for Kontext's
address and the code at `http://<box>:8089`; with a code, `KONTEXT_URL` and `PAIRING_CODE` are in `/etc/kontext-box.env`.
It runs in the host network (SIP with the phone system on 5070, voice on 10000–10200).

Building the box yourself (for example for a version that is not on Docker Hub yet), from v0.1.4 –
the box up to v0.1.3 does not load the configuration from Kontext and never registers with the phone system:

```bash
git clone --depth 1 --branch v0.1.4 https://github.com/Speicherstadt/kontext.git /opt/kontext-box-src
cd /opt/kontext-box-src
podman build -f box/Dockerfile -t kontext-box:0.1.4 .
```

In the Quadlet, then use `Image=localhost/kontext-box:0.1.4` (Podman puts `localhost/` in front of locally built
images); with Docker it is `kontext-box:0.1.4`, and `docker build` instead of `podman build`.

Check: `curl http://127.0.0.1:8089/` shows “Kontext-Telefonbox”, and
`podman exec kontext-box asterisk -rx "module show like res_pjsip.so"` shows `res_pjsip.so`.
The message “There are no local system nameservers configured, resorting to system resolution”
at startup is harmless: Asterisk on Alpine does not read the nameservers itself and then uses
the system's.

**If the box does not register with the phone system** (with Docker, `docker` instead of `podman`):

- `podman exec kontext-box asterisk -rx "pjsip show registrations"` shows the registration.
  “No objects found”: Asterisk has not loaded the configuration – the status page then shows
  the reason next to “Konfiguration”. `Registered`: all good.
- “Rejected” with “No response received” in the log (`podman logs kontext-box`): the phone system
  never answered. In the office network, enter its IP as the SIP registrar; `ping 192.168.178.1`
  checks whether a FRITZ!Box is reachable. With a cloud phone system, check that “Cloud phone system”
  is on and that the provider allows SIP over UDP.
- “Rejected” with `403 Forbidden`: username or password do not match the SIP device in the
  phone system (the box then tries again only after 5 minutes).
- `ss -lunp | grep 5070` shows whether the box listens on 5070; a firewall on the device must
  let 5070 and 10000–10200 through from the LAN.

### Documents { #dokumente }

The “Documents” module is [Schreibzeug](https://github.com/Speicherstadt/schreibzeug), a separate
service with its own data and versions. `compose.yaml` starts it with the profile `documents`
(`documents` in `COMPOSE_PROFILES` in `.env`, as in `.env.example`). This needs:

- an address of its own under the same domain, such as `dokumente.firma.de` (A record like Kontext),
  as `SCHREIBZEUG_URL=https://dokumente.firma.de` in `.env`. Caddy gets the certificate for it
  by itself. The same domain keeps the frame and sign-in free of detours (no third-party cookies).
- `SCHREIBZEUG_CLIENT_SECRET` in `.env`: at least 32 characters (`openssl rand -base64 48`). With it,
  Schreibzeug signs in to Kontext; Kontext registers Schreibzeug as a trusted
  client on startup, without a consent page.

Anyone signed in to Kontext is then also signed in to Documents; attachments can be saved there and
documents attached to mails. Every shared mailbox gets a folder of its own there for its
people; for this, Kontext reads the members with `STALWART_ADMIN_KEY`, as for Company admin. Without `SCHREIBZEUG_URL`, the module is missing; everything else works as before.
Schreibzeug also runs on its own at its address, with “Sign in with Kontext”.

With Podman: also copy `deploy/quadlet/schreibzeug.container`, enter `SCHREIBZEUG_URL`,
`SCHREIBZEUG_EMBED_ORIGIN=https://kontext.firma.de`, `OIDC_ISSUER=https://kontext.firma.de/api/auth`
and `OIDC_CLIENT_SECRET` (the same secret) in `/opt/kontext/deploy/schreibzeug.env`,
and `SCHREIBZEUG_URL` and `SCHREIBZEUG_CLIENT_SECRET` also in `kontext.env`.

**Without Documents:** with Compose, remove `documents` from `COMPOSE_PROFILES` and delete the two lines
`SCHREIBZEUG_URL` and `SCHREIBZEUG_CLIENT_SECRET` from `.env`; empty would also work, because
`compose.yaml` then gives Caddy a placeholder (`https://schreibzeug.internal`) that answers
nobody. With Quadlet, do not copy `schreibzeug.container`, leave out the two lines in `kontext.env`
and delete the line `Environment=SCHREIBZEUG_URL=…` in `caddy.container`: Caddy reads
the address there, not from `kontext.env`, and would otherwise keep getting a certificate for it.

The server stays lean: editing and text recognition run in the browser.

### Location suggestions { #ortsvorschlage }

In the “Location” field of an event, Kontext suggests addresses. For this, the Kontext server queries
[Photon](https://github.com/komoot/photon) (komoot, data from OpenStreetMap) at
`https://photon.komoot.io/api/` – this is on without any setting. What someone types as a location thus goes
from the server to komoot (not the browser's address). With `PLACES_URL=` (empty) in `.env` or
`kontext.env`, the suggestions are off; the field still accepts any text. You enter a Photon of your own
(for example with only the data for Germany) as `PLACES_URL=https://photon.firma.de/api/`.
komoot's public service is meant for moderate use; Kontext queries only after
a pause in typing and from three letters on.

### Turning on Company admin { #firmenverwaltung-einschalten }

Under *Settings → Company*, the boss (or the office manager) creates employees and shared
mailboxes, resets passwords and sign-in with a code, and locks accounts. For this,
the Kontext server needs an API key from Stalwart that may only manage accounts
(`STALWART_ADMIN_KEY`).

!!! warning "Without the key, a lot is missing"
    Kontext starts without `STALWART_ADMIN_KEY` too, but then these are missing:

    - **Company admin** entirely – employees, shared mailboxes, company signature,
      backup, telephony settings and the [migration](#umzug);
    - **Other mailboxes** (Gmail, GMX …): the entry is missing in the settings, because the
      server puts the fetched mails into the mailbox with the key;
    - the **reply buttons** in invitations: Kontext sends them without Yes / No / Maybe,
      because the reply is entered with the key
      ([Invitations](architecture.md#einladungen));
    - in [Documents](#dokumente), the **folders per shared mailbox**: Kontext reads the
      members with the key.

    That is why it is part of the setup (step 4 under [Setting up Stalwart](#3-stalwart-einrichten)).

The [setup command](#einrichtungsbefehl) creates the role, account and key (steps 1–3);
by hand in Stalwart's admin interface, it goes like this:

1. Create a **role** `Kontext-Server`: it inherits the role *User*
   and additionally gets the rights `sysAccountGet`, `sysAccountQuery`, `sysAccountCreate`,
   `sysAccountUpdate`, `sysRoleGet`, `sysRoleCreate`, `sysDomainGet`, `sysAuthenticationGet`,
   `sysIndexQueueStatusGet`, `sysMetricGet`, `sysMetricQuery`, `sysTraceGet`, `sysTraceQuery`,
   `sysMetricsStoreGet`, `sysTracingStoreGet`, `sysEncryptionGet`, `sysEncryptionUpdate`,
   `sysExternalPublicKeyGet`, `sysExternalPublicKeyCreate`, `sysExternalPublicKeyDestroy`,
   `sysActionCreate`, `actionReloadSettings`, `sysEnterpriseGet`, `sysBrandingGet`,
   `sysBrandingUpdate`, `sysArchivedItemGet`, `sysArchivedItemQuery`, `sysArchivedItemUpdate`,
   `sysArchivedItemDestroy`,
   `sysDataRetentionGet`, `sysDataRetentionUpdate`, `sysAiModelGet`, `sysAiModelCreate`,
   `sysAiModelUpdate`, `sysAiModelDestroy`, `sysSpamAiGet`, `sysSpamAiUpdate`, `sysAccountDestroy`,
   `sysTaskGet`, `sysTaskQuery`, `sysTaskDestroy`, `taskDestroyAccount`, `sysDirectoryGet`,
   `sysDirectoryCreate`, `sysDirectoryUpdate`, `sysDirectoryDestroy`, `sysDomainUpdate`,
   `scimAccess`, `sysExchangeGet`, `sysExchangeUpdate` and `impersonate`. With
   `sysIndexQueueStatusGet`, Company admin shows when Stalwart is building the search index.
   With the `sysEncryption…` and `sysExternalPublicKey…` rights, it turns on [encryption
   by Stalwart](encryption.md#verschlusseln-durch-stalwart) and manages the recipients'
   keys, with `sysExchange…` Exchange and ActiveSync; `sysActionCreate` with
   `actionReloadSettings` lets it have Stalwart reload the settings afterwards. Only needed with [Stalwart
   Enterprise](#stalwart-enterprise) are:
   the `sysMetric…`, `sysTrace…` and `…StoreGet` rights, which only read what
   [Server health](#serverzustand) shows; `sysEnterpriseGet` for the license and the
   `sysBranding…` rights for the [company logo](company.md#mitarbeiter-und-postfacher) in
   Stalwart's calendar mails; the `sysArchivedItem…` and `sysDataRetention…` rights for
   restoring deleted items; the `sysAiModel…` and `sysSpamAi…` rights for the
   [AI spam filter](#ki-spamfilter); `sysAccountDestroy` with the `sysTask…` rights and
   `taskDestroyAccount`, to delete employees and restore [deleted accounts](company.md#geloschte-konten);
   the `sysDirectory…` rights, `sysDomainUpdate` and `scimAccess` for
   [sign-in with company account](#sso-entra-id). With `impersonate`, the server works in the employees'
   mailboxes (out of office, read access for shared mailboxes) and enters replies to
   invitations; the app never shows the boss other people's mails in doing so.
2. Create an **account** `kontext-server@firma.de` with this role (instead of *User*) and a long
   random password.
3. With this account, generate an **API key** (*Credentials → API Key*, permissions
   *Inherit*). It starts with `API_`; enter it in `deploy/.env` as `STALWART_ADMIN_KEY` and
   restart Kontext (`docker compose -f deploy/compose.yaml up -d`); with Quadlet in
   `deploy/kontext.env`, then `systemctl restart kontext`. Without the interface, the same works through
   Stalwart's API ([Setting up a VPS, step 10](vps.md#10-stalwart-ohne-oberflache-einrichten)).
4. On first use, Kontext creates the role `Firmenverwaltung (Kontext)`. Give the boss's
   account in Stalwart this role **in addition to User**. After that, they can pass it on to
   further people in Kontext themselves.

Stalwart does not let the key grant rights it does not have itself; so an employee never
becomes admin this way. Kontext shows and changes only accounts with the normal role *User*.
But it can read all mailboxes and change the password of Stalwart admin accounts (Stalwart
does not check the rights of the target account in that case) – so treat the key like an admin
password.

### Migration { #umzug }

Under *Settings → Company → Migration*, the boss brings over the employees' data:

- **Connect mailbox** for Gmail, GMX, WEB.DE, Telekom, IONOS, STRATO or another
  IMAP server. Gmail needs an app password (turn on 2-Step Verification in the Google account,
  then *App passwords*), GMX and WEB.DE need IMAP access turned on. The
  sync runs every 15 minutes until the migration is complete; after that, set up forwarding at the old provider
  or switch the MX record of your own domain. The server needs
  outgoing port 993 for this.
- **Microsoft 365**: once per customer, in the
  [Microsoft Entra admin center](https://entra.microsoft.com) under *App registrations*, create an app
  “Kontext Umzug”, under *API permissions* add the **application permissions**
  `Mail.Read`, `Contacts.Read`, `Calendars.Read` and `User.Read.All` for Microsoft Graph
  (optionally `MailboxSettings.Read`, so Outlook categories keep their colors)
  and grant admin consent, and under *Certificates & secrets* create a
  client secret. Enter the directory (tenant) ID, application (client) ID and secret on the first
  “Connect mailbox → Microsoft 365”. The app can read all mailboxes of the tenant;
  after the migration, delete the secret or remove the app.
- **Upload file**: Outlook data file (`.pst`), contacts (`.vcf`) and calendars (`.ics`), for example
  from the Google export (*Google Contacts → Export → vCard*, *Google Calendar → Settings →
  Export*). The file stays in the data volume until the end of the migration and is then unpacked: for
  a 10 GB PST, have a good 20 GB free for a while.

A large migration takes several hours, with Gmail several days because of its daily limit, and with
Microsoft 365, Graph throttles when there are many requests; the
progress is shown on the same page, even after a restart.

Stalwart also takes only so many uploaded mails per account and hour (1000 or 50 MB by default).
A large first run stops there with a note: a migration via IMAP or from Microsoft 365 goes on by
itself in a later run, an Outlook file import has to be started again (mails already there are
skipped). To bring a large mailbox over in one go, raise `maxUploadCount` and `uploadQuota` in
Stalwart's JMAP settings and reload the settings (or restart Stalwart).
[More](architecture.md#umzug)

### If someone loses their phone with the authenticator app { #wenn-jemand-sein-handy-mit-der-authenticator-app-verliert }

Employees turn on sign-in with a code themselves under *Settings → Password and security*.
If the phone is lost, the boss resets it for the employee under *Settings → Company → Employees*;
after that, the employee signs in with just the password again and sets up the
code anew.

### AI agents { #ki-agenten }

Agents like Claude connect via MCP to `https://<KONTEXT_DOMAIN>/mcp`; there is nothing
to set up, and they can be [switched off for everyone](#ki-vorgeben). Each person connects their agent
themselves under *Settings → AI agents* (key) or adds the address in Claude as a connector and signs in in the browser (OAuth). For this,
the following applies:

- Caddy passes `/mcp` and the OAuth discovery (`/.well-known/oauth-protected-resource`,
  `/.well-known/oauth-authorization-server`) to Kontext, and the other `/.well-known` paths on
  to Stalwart (`deploy/Caddyfile`).
- The Kontext server must be allowed to reach the internet (HTTPS): Claude and other clients sign in with
  an address where their description is hosted (Client ID Metadata Document), and Kontext
  fetches it from there – only public addresses, without redirects.
- Anyone who no longer wants an agent disconnects it in the settings; locking an
  employee disconnects all of their agents.

The **assistant in the chat** ([AI agents → Assistant in the chat](agents.md#assistent-im-chat)) and the
[AI spam filter](#ki-spamfilter) ask a language model at the company's access. Enter it in Company admin
under *AI → Access to the language model*; by itself it switches nothing on:

- **Claude (Anthropic):** create a key at console.anthropic.com.
- **OpenAI or compatible:** any API with OpenAI's Chat Completions, for the assistant also with function
  calling. Enter the address up to and including `/v1` and the key: Mistral `https://api.mistral.ai/v1`,
  Azure `https://<resource>.openai.azure.com/openai/v1`, a server of your own with Ollama
  `http://<host>:11434/v1` (needs no key). Without an address the questions go to OpenAI.
- **An address of your own** also works for Claude, such as a company gateway that speaks the Claude API
  (without `/v1`).

Kontext stores the key encrypted and afterwards shows only its last four characters. If the address or
the provider changes, the key has to be entered again, and a model chosen for the old one no longer
applies: assistant and spam filter go on with Claude's default model, elsewhere they are off until one is
chosen.

Then switch on the assistant below it and choose the model (with Claude recommended: Claude Sonnet 5.5).
Each person may ask ten questions per minute. The questions and what the assistant looks up go to this
provider, with Anthropic and OpenAI to the USA: this belongs in the privacy notice, along with the
provider's data processing agreement (AVV).

#### Switching AI off or setting it for the whole server { #ki-vorgeben }

Under *Settings → Company → AI*, the company admin switches the assistant, the spam filter and agents over
MCP on and off separately, for everyone. Switching off the agents disconnects all of them at once; after
switching them on again, each person connects theirs anew.

Whoever runs the server can fix all of it in `.env` or `kontext.env`, for example because of compliance
rules or a company subscription. What is set there applies to everyone, and Company admin only shows it:

```sh
# No agents of people's own; assistant and spam filter only with the company's access
AGENTS_ENABLED=false
AI_PROVIDER=openai
AI_URL=https://ki.firma.de/v1
AI_API_KEY=…
ASSISTANT_ENABLED=true
ASSISTANT_MODEL=mistral-large-latest
SPAM_AI_MODEL=mistral-small-latest
```

- `AGENTS_ENABLED`, `ASSISTANT_ENABLED` and `SPAM_AI_ENABLED` take `true` or `false`; empty leaves the choice
  to Company admin.
- `AI_PROVIDER` (`anthropic`, if empty, or `openai`), `AI_URL` and `AI_API_KEY` count together as the access:
  with one of them set, the key is required, except for `openai` with an address of your own. Otherwise
  the server does not start and says what is missing.
- With the access set here, the spam filter may use no other. If it asked another provider, it goes over to
  this access with `SPAM_AI_MODEL` (with Claude also without it), otherwise it goes off.
- `ASSISTANT_MODEL` and `SPAM_AI_MODEL` need the access set here; empty, Company admin chooses the model.
- The change applies after a restart of Kontext; agents still connected are disconnected at the start, and
  the spam filter in Stalwart is brought in line. That binds Kontext: whoever has Stalwart's own
  administrator can still set another model there.

### Stalwart Enterprise (optional) { #stalwart-enterprise }

Kontext runs fully with Stalwart's free Community edition; an
Enterprise license is not needed. If you still want Stalwart's Enterprise features (such as
restoring deleted items on the server, AI spam filter, SCIM), buy the license from Stalwart
Labs ([pricing](https://stalw.art/pricing/), 30 days to try) and enter it in Stalwart, not
in Kontext: it is the same image, only the key unlocks it.

1. In Stalwart's web interface, under *Settings → Enterprise*, enter the key in `licenseKey`.
2. Reload the settings (action `ReloadSettings`). The log then says
   “Stalwart Enterprise Edition license key is valid”.

Kontext notices within ten minutes; Company admin shows “Enterprise (license active)” under *Employees*
and below it how many mailboxes are in use. The key applies to
the domain of the server hostname and to a number of mailboxes; Stalwart counts every account,
including shared mailboxes and the Kontext server's account. Above that, Stalwart rejects new
accounts, and Company admin shows Stalwart's message. If the license expires, Stalwart
keeps working as Community, without data loss; with an `apiKey` under *Settings → Enterprise*,
Stalwart renews it itself beforehand.

Kontext reads the license's limit, term and domain (“12 of 25 mailboxes in use”, “Valid until …”, with a
warning from 90% or 30 days before the end) from the key. Stalwart only hands it
out when `includeSecrets` is on in the system settings (the setup command gives the role `Kontext-Server`
the right `sysEnterpriseGet`). This is optional: `includeSecrets` also shows everyone with
read access in Stalwart's admin interface the other secrets (relay passwords,
keys). Without it, Company admin shows only the mailboxes in use.

Masked addresses ([Mail](mail.md#maskierte-adressen)) no longer need a
license since Stalwart 1.1.1. What Kontext additionally offers with Enterprise (on an existing installation only after
the [setup command](#einrichtungsbefehl) has run once more, which gives the role
`Kontext-Server` the rights for it):

- **Restoring deleted items:** Stalwart keeps mails deleted for good for as many days
  as Company admin sets under *Backup* (`archiveDeletedEmailsFor` in
  Stalwart's *DataRetention*; nothing at the start). Each person gets back their own mails and those of their
  shared mailboxes under *Settings → Deleted items*, Company admin
  those of every employee ([Company admin](company.md#mitarbeiter-und-postfacher)).
- **Deleted accounts:** delete employees, who stay restorable for a while
  ([Deleted accounts](company.md#geloschte-konten)).
- **Company logo** in Company admin: the logo in Stalwart's calendar mails
  ([Company admin](company.md#mitarbeiter-und-postfacher)).
- **Sign-in with company account (SSO) and SCIM** ([Company admin](company.md#sso)).
- **Server health**, **AI spam filter** and **sign-in with company account with Entra ID**, see
  the following sections.

#### Server health { #serverzustand }

With Enterprise, Company admin gets *Server health*: received, sent,
spam and undeliverable mails, failed sign-ins, queue and storage, and why
outgoing mails did not arrive ([Company admin](company.md#mitarbeiter-und-postfacher)). It
reads what Stalwart records itself; Stalwart does that only once it is turned on:

1. In Stalwart, set the **metrics store** (`MetricsStore`) and the **tracing store**
   (`TracingStore`) to *Default* – at the start both are set to *Disabled*. Without the
   interface, it is one call ([VPS, step 10](vps.md#10-stalwart-ohne-oberflache-einrichten)):

   ```bash
   /root/stalwart-api.sh '[["x:MetricsStore/set",{"update":{"singleton":{"@type":"Default"}}},"0"],
     ["x:TracingStore/set",{"update":{"singleton":{"@type":"Default"}}},"1"]]'
   ```

2. **Restart** Stalwart: it opens both stores only at startup.
3. Run the [setup command](#einrichtungsbefehl) once more: it gives the role
   `Kontext-Server` the read rights for metrics and traces if they are missing (or by hand as
   in step 1 under [Turning on Company admin](#firmenverwaltung-einschalten)).

Stalwart writes the numbers hourly and keeps them for 90 days, the traces for 30 days
(`metricsCollectionInterval`, `holdMetricsFor`, `holdTracesFor` under *Data retention*). Until the
first hour is over, the page says so; if a right is missing, it says that too.

#### AI spam filter { #ki-spamfilter }

With an Enterprise license, for the mails its spam filter is unsure about, Stalwart additionally asks
a language model what they are: personal or business mail, confirmation,
newsletter, unwanted advertising, bulk spam, phishing or malware. Set it up in
Company admin under *AI → AI spam filter*:

- **Provider:** the company's [access](#ki-agenten), which the assistant uses too, or one of the filter's own:
  Anthropic, OpenAI, Google Gemini or an Ollama server of your own, with its own **API key** (with Ollama, the
  server's address instead). If the access is [set on the server](#ki-vorgeben), only that one.
- **Model:** a small one is enough, such as `claude-haiku-5-5`.
- **Effect:** “Counts in the spam score” (the verdict raises or lowers Stalwart's spam score) or
  “Only observe” (the verdict is only written into the mail, the score stays as it was) – good for
  trying it out.

Kontext writes this to Stalwart (`AiModel` “Kontext-Spamfilter” and `SpamAi`) and reloads Stalwart's
settings; if Stalwart rejects something (wrong address, key), its message is shown there.
The key then lives in Stalwart's database (and in its backup); one of the filter's own is not in Kontext, and
Company admin only shows that it is stored. If the company's access changes, Kontext gives Stalwart the new
key; if it is removed, the filter goes off and the copy is deleted. “Remove” turns the filter off and
deletes model and key from Stalwart. Stalwart writes the verdict as the header `X-Spam-AI`
into the mail; Kontext shows it when reading ([Mail → Security](mail.md#sicherheit)). Which mails
go to the model is determined by Stalwart's default: only those with a spam score in the borderline range, not
the clearly good or clearly bad ones. Anyone who wants to set up the filter for a server without a license
gets “Needs Stalwart Enterprise”; without a license, Stalwart would not
use it. A server set up before this feature needs the
[setup command](#einrichtungsbefehl) once for the rights `sysAiModel…` and `sysSpamAi…`.

**Privacy:** For each of these mails, Stalwart sends the sender and reply-to address, subject, the
recipients' domains, the results of SPF, DKIM and DMARC, the links with their targets, the
names of the attachments and the beginning of the text (up to 6000 characters) to the chosen provider – for
Anthropic, OpenAI and Google, to the USA. This belongs in the privacy notice, along with the provider's
data processing agreement (AVV). If you do not want to send any mails outside, use an
Ollama server of your own.

#### Sign-in with company account with Microsoft Entra ID { #sso-entra-id }

Stalwart checks the provider's access tokens itself (an OIDC directory that Kontext creates);
Kontext fetches them as the provider's app and keeps them on the server like Stalwart's own tokens
([Architecture](architecture.md#anmeldung-uber-firmenkonto)). Google Workspace and Keycloak work
the same way, with their own names for the same values.

1. Run the [setup command](#einrichtungsbefehl) once more: it gives the role
   `Kontext-Server` the rights `sysDirectoryGet`, `sysDirectoryCreate`, `sysDirectoryUpdate`,
   `sysDirectoryDestroy`, `sysDomainUpdate` and `scimAccess`.
2. In the [Microsoft Entra admin center](https://entra.microsoft.com), under *App registrations →
   New registration*, create an app “Kontext” (this directory only), redirect URI of type
   *Web*: `https://kontext.firma.de/api/auth/sso/callback` (Kontext shows it under *Provider*).
3. *Certificates & secrets → New client secret*; note down the **Value**.
4. *Expose an API*: set the Application ID URI (`api://<Client-ID>`) and add a
   scope `kontext` (admins and users). In the *Manifest*, under `api`, set
   `"requestedAccessTokenVersion": 2`: only then does Entra issue tokens with the issuer
   `https://login.microsoftonline.com/<Mandanten-ID>/v2.0` and the client ID as `aud`, which
   Stalwart accepts.
5. *API permissions*: for Microsoft Graph, `openid`, `email`, `profile` and `offline_access`
   (delegated), and grant admin consent.
6. In Kontext under *Settings → Company → Sign-in with company account (SSO)*:
   issuer URL `https://login.microsoftonline.com/<Mandanten-ID>/v2.0`, client ID, secret,
   scopes `openid email profile offline_access api://<Client-ID>/kontext`; audience empty
   (= client ID), claim with the email address `preferred_username` (the
   user principal name must be the mail address, otherwise `email`), verification *Signed tokens*.
   Save, check the domain under *Domains*, save, **Test connection**.
7. Stalwart must reach `login.microsoftonline.com` over HTTPS (the provider's keys and
   discovery).

For **SCIM**, additionally:

1. In Kontext, check *Accounts over SCIM* for the domain, and under *Accounts over SCIM*, **Create
   token** and copy it.
2. In Entra, under *Enterprise applications → Kontext → Provisioning*, set the mode to *Automatic*,
   enter the tenant URL `https://kontext.firma.de/scim/v2` and the token as the secret token,
   *Test connection*, assign users or groups and start provisioning. As
   `userName`, the user principal name goes to Stalwart; it must be an address of the domain.

Caddy forwards `/scim/v2` to Stalwart (`deploy/Caddyfile`, from this version on). What does not
work: Stalwart's own sign-in page does not hand off to the provider, so Kontext handles the flow
itself; in a domain with a company account, Stalwart no longer accepts passwords, and mail programs
(IMAP, SMTP, CalDAV) sign in with app passwords or via OAuth (OAUTHBEARER) with a token
from the provider. What asks for the password in Kontext (app passwords for tasks, keys
for agents, changing the password) does not work for these accounts. Deleting via SCIM works with the right
`sysAccountDestroy`, which the setup command gives the role `Kontext-Server`.

## 4. Encrypt the disk { #4-platte-verschlusseln }

Mail, chat, tasks and files live on the server's disk. If it is encrypted, it is useless to anyone who
walks off with the server or a disk: when setting up, encrypt the data disk with LUKS (many VPS providers
offer this as an option when you create the server; otherwise use a second disk with `cryptsetup luksFormat`
and put the Docker volumes on it). Don't store the key on the server; enter it at boot or unlock over the
network (Clevis/Tang).

### Encrypt and compress storage { #speicher-verschlusseln }

On top of that, Stalwart itself encrypts what it stores: mail, attachments and files with a server key
(AES-256-GCM), compressed with Zstandard beforehand, which saves space and therefore backup storage. The key
is not in Stalwart's database but in the environment variable `STALWART_BLOB_KEY` of the Stalwart container;
a copy of the disk or a backup on its own does not give away the mail.

1. Generate a key and add it as `STALWART_BLOB_KEY=…` to `deploy/.env` (with Quadlet in
   `deploy/stalwart.env`, `chmod 600`, and uncomment the line
   `EnvironmentFile=/opt/kontext/deploy/stalwart.env` in `stalwart.container`):

    ```bash
    openssl rand -base64 32
    ```

2. **Put the key in the password manager** ([Store the credentials](vps.md#13-zugangsdaten-sichern)).
   Once it is set, it must never change and must not get lost: without it, Stalwart can no longer
   read the mail, not even from the backup.
3. Restart Stalwart (`docker compose -f deploy/compose.yaml up -d`, with Quadlet
   `systemctl daemon-reload && systemctl restart stalwart`) and run the
   [setup command](#einrichtungsbefehl).

The command creates the key `Kontext` in Stalwart (a `SymmetricKey` that reads its secret from the
variable), switches mail (`Email`) and files (`FileStorage`) to Zstandard and this key, reloads the
settings and starts the `BlobRecode` task, which rewrites everything already stored in the background.
Depending on the amount, that takes minutes to hours; the mail stays readable meanwhile. On every later
run, the command sees that everything is in place and does nothing.

If the variable is missing, Stalwart rejects the key: the command then only compresses and says so in a
notice. If the admin has already set up a key of their own, that one stays. If Stalwart was updated from a
version before 1.0.3, its admin role may lack the permissions for keys (`sysSymmetricKey…`) and for
rewriting (`taskBlobRecode`): the command then still completes and says so in a notice; start Stalwart once
with `STALWART_UPDATE_ROLE_PERMISSIONS=true` ([Stalwart 1.0.3](#stalwart-103)) and run the command
again; if the rewrite did not happen, run it with `--recode`, which starts it even without changed
settings. What exactly the command
does is in `server/stalwart-storage.ts`.

## 5. Backups { #5-backups }

`deploy/backup.sh` backs up with [Restic](https://restic.net) to S3 storage, most simply
Cloudflare R2 (S3-compatible, 10 GB free). Restic
encrypts every backup with the password from `deploy/.env`, so the storage provider only sees
encrypted data; also keep the password in a safe place outside the server. The backup covers Stalwart's
data volume (mail, calendars, contacts, accounts), a copy of the Kontext database
(sign-ins, company signature, tasks, chat, call list, migration status), the photos and files from
chat, announcements, voicemail messages, faxes and recordings from telephony, and the confidentially sent
mails, with Documents also Schreibzeug's database (copy) and files, plus the server's settings
without the Restic password and storage key ([Restore](#wiederherstellen)). Uploaded PST files are left out. Ideally use a bucket with **Object Lock**; then even an attacker with
access to the server cannot delete the backups. This does not replace a GoBD archive for mail. Set the
retention period in the bucket to 14 days at most: `backup.sh` keeps every snapshot of the last 15 days,
then 8 weeks and 12 months, and removes the rest; files locked for longer cannot be deleted. The script
reports that, but still checks the backup.

Lock the prefixes `data/` (the backed-up data itself), `snapshots/`, `keys/` and `config`. Leave out
`locks/` (restic's own lock files, removed after every run) and `index/` (rewritten when tidying up
removes or repacks data; `restic repair index` rebuilds it from `data/`). With Cloudflare R2: *R2 → the
bucket → Settings → Bucket lock rules*, one rule per prefix, *Retention: 14 days*.

Snapshots no longer collide with the lock: `backup.sh` deletes none younger than 15 days, one day more than the lock: restic counts from a snapshot's start, the lock from the upload at the end. Tidying up can
still try to delete young files in `data/` now and then, for example a partly used pack it repacks or
one left behind by an interrupted run. R2 refuses, restic retries for some minutes and then carries on;
the backup itself stays complete, and the file goes once its lock has run out.

The target is **not on the server itself**: if the server fails or is taken over, a backup next to it
would be gone too, and it would fill the disk on which Stalwart accepts mail. Suitable targets:

| Target | `RESTIC_REPOSITORY` | Cost |
| --- | --- | --- |
| Cloudflare R2 (S3) | `s3:https://<konto-id>.r2.cloudflarestorage.com/kontext-firma` | 10 GB free, then about 1.5 cents per GB per month |
| Backblaze B2 (S3) | `s3:https://s3.eu-central-003.backblazeb2.com/kontext-firma` | 10 GB free |
| other S3 storage | `s3:https://…/kontext-firma` | depends on the provider |
| NAS or storage box via SFTP | `sftp:backup@nas.firma.de:/kontext` | your own hardware or Storage Box |

Restic compresses and stores identical data only once; the first backup is as large as the
data, every later one only as large as what is new. For S3 you set `AWS_ACCESS_KEY_ID` and
`AWS_SECRET_ACCESS_KEY` (with R2 an API token with *Object Read & Write* for that one bucket); via
SFTP, root signs in with an SSH key (`ssh-keygen`, put the public part on the target, run
`ssh backup@nas.firma.de` once to confirm the host key).

With R2, create the bucket with location **EU**; the endpoint is then
`https://<konto-id>.eu.r2.cloudflarestorage.com` (the one without `.eu` does not find EU buckets). An
IP filter on the token needs the server's IPv4 address **and** its IPv6 network: Restic prefers
IPv6, otherwise R2 answers with *Access Denied*.

After every backup, `backup.sh` measures the size and writes a warning to the log from 8 GB on
(`BACKUP_WARN_GB` in the settings changes the limit), before the free 10 GB run out. With R2,
also set up an email from about 8 GB under *Notifications → Usage Based Billing*; that one arrives
even if the server stays silent.

Restic must be installed on the server (`apt-get install restic`).

Every night, systemd units start the backup (templates in `deploy/systemd/`). With them,
Company admin shows the last run and the storage used under *Backup*, sets the
time and backs up at the push of a button. Kontext gets no access to the server for this: it
only places requests in its volume, which the units pick up
([Architecture](architecture.md#firmenverwaltung)).

```bash
cd /opt/kontext/deploy
./backup-control.sh install     # units to /etc/systemd/system, volume path filled in
systemctl enable --now kontext-backup.timer kontext-backup-control.path
crontab -l | grep -v 'deploy/backup.sh' | crontab -   # old cron entry, if any
systemctl start kontext-backup.service                # first backup, log: journalctl -u kontext-backup
```

The units:

| Unit | Job |
| --- | --- |
| `kontext-backup.service` | calls `backup.sh` (which locks via `flock`: never two runs at once, not even by hand or via cron), output to the journal and to Kontext, status at the start and at the end |
| `kontext-backup.timer` | every night at 03:00 (Europe/Berlin), catches up on a missed night (`Persistent=true`) |
| `kontext-backup-control.path` | watches the time and “Back up now” from Kontext and starts `kontext-backup-control.service` |

`install` finds the volume `kontext-data` (Quadlet) or `kontext_kontext-data` (Compose) via
`podman volume inspect` or `docker volume inspect`. The time from Kontext ends up in
`/etc/systemd/system/kontext-backup.timer.d/time.conf`; if it is moved earlier to a time that has
already passed today, the timer backs up once right away (`Persistent=true`). After a `git pull`
with changed units, run `./backup-control.sh install` again.

Without the units, cron still works; Company admin then shows “Control isn’t set up on the
server”:

```bash
crontab -e
0 3 * * *  /opt/kontext/deploy/backup.sh >> /var/log/kontext-backup.log 2>&1
```

With Podman (Quadlet) there is no `deploy/.env`; the script recognizes this by
`/etc/containers/systemd/kontext.container` and reads its settings from
`deploy/backup.env` (`chmod 600`):

```
KONTEXT_DOMAIN=kontext.firma.de
RESTIC_REPOSITORY=s3:https://s3.eu-central-1.example.com/kontext-firma
RESTIC_PASSWORD=…
AWS_ACCESS_KEY_ID=…
AWS_SECRET_ACCESS_KEY=…
```

The mail server pauses for a few seconds for this; sending servers simply try
again. The Kontext database is copied while running (`VACUUM INTO`). Once a month,
practice a restore on a test server, as described below.

### Restore { #wiederherstellen }

Restic creates up to four snapshots per run, recognizable by their tag: `stalwart` (Stalwart's data volume),
`kontext` (the copy of the database under `backup/kontext.db` and the folders `chat-files`,
`photos`, `phone`, `secure`) and, with Documents, `schreibzeug` (`backup/schreibzeug.db`, `blobs`,
`auth-secret`) and `config` (the settings, see below). The volumes are backed up under their path on the server, for example
`/var/lib/docker/volumes/kontext_stalwart-data/_data` (Compose with Docker) or
`/var/lib/containers/storage/volumes/stalwart-data/_data` (Quadlet). With Compose the volumes are named
`kontext_stalwart-data`, `kontext_kontext-data`, `kontext_schreibzeug-data`, with Quadlet
without the prefix: `stalwart-data`, `kontext-data`, `schreibzeug-data`.

`config` backs up a copy under `/run/kontext-backup-config/`: in `deploy/` your own files
from `deploy/` (`.env` or `backup.env`, `kontext.env` and the other `*.env`, `Caddyfile`,
`livekit.yaml`, `compose.override.yaml`), with Quadlet in `quadlet/` the units from
`/etc/containers/systemd/`, and in `stalwart-config/` Stalwart's `config.json`. That file only holds the
storage location; everything else (domains, accounts, DKIM keys, settings) lives in Stalwart's
database and comes back with `stalwart`.

Two values are blank in the copy: the Restic password, which is what opens the backup in the first place, and the
[storage key](#speicher-verschlusseln) `STALWART_BLOB_KEY`, which on purpose is not stored next to the
encrypted mail. Both belong in the password manager
([Store the credentials](vps.md#13-zugangsdaten-sichern)): without the same key, the new
Stalwart cannot read the restored mail.

**1. Provide a server.** On a new server, install and start Kontext as in steps 1 and 2 with
the same settings, then go through Stalwart's initial setup
(user `admin`, password from the log), with the default storage (RocksDB under
`/var/lib/stalwart/`); only then does `config.json` exist. Whatever you enter there is replaced by
the backup in a moment. On the old server, skip this step.

The settings come from `config`: give Restic the values by hand (`export
RESTIC_REPOSITORY=… RESTIC_PASSWORD=… AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=…`, the password from
the password manager), then

```bash
restic restore latest --tag config --target /tmp/restore
ls -A /tmp/restore/run/kontext-backup-config/*   # deploy/, quadlet/, stalwart-config/
```

copy the files from `deploy/` to `/opt/kontext/deploy/`, with Quadlet those from `quadlet/` to
`/etc/containers/systemd/`, and fill in `RESTIC_PASSWORD` and `STALWART_BLOB_KEY` from the password manager
again.

**2. Give Restic the settings**, the same ones `backup.sh` backs up with, as root:

```bash
apt-get install -y restic
cd /opt/kontext/deploy
set -a; . ./.env; set +a          # with Quadlet: . ./backup.env
restic snapshots                  # all snapshots with tag, time and path
```

**3. Stop the services** so that nothing writes to the volumes:

```bash
docker compose -f compose.yaml stop                      # Compose
systemctl stop caddy schreibzeug kontext stalwart        # Quadlet
```

**4. Restore** into an empty folder, then into the volumes. `vol` gives the path of a
volume; with Podman Compose use `podman` instead of `docker`:

```bash
vol() { docker volume inspect -f '{{ .Mountpoint }}' "kontext_$1"; }   # Compose
vol() { podman volume inspect -f '{{ .Mountpoint }}' "$1"; }           # Quadlet

restic restore latest --tag stalwart --target /tmp/restore
restic restore latest --tag kontext --target /tmp/restore
restic restore latest --tag schreibzeug --target /tmp/restore   # only with Documents

S=$(vol stalwart-data)
find "$S" -mindepth 1 -delete && cp -a "/tmp/restore$S/." "$S/"

K=$(vol kontext-data)
rm -f "$K/kontext.db" "$K/kontext.db-wal" "$K/kontext.db-shm"
cp -a "/tmp/restore$K/backup/kontext.db" "$K/kontext.db"
for d in chat-files photos phone secure; do rm -rf "${K:?}/$d"; cp -a "/tmp/restore$K/$d" "$K/"; done

D=$(vol schreibzeug-data)                                        # only with Documents
rm -f "$D/schreibzeug.db" "$D/schreibzeug.db-wal" "$D/schreibzeug.db-shm"
cp -a "/tmp/restore$D/backup/schreibzeug.db" "$D/schreibzeug.db"
rm -rf "${D:?}/blobs" "$D/auth-secret"
cp -a "/tmp/restore$D/blobs" "/tmp/restore$D/auth-secret" "$D/"
```

The paths in the backup are those of the old server. If the new one runs the same way (Compose with Docker
or Quadlet), they are the same; otherwise `restic snapshots` shows them in the *Paths* column, and instead of
`/tmp/restore$S` you then use `/tmp/restore<old path>`. Restic restores owners and permissions
too, and `cp -a` keeps them.

With Quadlet, in steps 3 and 5 only name the units that exist on the server (without Documents
no `schreibzeug`, without calls no `redis`, `livekit`, `livekit-sip`).

**5. Start and check:**

```bash
docker compose -f compose.yaml up -d                                      # Compose
systemctl start unbound stalwart redis livekit livekit-sip kontext schreibzeug caddy   # Quadlet
```

Then sign in to Kontext: mail, appointments, tasks and chat are back. If the IP addresses change on
a new server, update the DNS records (A, PTR). Finally, delete
`/tmp/restore`.

If the copy of the Kontext database is missing, nothing in Stalwart is lost: everyone signs in once
again, the company signature template has to be entered again; tasks and chat are then empty.

## 6. Updates { #6-updates }

!!! danger "First: add `https` to `COMPOSE_PROFILES` (Compose, updating from 0.1.48 or earlier)"
    Caddy now starts only with the profile `https`. `deploy/.env` made from an earlier
    `.env.example` says `COMPOSE_PROFILES=calls,documents`; **without `https` in it, Kontext is no longer
    reachable after the update.** Before `up -d`, add it in front of your profiles, e.g.
    `COMPOSE_PROFILES=https,calls,documents`. Behind a reverse proxy, `proxy` instead
    ([Behind an existing reverse proxy](#hinter-einem-reverse-proxy)). Quadlet is not affected.

What changed in each version and which versions need an extra step is in the
[changelog](https://github.com/Speicherstadt/kontext/blob/main/CHANGELOG.md). Make a backup first
(`systemctl start kontext-backup.service` or “Back up now” in Company admin).

**With Compose:**

```bash
cd /opt/kontext && git pull
git diff ORIG_HEAD -- deploy/    # what changed in deploy/: .env.example, compose.yaml, Caddyfile, units
nano deploy/.env                 # set KONTEXT_VERSION to the new version, e.g. 0.1.6; copy new lines from .env.example
docker compose -f deploy/compose.yaml pull && docker compose -f deploy/compose.yaml up -d
```

- `deploy/.env` is your own copy of `.env.example` and does not change with `git pull`. New
  settings are shown by `git diff ORIG_HEAD -- deploy/.env.example` (or by comparing both
  files); copy whatever is new there into `.env`.
- `KONTEXT_VERSION` upgrades Kontext; the current version is in `.env.example` and under
  [Releases](https://github.com/Speicherstadt/kontext/releases). `SCHREIBZEUG_VERSION` upgrades
  Schreibzeug, which has its own versions ([Schreibzeug releases](https://github.com/Speicherstadt/schreibzeug/releases));
  if the line is missing, `compose.yaml` uses `latest`.
- `STALWART_VERSION` upgrades Stalwart, also pinned and by hand: `git pull` never changes the
  mail server on its own. Raise it to the version from `.env.example` together with the `KONTEXT_VERSION` of the same
  Kontext version, and first do the steps the changelog names for it (such as the
  scope for [Stalwart 1.0.3](#stalwart-103) or the roles for [Stalwart 1.1.0](#stalwart-110)).
- Unbound, LiveKit, LiveKit SIP, Redis and Caddy are pinned to fixed versions in `deploy/compose.yaml`;
  new ones come with `git pull`, and `pull` fetches them.
- If `deploy/Caddyfile` has changed, reload Caddy:
  `docker compose -f deploy/compose.yaml restart caddy` (with the profile `proxy`: `caddy-http`).
- If the units in `deploy/systemd/` have changed, run `./backup-control.sh install` in `deploy/`
  again.

**With Quadlet:** The files under `/etc/containers/systemd/` are copies from `deploy/quadlet/`
with your own domain ([Set up a VPS, step 9](vps.md#9-kontext-mit-quadlet-starten)); `git
pull` does not change them.

```bash
cd /opt/kontext && git pull
git diff ORIG_HEAD -- deploy/              # new image versions, settings, units
cd /etc/containers/systemd
nano kontext.container schreibzeug.container   # Image=…/kontext:<neue Version>, …/schreibzeug:<neue Version>
systemctl daemon-reload
for i in $(grep -h '^Image=' *.container | cut -d= -f2); do podman pull $i; done
systemctl restart kontext schreibzeug          # and every service whose image has changed
```

If more than the version changed in `deploy/quadlet/` (for example a new `Environment=` line),
copy that into the copy too; `deploy/Caddyfile` is included directly, then
`systemctl restart caddy`.

The images don't update themselves (not with Podman auto-update either): a new one only arrives
when you raise the version. Exceptions that stay on `latest` until you enter a version:
Schreibzeug with Compose without `SCHREIBZEUG_VERSION`, and the phone box (see
[Telephony](#telefonie)).

Since 0.1.3, the Kontext server no longer runs as root but as the user `bun`. A volume from
an older version still belongs to root; hand it over once (`--cap-add CHOWN`, because the container
otherwise has no capabilities, see [Hardening](#hartung)), then start:

```bash
docker compose -f deploy/compose.yaml run --rm --user root --cap-add CHOWN --entrypoint chown kontext -R bun:bun /data
docker compose -f deploy/compose.yaml up -d
```

Before a Stalwart update to a new major version, read Stalwart's `UPGRADING` notes and
make a backup first. After every update, run the [setup command](#einrichtungsbefehl) once
more; it only adds what a new version needs and is still missing.

### Stalwart 1.3.1 { #stalwart-131 }

Raise `STALWART_VERSION=1.3.1` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.3.1`) together with the
new Kontext version, then run the [setup command](#einrichtungsbefehl) once more. Kontext needs nothing
else from 1.3; with an older Kontext version, a sign-in refused because the OAuth client is missing
only logs “unavailable”, without the hint to run the setup command.

- **Default roles (optional):** Stalwart 1.3 adds rights for its booking pages, polls and video
  providers (`sysBooking*`, `sysPoll*`, `sysVideoProvider*` and others). Kontext does not use them; only
  Stalwart's own default roles lack them on a server set up before 1.3. To add them there, start
  Stalwart once with `STALWART_UPDATE_ROLE_PERMISSIONS=true` as under [Stalwart 1.1.0](#stalwart-110)
  and remove the variable again afterwards.
- **Booking pages and polls:** Stalwart's public pages for them (`/book`, `/poll`, `/video`) are not
  routed by Caddy, so they are not reachable from outside; Kontext's own `/rsvp` page stays as it is.
  The setup command turns both off until Kontext supports them ([Setup command](#einrichtungsbefehl)).
- **Calendar items from Outlook** (Exchange, ActiveSync) now keep their HTML description instead of
  being flattened to text.
- Stalwart's *WebUI* 2.3.0 is not needed by Kontext.

### Stalwart 1.2.4 { #stalwart-124 }

Raise `STALWART_VERSION=1.2.4` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.2.4`) together with the
new Kontext version, not before: Stalwart 1.2.4 moves the company logo (Enterprise) from its
*Enterprise* settings to the new *Branding* settings, and only this Kontext version reads it there.

1. **Default roles:** On a server set up before 1.2.4, Stalwart's admin role lacks the new rights
   `sysBrandingGet` and `sysBrandingUpdate` (and `sysMessagingGateway*`, which Kontext does not use).
   Start Stalwart once with `STALWART_UPDATE_ROLE_PERMISSIONS=true` as under
   [Stalwart 1.1.0](#stalwart-110) and remove the variable again afterwards.
2. Run the [setup command](#einrichtungsbefehl): it gives the role `Kontext-Server` the two rights. If
   step 1 is missing, it says so (“Hinweis: Stalwarts Admin-Rolle fehlen die Rechte für das
   Firmenlogo”, i.e. the admin role lacks the rights for the company logo) and sets up everything else.

On its first start, Stalwart 1.2.4 moves an existing logo by itself, except one larger than 256 KB:
that one it drops, and its mails carry Stalwart's own logo until you upload a smaller one under
*Company logo*. It also deletes your own HTML templates for its calendar mails, which it no longer
supports; the mails then use Stalwart's built-in templates with the logo, and Company admin no
longer offers templates. A logo is now PNG, JPEG, WebP or SVG up to 256 KB (before 1 MB, also GIF
and ICO). A smaller GIF or ICO logo already stored stays, but Stalwart no longer shows an ICO logo
in its mails: upload it again as PNG.

Stalwart's changelog also asks for its own web interface (*WebUI*) 2.2.0, which shows the new
branding settings. Kontext does not need it. Stalwart fetches new versions of it by itself
(`autoUpdateInterval`, 90 days by default); to get it at once, run the action `UpdateApps` in
Stalwart.

### Stalwart 1.2.3 { #stalwart-123 }

Raise `STALWART_VERSION=1.2.3` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.2.3`) together with the
new Kontext version, not before: Stalwart 1.2.3 renames the setting for how long deleted mails are kept
(*Backup* in Company admin) from `archiveDeletedItemsFor` to `archiveDeletedEmailsFor`, and only this
Kontext version uses the new name. Stalwart keeps the stored value; there is nothing else to do.

### Stalwart 1.2.2 { #stalwart-122 }

Raise `STALWART_VERSION=1.2.2` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.2.2`). Two notes
from Stalwart's changelog for existing servers:

- **Spam filter rules:** After the update, update the rules to at least version 3.0.5
  (maintenance task `SpamFilterMaintenance` with `maintenanceType: "updateRules"` in Stalwart) so that
  the new QR code signals are scored.
- **SMTP relay routes:** If you set up your own relay routes with `authUsername` and `authSecret`
  in Stalwart, enter the credentials again in the new `auth` setting after the update;
  the old fields are not carried over.

When **deleting a passkey**, Stalwart 1.2.2 now ends all signed-in sessions of the account
(as with a password change). Kontext points this out in the confirmation and signs the session
out right afterwards.

### Stalwart 1.2.1 { #stalwart-121 }

Raise `STALWART_VERSION=1.2.1` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.2.1`) together with the
new Kontext version; this Kontext version needs Stalwart 1.2 (rules with
out of office reply). If you come from 1.0.x, also do the step under
[Stalwart 1.1.0](#stalwart-110). Then run the [setup command](#einrichtungsbefehl):
it turns off Stalwart's new setting `shareFreeBusy` (“availability only through the
calendars' shares”).

Stalwart 1.2 stores the **out of office reply** in a new script and does not carry over the old one:
an out of office that was on before the update keeps replying from the old script. Kontext reads
the subject, period and text from it and shows them as usual; the next time the
out of office or the rules are saved (also by the boss), Kontext moves them into Stalwart's new script
and deletes the old one. There is nothing to do.

For **Exchange and ActiveSync (beta)**, `deploy/Caddyfile` forwards the paths `/autodiscover`,
`/EWS`, `/mapi`, `/oab` and `/Microsoft-Server-ActiveSync` (case-insensitive, with
`flush_interval -1` for ActiveSync ping) to Stalwart. For Outlook to find the server automatically,
an SRV record `_autodiscover._tcp.<domain>` pointing to `$KONTEXT_DOMAIN` port 443 helps (or
an A/AAAA record `autodiscover.<domain>` pointing to the same server). After the update, reload Caddy
and turn on Exchange in Company admin if needed.

New: Stalwart's mail rules, junk lists, calendar settings and Exchange need their own permissions
in the default roles (`sysMailRule*`, `sysBlockedSender*`, `sysSafeSender*`,
`sysCalendarSettings*`, for admins `sysExchange*`). Of these, Kontext uses `sysCalendarSettingsGet`
and `sysCalendarSettingsUpdate` for the working hours in the settings, and `sysExchangeGet`
and `sysExchangeUpdate` for the Exchange switch (the [setup command](#einrichtungsbefehl)
checks both). If you update from a version before 1.2, start Stalwart once with
`STALWART_UPDATE_ROLE_PERMISSIONS=true` as under [Stalwart 1.1.0](#stalwart-110) and then run
the [setup command](#einrichtungsbefehl) again.

### Stalwart 1.1.1 { #stalwart-111 }

With Stalwart 1.1.1, **masked addresses** are available in every edition, even without an Enterprise license:
under *Settings → Masked addresses*, everyone creates their own addresses per website or shop
([Mail](mail.md#maskierte-adressen)). The *User* role already has the permissions for this; there is nothing
to set up. Raise `STALWART_VERSION=1.1.1` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.1.1`)
together with the new Kontext version; if you come from 1.0.x, also do the step under
[Stalwart 1.1.0](#stalwart-110). With an older Stalwart without a license, the masked addresses page
says that Stalwart 1.1.1 is needed.

### Stalwart 1.1.0 { #stalwart-110 }

Stalwart 1.1.0 brings **passkeys**: under *Settings → Password and security*, everyone creates
their passkeys, and “Sign in with a passkey” signs in without a password
([App, phone and account](app.md#profil-passwort-und-anmeldung-mit-code)). Stalwart keeps them
next to the password and checks them against its public address; that is Kontext's address
(`STALWART_PUBLIC_URL=https://<KONTEXT_DOMAIN>` in `compose.yaml`, `Environment=STALWART_PUBLIC_URL`
in `stalwart.container`). If a different address is set there, Stalwart rejects every passkey that
the browser signs on Kontext's page.

Raise `STALWART_VERSION=1.1.0` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.1.0`) together with the
new Kontext version. Kontext also keeps running with 1.0.3; then only the passkeys are missing.

A Stalwart that was set up before 1.1.0 keeps its default roles: the *User* role
lacks the `sysPasskey*` permissions, and the passkeys don't appear in the settings. The
[setup command](#einrichtungsbefehl) says so (“Hinweis: Die Standardrolle der Benutzer hat
keine Rechte für Passkeys”, i.e. the users' default role has no permissions for passkeys). Then start
Stalwart once with `STALWART_UPDATE_ROLE_PERMISSIONS=true` and remove the variable again afterwards:

```bash
docker compose -f deploy/compose.yaml stop stalwart
docker compose -f deploy/compose.yaml run -d --name stalwart-roles -e STALWART_UPDATE_ROLE_PERMISSIONS=true stalwart
docker logs -f stalwart-roles    # until Stalwart is running, then Ctrl+C
docker rm -f stalwart-roles && docker compose -f deploy/compose.yaml up -d stalwart
```

With Quadlet, add the line `Environment=STALWART_UPDATE_ROLE_PERMISSIONS=true` to `stalwart.container`,
run `systemctl daemon-reload && systemctl restart stalwart`, delete the line again and
reload and restart once more.

From 1.1.0 on, Stalwart also sends replies to invitations for appointments that Kontext added to the
calendar from a mail, when you accept in the calendar ([Architecture,
invitations](architecture.md#einladungen)).

### Stalwart 1.0.3 { #stalwart-103 }

Stalwart 1.0.3 no longer knows *First-party* clients: a registered client only gets
the scopes it requests and that it allows. For this, Kontext requests the
scope `urn:stalwart:oauth:scope:full` from this version on. The client `kontext` therefore needs the scope **Full**,
otherwise Stalwart rejects every new sign-in. The
[setup command](#einrichtungsbefehl) adds it: run it once after updating Kontext and Stalwart.
By hand, it is under *Management → Directory → OAuth Clients* (as superuser) or
with the helper from [Set up a VPS, step 10](vps.md#10-stalwart-ohne-oberflache-einrichten):

```bash
/root/stalwart-api.sh '[["x:OAuthClient/get",{"ids":null,"properties":["clientId","scopes"]},"0"]]'
/root/stalwart-api.sh '[["x:OAuthClient/set",{"update":{"<id von kontext>":{"scopes/full":true}}},"0"]]'
```

Kontext and Stalwart go together in this update; with Compose, raise `KONTEXT_VERSION` and
`STALWART_VERSION=1.0.3` in `deploy/.env` together: Stalwart 1.0.3
with a Kontext up to 0.1.22 no longer lets anyone sign in anew, because the old Kontext does not request the scope.
Everyone signs in once again: Stalwart discards grants from the time as a
*First-party* client as soon as Kontext renews the token (`invalid_grant`,
`crates/http/src/auth/oauth/token.rs`); Kontext then ends the session and shows the
sign-in. Started once with the
environment variable `STALWART_UPDATE_ROLE_PERMISSIONS=true`, Stalwart adds to the
default roles the permissions that have been added since 1.0.0 (for example encryption in the
administration); afterwards remove the variable again. Kontext only needs this for the
[storage key](#speicher-verschlusseln), if the setup command points it out.

### Upgrading Stalwart 0.16 to 1.0 { #stalwart-016-auf-10-heben }

Kontext from this version on needs Stalwart 1.0. Stalwart 1.0 stores its data differently and
does not open the 0.16 database (`The data store was created by a Stalwart version prior to
1.0 and cannot be opened by this version`): a `git pull` with `up -d` alone leaves Stalwart unable
to start, but no data is lost in the process. Stalwart's
migration tool [`stalwart-migrate`](https://github.com/stalwartlabs/stalwart-migrate) copies the data into
a new, empty database; it only reads the old one. In detail:
[Stalwart's guide](https://stalw.art/docs/migration/upgrade-0-16/).

Use `stalwart-migrate` **version 1.0.4 or later**: 1.0.0 to 1.0.3 abort `run --final` during the
check as soon as there are contacts (`contactCard … differs in the target: vcard`, for every vCard
whose `N` has empty fields at the end; that is how 0.16 stores them). The old database stays
untouched; starting Stalwart 0.16 again is enough.

1. Make a **backup** ([Backups](#5-backups)) and check that Stalwart 0.16.27 is running (raise earlier 0.16
   versions to 0.16.27 first). Kontext and Stalwart stay on the old version for now.
2. With the Docker image `stalwartlabs/stalwart-migrate:1.0.4` (Stalwart's network, volumes and environment,
   new volumes for the 1.0 data and the migration state), first run `prepare`. It
   asks about whatever cannot be translated automatically, among other things the client address behind
   Caddy: *X-Forwarded-For* with a proxy, as in [step 5](#3-stalwart-einrichten).
3. Stop Stalwart, run `run --final` and read the report.
4. Put the new data volume in place of Stalwart's, `git pull` (Kontext and Stalwart 1.0.1),
   start.
5. In Stalwart 1.0, register Kontext as an OAuth client and allow directory queries
   ([steps 12 and 13](#3-stalwart-einrichten)).
6. Everyone signs in once again: Stalwart's tokens don't move over, Kontext withdraws the
   rejected sessions. Mail programs with a password keep working; CalDAV and CardDAV
   reload calendars and contacts once, and Stalwart rebuilds the full-text search in the background.
   Kontext up to 0.1.16 only passes the rejection on: the app keeps trying with the old token
   until Stalwart blocks the person's address for a day (the app only shows
   “Something went wrong”, see [Troubleshooting](#fehlersuche)). In that case, delete the
   old tokens before starting Kontext:
   `… exec kontext bun -e 'import {Database} from "bun:sqlite"; new Database("/data/kontext.db").run("delete from stalwart_grant")'`
   (`docker compose -f deploy/compose.yaml` or `podman` for `…`).

**With Quadlet** it looked like this on one server (volumes `stalwart-config` and `stalwart-data`,
network `kontext`). Take the values of the two `Environment=` lines from `stalwart.container`:

```bash
mig() { podman run --rm --network kontext \
  -e STALWART_HOSTNAME=mail.firma.de -e STALWART_PUBLIC_URL=https://kontext.firma.de \
  -v stalwart-config:/etc/stalwart:ro -v stalwart-data:/var/lib/stalwart \
  -v stalwart-v1-config:/etc/stalwart-v1 -v stalwart-v1-data:/var/lib/stalwart-v1 \
  -v stalwart-migrate-state:/var/lib/stalwart-migrate \
  docker.io/stalwartlabs/stalwart-migrate:1.0.4 "$@" \
  --source /etc/stalwart/config.json --state /var/lib/stalwart-migrate; }
V=/var/lib/containers/storage/volumes
for v in stalwart-v1-config stalwart-v1-data stalwart-migrate-state; do podman volume create $v; done
# In the 1.0 container, the new database later lives under /var/lib/stalwart again
echo '{"@type":"RocksDb","path":"/var/lib/stalwart/"}' > $V/stalwart-v1-config/_data/config.json
chown -R 2000:2000 $V/stalwart-v1-config/_data $V/stalwart-v1-data/_data
mig prepare --non-interactive      # writes answers.toml with the open questions
nano $V/stalwart-migrate-state/_data/answers.toml   # uncomment the tables (recommendations)
T="--target /etc/stalwart-v1/config.json --target-path-map /var/lib/stalwart=/var/lib/stalwart-v1"
mig prepare --non-interactive      # “Every question has an answer”
mig run $T && mig verify --full $T # trial run on the running server, without downtime
systemctl start kontext-backup
systemctl stop schreibzeug kontext stalwart
mig run --final --yes $T           # must end with “verify: … 0 mismatches”
# Keep the 0.16 data (rollback), put the 1.0 data in its place
for v in config data; do
  podman volume create stalwart-016-$v
  cp -a $V/stalwart-$v/_data/. $V/stalwart-016-$v/_data/
  rm -rf $V/stalwart-$v/_data/*
  cp -a $V/stalwart-v1-$v/_data/. $V/stalwart-$v/_data/
done
```

Then raise the images in `/etc/containers/systemd/` as under [Updates](#6-updates), `systemctl
daemon-reload`, `systemctl start stalwart`, steps 5 and 6 above, then start Kontext and
Schreibzeug. `stalwart-v1-*` are no longer needed afterwards; `stalwart-016-*` and
`stalwart-migrate-state` (for `rollback --forward-state`) stay until 1.0 has been running for a while.

Only delete the old volume once 1.0 has been running for a while: if necessary, `stalwart-migrate rollback` copies the
data back to 0.16.

Kontext and Schreibzeug have separate images and versions (`KONTEXT_VERSION`,
`SCHREIBZEUG_VERSION`); at startup, Kontext only checks whether Schreibzeug answers, and otherwise writes
a warning to the log.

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
| `STALWART_ADMIN_KEY` | empty | API key for [Company admin](#firmenverwaltung-einschalten) |
| `STALWART_BLOB_KEY` | empty | key with which Stalwart encrypts mail and files (`openssl rand -base64 32`); once set, never change it ([Encrypt storage](#speicher-verschlusseln)) |
| `KONTEXT_VERSION` | – | required: version of the `tristanteu/kontext` image |
| `STALWART_VERSION` | – | required: version of the `stalwartlabs/stalwart` image (without “v”), raised together with `KONTEXT_VERSION` |
| `COMPOSE_PROFILES` | – | `https` (Caddy on ports 80 and 443 with its certificates) or `proxy` ([behind a reverse proxy](#hinter-einem-reverse-proxy)), plus `calls` (LiveKit, LiveKit SIP, Redis) and `documents` (Schreibzeug) |
| `KONTEXT_TRUSTED_PROXIES` | empty | only with `proxy`: the reverse proxy in front, as Caddy sees it (address or network, several in quotes); only from there does Caddy take the client's address. Empty, as with `https`: nobody |
| `KONTEXT_HTTP_PORT` | `8081` | with `proxy`: Caddy's port on `127.0.0.1` |
| `LIVEKIT_SECRET` | empty | secret for LiveKit and LiveKit SIP; empty: no calls |
| `SCHREIBZEUG_URL` | empty | address of Documents; empty: no module |
| `SCHREIBZEUG_CLIENT_SECRET` | empty | secret with which Schreibzeug signs in to Kontext |
| `SCHREIBZEUG_VERSION` | `latest` | version of the `tristanteu/schreibzeug` image |
| `PLACES_URL` | Photon by komoot | place suggestions; empty: off ([Place suggestions](#ortsvorschlage)) |
| `AGENTS_ENABLED` | empty | `false` switches off [AI agents](#ki-agenten) over MCP for everyone, `true` keeps them allowed; empty: Company admin decides |
| `AI_PROVIDER`, `AI_URL`, `AI_API_KEY` | empty | the access to a language model for assistant and spam filter, [set for the whole server](#ki-vorgeben); empty: Company admin decides |
| `ASSISTANT_ENABLED`, `ASSISTANT_MODEL` | empty | `false` switches off the assistant in the chat, `true` switches it on; its model with the access set here; empty: Company admin decides |
| `SPAM_AI_ENABLED`, `SPAM_AI_MODEL` | empty | the same for the [AI spam filter](#ki-spamfilter) |
| `RESTIC_REPOSITORY`, `RESTIC_PASSWORD` | – | target and password of the [backups](#5-backups) |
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
| `AGENTS_ENABLED` | empty | `false` switches off [AI agents](#ki-agenten) over MCP for everyone, `true` keeps them allowed; empty: Company admin decides |
| `AI_PROVIDER`, `AI_URL`, `AI_API_KEY` | empty | the access to a language model for assistant and spam filter, [set for the whole server](#ki-vorgeben); empty: Company admin decides |
| `ASSISTANT_ENABLED`, `ASSISTANT_MODEL` | empty | `false` switches off the assistant in the chat, `true` switches it on; its model with the access set here; empty: Company admin decides |
| `SPAM_AI_ENABLED`, `SPAM_AI_MODEL` | empty | the same for the [AI spam filter](#ki-spamfilter) |
| `STATIC_DIR` | empty | the built app; if set, the server serves it as well |
| `NODE_ENV` | – | `production` in the image; otherwise the server uses development values (a fixed secret, admin and LiveKit from `dev/config.ts`) |

Only for tests: `MAIL_SYNC_ALLOW_PLAIN`, `UNSUBSCRIBE_ANY_TARGET`, `CALENDAR_SUBSCRIBE_ANY_TARGET`, `PUSH_ANY_ENDPOINT`,
`SNOOZE_TICK_MS`, `REMINDER_TICK_MS`, `RULE_TASK_TICK_MS`, `M365_LOGIN_URL` and `GRAPH_URL`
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
  the allowed IPs ([Set up Stalwart](#3-stalwart-einrichten), step 6), Stalwart blocks
  it after 100 failed attempts a day. Add the entry and delete the block: Stalwart keeps
  it as `BlockedIp` (via the API `x:BlockedIp/get`, then `x:BlockedIp/set` with `destroy`;
  helper in [Set up a VPS, step 10](vps.md#10-stalwart-ohne-oberflache-einrichten)). With
  a block duration (step 7) it expires on its own. If Kontext's log says `Stalwart lehnt
  die Anmeldung für Kontext ab` (Stalwart rejects the sign-in for Kontext), the OAuth client `kontext` or its scope `full` is missing
  (step 12, [Stalwart 1.0.3](#stalwart-103)); if `invalid_scope` appears with it, it's the scope.
- **For one person, the app only shows “Something went wrong”:** Stalwart has blocked this
  person's address (`Banned due to authentication errors … remoteIp = <ihre Adresse>` in Stalwart's
  log), for example because Kontext up to 0.1.16 kept sending old tokens after the move to Stalwart 1.0.
  Delete the block with `x:BlockedIp/set` and `destroy`, and then trigger the action
  `ReloadBlockedIps` (`x:Action/set` with `{"@type":"ReloadBlockedIps"}`). Without it, Stalwart 1.0
  keeps the block in memory and keeps answering with 403, even though it is no longer
  in the list.
- **No certificate, the browser warns:** Caddy fetches the certificates at startup
  (`logs caddy`). The A records must point to the server beforehand and, with Cloudflare, must
  not go through the proxy (see [Server and DNS](#1-server-und-dns)); ports 80 and 443 must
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
  doesn't buffer. It doesn't work through the Cloudflare proxy (see [Server and DNS](#1-server-und-dns));
  a proxy of your own in front of Caddy must pass `/api/live` and `/jmap/eventsource` through unbuffered and
  uncompressed, as `deploy/Caddyfile` itself does ([Behind an existing reverse proxy](#hinter-einem-reverse-proxy)).
- **Behind a reverse proxy, one person's failed sign-ins lock out everyone, or Stalwart bans nobody:**
  `KONTEXT_TRUSTED_PROXIES` is missing or doesn't contain the address Traefik comes from
  ([Behind an existing reverse proxy](#hinter-einem-reverse-proxy)).
- **Calls without sound or video:** TCP 7881 and UDP 7882 open, behind NAT set `node_ip`
  ([Calls](#anrufe)).
- **The phone box doesn't register with the phone system:** see [Telephony](#telefonie), “If the
  box does not register with the phone system”; a box before v0.1.4 can't do it.
- **“Control isn’t set up on the server” under Backup:** the systemd units are
  not installed or not running ([Backups](#5-backups)).
- **Additional mailboxes are missing in the settings, invitations have no buttons:**
  `STALWART_ADMIN_KEY` is missing ([Turn on Company admin](#firmenverwaltung-einschalten)).
  If only Company admin is missing, your own account in Stalwart doesn't have the role
  `Firmenverwaltung (Kontext)` yet (step 4 there).
