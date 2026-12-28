---
description: >-
  Install Kontext on your own server: DNS, Docker Compose or Podman Quadlet, setting up Stalwart,
  the boss's account, disk and storage encryption.
---

# Installation

One server per customer. It needs Docker (or Podman), a static IPv4 address and a domain.
For ten users, a small VPS is enough (2 vCPU, 4 GB RAM, 80 GB SSD).

There are two ways:

- **Docker Compose:** this page. Secure a new VPS first, [steps 1–5 there](vps.md); the [firewall](vps.md#8-firewall) there is written for Podman.
- **A fresh VPS with Podman and Quadlet:** [Setting up a VPS](vps.md) is a complete guide of its own and
  sends you here only for single steps. Don't install Docker there.

No server of your own or no IT of your own? See [Hosted or with a partner](hosted.md).

## 1. Server and DNS { #1-server-und-dns }

Check first: the provider must not block port 25, and you must be able to set the reverse DNS record (PTR)
of the IP.

| Record  | Name                             | Value                                                               |
| ------- | -------------------------------- | ------------------------------------------------------------------- |
| A       | `mail.firma.de`                  | IP of the server                                                    |
| A       | `kontext.firma.de`             | IP of the server                                                    |
| A       | `dokumente.firma.de`             | IP of the server (only with [Documents](installation-modules.md#dokumente))                |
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

In `nano`, set in `deploy/.env`:

1. **Names:** replace the example domains with your own.
2. **Secrets:** replace all `change-me` placeholders: Kontext does not start with them, `backup.sh` does
   not back up. For `KONTEXT_SECRET`, use a long random string (`openssl rand -base64 48`); it signs the
   sessions and encrypts the Stalwart tokens.
3. **`STALWART_ADMIN_KEY`:** leave empty for now; it is added in [step 3](#3-stalwart-einrichten).
4. **`STALWART_BLOB_KEY`** (`openssl rand -base64 32`): encrypts the storage; keep it in your password
   manager ([Encrypting and compressing storage](#speicher-verschlusseln)).
5. **Calls in the chat:** set `LIVEKIT_SECRET` and open **TCP 7881 and UDP 7882** in the firewall
   ([Calls](installation-modules.md#anrufe)).

With `https` in `COMPOSE_PROFILES` (as in `.env.example`), Caddy takes ports 80 and 443 and gets the
certificate for `KONTEXT_DOMAIN` by itself.

- Another reverse proxy already has these ports:
  [Behind an existing reverse proxy](installation-reference.md#hinter-einem-reverse-proxy).
- Podman: the Quadlet files are in `deploy/quadlet/` (copy them to `/etc/containers/systemd/`,
  `systemctl daemon-reload`). Domain and addresses are written in each file itself, and each service gets
  only its own settings (`kontext.env`, `livekit.env` … with `chmod 600`), none of them `deploy/.env`.
  Step by step: [VPS, step 9](vps.md#9-kontext-mit-quadlet-starten).
- All settings: [Settings at a glance](installation-reference.md#einstellungen-im-uberblick).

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

!!! danger "Stalwart can switch the domain's mail over immediately"
    With DNS management, Stalwart itself publishes the records that are checked under *Publish DNS
    records* – after the initial setup with a token, that includes **MX, SPF and DMARC `p=reject`**. If
    the domain's mail still runs elsewhere, it is switched over immediately. So do the initial setup
    without DNS (`Manual`), and until the migration check only *DKIM*
    ([without the interface](vps.md#10-stalwart-ohne-oberflache-einrichten)).

1. Create the **domain** `firma.de`, generate a DKIM key and put it into DNS as a TXT record.
2. **TLS** for `mail.firma.de` via ACME, so it has a valid certificate on 465 and 993.
    - Easiest is DNS-01 with an API token of the DNS provider (Cloudflare, Hetzner, INWX, IONOS, netcup and
      others, or RFC 2136), because port 443 belongs to Caddy.
    - [Behind a reverse proxy](installation-reference.md#hinter-einem-reverse-proxy), HTTP-01 works too: the
      proxy hands `http://mail.firma.de/.well-known/acme-challenge/` to Stalwart's port 8080 (the route
      `mail-acme` in the example there, with Traefik's `allowACMEByPass`), and the ACME provider in Stalwart
      gets the challenge type *HTTP-01* (`challengeType`; Stalwart answers it on that port,
      `crates/http/src/request.rs`).
3. Create **port 587** (submission with STARTTLS) under *Network → Listeners*: Stalwart's
   default has only 465, many mail programs use 587.
4. **Run the [setup command](#einrichtungsbefehl)** – required, not optional: it registers
   Kontext as an OAuth client (step 12), allows directory queries (step 13), makes
   availability visible only through calendar sharing, and creates the
   role, account and API key for [Company admin](installation-company-admin.md#firmenverwaltung-einschalten).
   Enter the key as `STALWART_ADMIN_KEY`, restart Kontext, then set up [the boss's account](#chef-konto).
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
    Caddy answers (see [Invitations](architecture-calendar.md#einladungen)). The buttons in Kontext's
    invitations need Company admin (`STALWART_ADMIN_KEY`).
11. In the SMTP authentication settings (`x:MtaStageAuth`, `saslMechanisms`), delete the second rule,
    which offers `oauthbearer` and `xoauth2` on 587 **without TLS**, so that only
    `local_port != 25 && is_tls` → `[plain, login, oauthbearer, xoauth2]` remains. Otherwise a
    token would travel in plain text if someone strips STARTTLS from the connection. Kontext
    itself sends via JMAP, not via SMTP.
12. **Kontext as an OAuth client** – required, otherwise nobody can sign in. Done by step 4; only by hand: under *Management → Directory → OAuth
    Clients*, create a client with the *Client ID* `kontext`, the *Redirect URI*
    `https://kontext.invalid/oauth` (never called) and the scope **Full** (`full`),
    without a secret. Stalwart 1.0 accepts only clients it knows, and gives a token only the scopes the
    client allows; `full` gives Kontext's token all rights of the account that the settings and
    Company admin need (see [Sign-in](architecture-sign-in.md#anmeldung)). Only a superuser may set the scope
    `full`. If the entry is missing, Kontext writes `Stalwart
    lehnt die Anmeldung für Kontext ab (Unknown client id)` to the log on sign-in; if the scope is missing, `… ab
    (invalid_scope)`.
13. **Allow directory queries** – done by step 4; only by hand under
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
- the **role** `Kontext-Server` with the rights from [Turning on Company
  admin](installation-company-admin.md#firmenverwaltung-einschalten) exists (it inherits *User*), plus the **account**
  `kontext-server@firma.de` with this role and a random password, and an
  **API key** for this account;
- the **storage is encrypted and compressed** ([Encrypting and compressing
  storage](#speicher-verschlusseln)).

It prints the new key once, as the line `STALWART_ADMIN_KEY=API_…`: enter it in `deploy/.env`
(with Quadlet in `deploy/kontext.env`) and restart Kontext
(`docker compose -f deploy/compose.yaml up -d`, with Quadlet `systemctl restart kontext`).

On an existing `Kontext-Server` role, the command adds missing rights and removes only these
obsolete rights if granted directly: `sysEnterpriseUpdate`, `sysCalendarAlarmGet`,
`sysCalendarAlarmUpdate`, `sysCalendarSchedulingGet`, `sysCalendarSchedulingUpdate` and
`actionInvalidateCaches`. It lists the rights it removed under “entfernt”. Other rights you
added and inherited roles stay in place.

The command reuses the existing account and key. If the key is lost, delete it
in Stalwart on the account `kontext-server@` and run the command again. If
Stalwart has several domains, `--domain firma.de` picks the one for the account the first time; after that
it sticks to the account's domain. Without a terminal (for example in
a script), it takes the credentials from the environment variable `STALWART_ADMIN` (`name:passwort`).
What exactly it does is in `server/stalwart-setup.ts`. If Stalwart is older than this Kontext version
needs, Stalwart refuses rights it does not know yet and the command says so: first raise
`STALWART_VERSION` to the version from `deploy/.env.example` ([Updates](installation-updates.md#6-updates)), then run it again.

Stalwart lets the admin pass on only rights it has itself. If Stalwart was updated from a
version before 1.0.2, its admin role lacks the rights for encryption
(`sysEncryption…`, `sysExternalPublicKey…`). The command then sets up everything else and leaves out
only the rights for [encryption by Stalwart](encryption.md#verschlusseln-durch-stalwart);
a notice says so. To use it, give the admin role these rights as Stalwart's
[changelog for 1.0.2](https://github.com/stalwartlabs/stalwart/blob/main/CHANGELOG.md) describes,
and run the command again.

### The boss's account { #chef-konto }

After the setup command, with `STALWART_ADMIN_KEY` entered and Kontext restarted:

1. In Stalwart's admin interface, create the boss's account.
2. Sign in to Kontext at `https://kontext.firma.de` with it once and open *Settings*: Kontext then creates
   the role `Firmenverwaltung (Kontext)`.
3. In Stalwart, give the account this role **in addition to User**.
4. Reload Kontext: *Settings → Company* appears. There the boss creates the employees and shared mailboxes,
   and can pass the role on to further people.

On a phone, choose “Add to Home Screen” in the browser: Kontext then starts like an app and stays signed
in.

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
with `STALWART_UPDATE_ROLE_PERMISSIONS=true` ([Stalwart 1.0.3](installation-updates.md#stalwart-103)) and run the command
again; if the rewrite did not happen, run it with `--recode`, which starts it even without changed
settings. What exactly the command
does is in `server/stalwart-storage.ts`.

## 5. Backups { #5-backups }

Set up the nightly backup before people work with the server: [Backups and
restore](installation-backups.md). New versions come only when you raise them:
[Updates](installation-updates.md).

## Everything else { #weitere-themen }

### Optional features

- [Calls](installation-modules.md#anrufe){ #anrufe }
- [Telephony](installation-modules.md#telefonie){ #telefonie }
- [Documents](installation-modules.md#dokumente){ #dokumente }
- [Location suggestions](installation-modules.md#ortsvorschlage){ #ortsvorschlage }
- [Sender logos](installation-modules.md#absender-logos){ #absender-logos }
- [AI agents](installation-modules.md#ki-agenten){ #ki-agenten }

### Company admin

- [Turning on Company admin](installation-company-admin.md#firmenverwaltung-einschalten){ #firmenverwaltung-einschalten }
- [Migration](installation-company-admin.md#umzug){ #umzug }
- [Phone with the authenticator app lost](installation-company-admin.md#wenn-jemand-sein-handy-mit-der-authenticator-app-verliert){ #wenn-jemand-sein-handy-mit-der-authenticator-app-verliert }
- [Nobody gets past the required second step](installation-company-admin.md#zweite-stufe-notausgang){ #zweite-stufe-notausgang }

### Stalwart Enterprise

- [Stalwart Enterprise (optional)](installation-enterprise.md#stalwart-enterprise){ #stalwart-enterprise }
- [Server health](installation-enterprise.md#serverzustand){ #serverzustand }
- [AI spam filter](installation-enterprise.md#ki-spamfilter){ #ki-spamfilter }
- [Sign-in with Microsoft Entra ID](installation-enterprise.md#sso-entra-id){ #sso-entra-id }

### Operation

- [Restore](installation-backups.md#wiederherstellen){ #wiederherstellen }
- [Updates](installation-updates.md#6-updates){ #6-updates }
    - [Stalwart 1.3.2](installation-updates.md#stalwart-132){ #stalwart-132 }
    - [Stalwart 1.3.1](installation-updates.md#stalwart-131){ #stalwart-131 }
    - [Stalwart 1.2.4](installation-updates.md#stalwart-124){ #stalwart-124 }
    - [Stalwart 1.2.3](installation-updates.md#stalwart-123){ #stalwart-123 }
    - [Stalwart 1.2.2](installation-updates.md#stalwart-122){ #stalwart-122 }
    - [Stalwart 1.2.1](installation-updates.md#stalwart-121){ #stalwart-121 }
    - [Stalwart 1.1.1](installation-updates.md#stalwart-111){ #stalwart-111 }
    - [Stalwart 1.1.0](installation-updates.md#stalwart-110){ #stalwart-110 }
    - [Stalwart 1.0.3](installation-updates.md#stalwart-103){ #stalwart-103 }
    - [Upgrading Stalwart 0.16 to 1.0](installation-updates.md#stalwart-016-auf-10-heben){ #stalwart-016-auf-10-heben }

### Reference

- [Settings at a glance](installation-reference.md#einstellungen-im-uberblick){ #einstellungen-im-uberblick }
    - [`deploy/.env` (Compose)](installation-reference.md#deployenv-compose){ #deployenv-compose }
    - [The Kontext server](installation-reference.md#der-kontext-server){ #der-kontext-server }
- [Hardening](installation-reference.md#hartung){ #hartung }
- [Blocklists](installation-reference.md#sperrlisten){ #sperrlisten }
- [Behind an existing reverse proxy](installation-reference.md#hinter-einem-reverse-proxy){ #hinter-einem-reverse-proxy }
- [Troubleshooting](installation-reference.md#fehlersuche){ #fehlersuche }
