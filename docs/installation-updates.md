---
description: >-
  Update Kontext and Stalwart with Compose or Quadlet, with the extra steps per Stalwart version.
---

# Updates { #6-updates }

!!! danger "First: add `https` to `COMPOSE_PROFILES` (Compose, updating from 0.1.48 or earlier)"
    Caddy now starts only with the profile `https`. `deploy/.env` made from an earlier
    `.env.example` says `COMPOSE_PROFILES=calls,documents`; **without `https` in it, Kontext is no longer
    reachable after the update.** Before `up -d`, add it in front of your profiles, e.g.
    `COMPOSE_PROFILES=https,calls,documents`. Behind a reverse proxy, `proxy` instead
    ([Behind an existing reverse proxy](installation-reference.md#hinter-einem-reverse-proxy)). Quadlet is not affected.

What changed in each version and which versions need an extra step is in the
[changelog](https://github.com/Speicherstadt/kontext/blob/main/CHANGELOG.md). Make a backup first
(`systemctl start kontext-backup.service` or “Back up now” in Company admin). Before a Stalwart update to a
new major version, also read Stalwart's `UPGRADING` notes.

## With Compose { #update-compose }

```bash
cd /opt/kontext && git pull
git diff ORIG_HEAD -- deploy/    # what changed in deploy/: .env.example, compose.yaml, Caddyfile, units
nano deploy/.env                 # set KONTEXT_VERSION to the new version; copy new lines from .env.example
docker compose -f deploy/compose.yaml pull && docker compose -f deploy/compose.yaml up -d
```

Then, **after every update**, run the [setup command](installation.md#einrichtungsbefehl): it adds missing
rights and removes obsolete ones from `Kontext-Server`.

```bash
docker compose -f deploy/compose.yaml exec kontext bun server/setup-stalwart.ts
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

## With Quadlet { #update-quadlet }

The files under `/etc/containers/systemd/` are copies from `deploy/quadlet/`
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

Then, **after every update**, run the [setup command](installation.md#einrichtungsbefehl):

```bash
podman exec -it kontext bun server/setup-stalwart.ts
```

## Versions and volumes { #versionen }

The images don't update themselves (not with Podman auto-update either): a new one only arrives
when you raise the version. Exceptions that stay on `latest` until you enter a version:
Schreibzeug with Compose without `SCHREIBZEUG_VERSION`, and the phone box (see
[Telephony](installation-modules.md#telefonie)).

Since 0.1.3, the Kontext server no longer runs as root but as the user `bun`. A volume from
an older version still belongs to root; hand it over once (`--cap-add CHOWN`, because the container
otherwise has no capabilities, see [Hardening](installation-reference.md#hartung)), then start:

```bash
docker compose -f deploy/compose.yaml run --rm --user root --cap-add CHOWN --entrypoint chown kontext -R bun:bun /data
docker compose -f deploy/compose.yaml up -d
```

## Stalwart 1.3.2 { #stalwart-132 }

Raise `STALWART_VERSION=1.3.2` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.3.2`) together with the
new Kontext version, not before: with an older one, the event editor shows busy colleagues as free as
soon as one person invited does not show their availability. Stalwart has withdrawn 1.3.0 and 1.3.1, so
servers on either should move to 1.3.2; from an older version, go straight to
1.3.2 and also follow the sections below for every version you skip (from 1.2.4 only
[Stalwart 1.3.1](#stalwart-131)).

- **Spam filter rules:** Stalwart 1.3.2 checks links rewritten by services such as Microsoft Defender Safe
  Links by their original destination. On existing servers this needs the rules in version 3.0.8 or
  later; update them as under [Stalwart 1.2.2](#stalwart-122).
- **Own `enableSpamFilter`:** If you changed this setting in Stalwart, exclude signed-in senders there
  (`is_empty(authenticated_as)`, the default); 1.3.2 no longer skips them by itself.

## Stalwart 1.3.1 { #stalwart-131 }

Stalwart has withdrawn 1.3.1; raise to [1.3.2](#stalwart-132) instead. Coming from 1.2, run the
[setup command](installation.md#einrichtungsbefehl) once more after the update. Kontext needs nothing
else from 1.3; with an older Kontext version, a sign-in refused because the OAuth client is missing
only logs “unavailable”, without the hint to run the setup command.

- **Default roles (optional):** Stalwart 1.3 adds rights for its booking pages, polls and video
  providers (`sysBooking*`, `sysPoll*`, `sysVideoProvider*` and others). Kontext does not use them; only
  Stalwart's own default roles lack them on a server set up before 1.3. To add them there, start
  Stalwart once with `STALWART_UPDATE_ROLE_PERMISSIONS=true` as under [Stalwart 1.1.0](#stalwart-110)
  and remove the variable again afterwards.
- **Booking pages and polls:** Stalwart's public pages for them (`/book`, `/poll`, `/video`) are not
  routed by Caddy, so they are not reachable from outside; Kontext's own `/rsvp` page stays as it is.
  The setup command turns both off until Kontext supports them ([Setup command](installation.md#einrichtungsbefehl)).
- **Calendar items from Outlook** (Exchange, ActiveSync) now keep their HTML description instead of
  being flattened to text.
- Stalwart's *WebUI* 2.3.0 is not needed by Kontext.

## Stalwart 1.2.4 { #stalwart-124 }

Raise `STALWART_VERSION=1.2.4` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.2.4`) together with the
new Kontext version, not before: Stalwart 1.2.4 moves the company logo (Enterprise) from its
*Enterprise* settings to the new *Branding* settings, and only this Kontext version reads it there.

1. **Default roles:** On a server set up before 1.2.4, Stalwart's admin role lacks the new rights
   `sysBrandingGet` and `sysBrandingUpdate` (and `sysMessagingGateway*`, which Kontext does not use).
   Start Stalwart once with `STALWART_UPDATE_ROLE_PERMISSIONS=true` as under
   [Stalwart 1.1.0](#stalwart-110) and remove the variable again afterwards.
2. Run the [setup command](installation.md#einrichtungsbefehl): it gives the role `Kontext-Server` the two rights. If
   step 1 is missing, it says so (“Hinweis: Stalwarts Admin-Rolle fehlen die Rechte für das
   Firmenlogo”, i.e. the admin role lacks the rights for the company logo) and sets up everything else.

On its first start, Stalwart 1.2.4 moves an existing logo by itself and changes this:

- A logo larger than 256 KB is dropped: its mails carry Stalwart's own logo until you upload a smaller one
  under *Company logo*.
- Your own HTML templates for its calendar mails are deleted; Stalwart no longer supports them. The mails
  then use Stalwart's built-in templates with the logo, and Company admin no longer offers templates.
- A logo is now PNG, JPEG, WebP or SVG up to 256 KB (before 1 MB, also GIF and ICO). A smaller GIF or ICO
  logo already stored stays, but Stalwart no longer shows an ICO logo in its mails: upload it again as PNG.

Stalwart's changelog also asks for its own web interface (*WebUI*) 2.2.0, which shows the new
branding settings. Kontext does not need it. Stalwart fetches new versions of it by itself
(`autoUpdateInterval`, 90 days by default); to get it at once, run the action `UpdateApps` in
Stalwart.

## Stalwart 1.2.3 { #stalwart-123 }

Raise `STALWART_VERSION=1.2.3` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.2.3`) together with the
new Kontext version, not before: Stalwart 1.2.3 renames the setting for how long deleted mails are kept
(*Backup* in Company admin) from `archiveDeletedItemsFor` to `archiveDeletedEmailsFor`, and only this
Kontext version uses the new name. Stalwart keeps the stored value; there is nothing else to do.

## Stalwart 1.2.2 { #stalwart-122 }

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

## Stalwart 1.2.1 { #stalwart-121 }

Raise `STALWART_VERSION=1.2.1` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.2.1`) together with the
new Kontext version; this Kontext version needs Stalwart 1.2 (rules with
out of office reply). If you come from 1.0.x, also do the step under
[Stalwart 1.1.0](#stalwart-110). Then run the [setup command](installation.md#einrichtungsbefehl):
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
and `sysExchangeUpdate` for the Exchange switch (the [setup command](installation.md#einrichtungsbefehl)
checks both). If you update from a version before 1.2, start Stalwart once with
`STALWART_UPDATE_ROLE_PERMISSIONS=true` as under [Stalwart 1.1.0](#stalwart-110) and then run
the [setup command](installation.md#einrichtungsbefehl) again.

## Stalwart 1.1.1 { #stalwart-111 }

With Stalwart 1.1.1, **masked addresses** are available in every edition, even without an Enterprise license:
under *Settings → Masked addresses*, everyone creates their own addresses per website or shop
([Mail](mail-addresses.md#maskierte-adressen)). The *User* role already has the permissions for this; there is nothing
to set up. Raise `STALWART_VERSION=1.1.1` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.1.1`)
together with the new Kontext version; if you come from 1.0.x, also do the step under
[Stalwart 1.1.0](#stalwart-110). With an older Stalwart without a license, the masked addresses page
says that Stalwart 1.1.1 is needed.

## Stalwart 1.1.0 { #stalwart-110 }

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
[setup command](installation.md#einrichtungsbefehl) says so (“Hinweis: Die Standardrolle der Benutzer hat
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
invitations](architecture-calendar.md#einladungen)).

## Stalwart 1.0.3 { #stalwart-103 }

Stalwart 1.0.3 no longer knows *First-party* clients: a registered client only gets
the scopes it requests and that it allows. For this, Kontext requests the
scope `urn:stalwart:oauth:scope:full` from this version on. The client `kontext` therefore needs the scope **Full**,
otherwise Stalwart rejects every new sign-in. The
[setup command](installation.md#einrichtungsbefehl) adds it: run it once after updating Kontext and Stalwart.
By hand, it is under *Management → Directory → OAuth Clients* (as superuser) or
with the helper from [Set up a VPS, step 10](vps.md#10-stalwart-ohne-oberflache-einrichten):

```bash
/root/stalwart-api.sh '[["x:OAuthClient/get",{"ids":null,"properties":["clientId","scopes"]},"0"]]'
/root/stalwart-api.sh '[["x:OAuthClient/set",{"update":{"<id von kontext>":{"scopes/full":true}}},"0"]]'
```

- **Update together:** with Compose, raise `KONTEXT_VERSION` and `STALWART_VERSION=1.0.3` in `deploy/.env`
  at the same time. With a Kontext up to 0.1.22, Stalwart 1.0.3 no longer lets anyone sign in anew, because
  the old Kontext does not request the scope.
- **Everyone signs in once again:** Stalwart discards grants from the time as a *First-party* client as soon
  as Kontext renews the token (`invalid_grant`, `crates/http/src/auth/oauth/token.rs`); Kontext then ends
  the session and shows the sign-in.
- **Default roles:** started once with the environment variable `STALWART_UPDATE_ROLE_PERMISSIONS=true`,
  Stalwart adds the permissions that have been added since 1.0.0 (for example encryption in the
  administration); afterwards remove the variable again. Kontext only needs this for the
  [storage key](installation.md#speicher-verschlusseln), if the setup command points it out.

## Upgrading Stalwart 0.16 to 1.0 { #stalwart-016-auf-10-heben }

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

1. Make a **backup** ([Backups](installation-backups.md#5-backups)) and check that Stalwart 0.16.27 is running (raise earlier 0.16
   versions to 0.16.27 first). Kontext and Stalwart stay on the old version for now.
2. With the Docker image `stalwartlabs/stalwart-migrate:1.0.4` (Stalwart's network, volumes and environment,
   new volumes for the 1.0 data and the migration state), first run `prepare`. It
   asks about whatever cannot be translated automatically, among other things the client address behind
   Caddy: *X-Forwarded-For* with a proxy, as in [step 5](installation.md#3-stalwart-einrichten).
3. Stop Stalwart, run `run --final` and read the report.
4. Put the new data volume in place of Stalwart's, `git pull` (Kontext and Stalwart 1.0.1),
   start.
5. In Stalwart 1.0, register Kontext as an OAuth client and allow directory queries
   ([steps 12 and 13](installation.md#3-stalwart-einrichten)).
6. Everyone signs in once again: Stalwart's tokens don't move over, Kontext withdraws the
   rejected sessions. Mail programs with a password keep working; CalDAV and CardDAV
   reload calendars and contacts once, and Stalwart rebuilds the full-text search in the background.
   Kontext up to 0.1.16 only passes the rejection on: the app keeps trying with the old token
   until Stalwart blocks the person's address for a day (the app only shows
   “Something went wrong”, see [Troubleshooting](installation-reference.md#fehlersuche)). In that case, delete the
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
