---
title: "Update Kontext and Stalwart"
description: >-
  Update with Compose or Quadlet, run the setup command afterwards and do the extra steps that
  some Stalwart versions need.
---

# Updates { #6-updates }

!!! danger "First: add `https` to `COMPOSE_PROFILES` (Compose, updating from 0.1.48 or earlier)"

    Caddy now starts only with the profile `https`. `deploy/.env` made from an earlier `.env.example` says `COMPOSE_PROFILES=calls,documents`; **without `https` in it, Kontext is no longer reachable after the update.** Before `up -d`, add it in front of your profiles, e.g. `COMPOSE_PROFILES=https,calls,documents`. Behind a reverse proxy, `proxy` instead ([Behind an existing reverse proxy](installation-reverse-proxy.md)). Quadlet is not affected.

Make a backup first (`systemctl start kontext-backup.service` or “Back up now” under *Administration → Backup*). What changed in each version, and which need an extra step, is in the [changelog](https://github.com/Speicherstadt/kontext/blob/main/CHANGELOG.md). Before a Stalwart update to a new major version, also read Stalwart's `UPGRADING` notes.

Jump to: [Compose](#update-compose) · [Quadlet](#update-quadlet) · [Stalwart versions](#stalwart-140) · [0.16 to 1.0](installation-stalwart-016.md)

## With Compose { #update-compose }

```bash
cd /opt/kontext && git pull
git diff ORIG_HEAD -- deploy/    # what changed in deploy/: .env.example, compose.yaml, Caddyfile, units
nano deploy/.env                 # set KONTEXT_VERSION to the new version; copy new lines from .env.example
docker compose -f deploy/compose.yaml pull && docker compose -f deploy/compose.yaml up -d
```

Then, **after every update**, run the [setup command](installation.md#einrichtungsbefehl): it adds missing rights and removes obsolete ones from `Kontext-Server`.

```bash
docker compose -f deploy/compose.yaml exec kontext bun server/setup-stalwart.ts
```

- **Your `.env`** is your own copy of `.env.example` and does not change with `git pull`. `git diff ORIG_HEAD -- deploy/.env.example` (or comparing both files) shows new settings; copy whatever is new into `.env`.
- **`KONTEXT_VERSION`** upgrades Kontext; the current version is in `.env.example` and under [Releases](https://github.com/Speicherstadt/kontext/releases).
- **`SCHREIBZEUG_VERSION`** upgrades Schreibzeug, which has its own [versions](https://github.com/Speicherstadt/schreibzeug/releases); if the line is missing, `compose.yaml` uses `latest`.
- **`STALWART_VERSION`** upgrades Stalwart, also pinned and by hand: `git pull` never changes the mail server on its own.
- **Raise it** to the version from `.env.example` together with the `KONTEXT_VERSION` of the same Kontext version, and first do the steps the changelog names (such as the scope for [Stalwart 1.0.3](installation-stalwart-versions.md#stalwart-103) or the roles for [Stalwart 1.1.0](#stalwart-110)).
- **Other images** (Unbound, LiveKit, LiveKit SIP, Redis, Caddy) are pinned in `deploy/compose.yaml`; new ones come with `git pull`, and `pull` fetches them.
- **`deploy/Caddyfile` changed:** `docker compose -f deploy/compose.yaml restart caddy` (with the profile `proxy`: `caddy-http`).
- **Units in `deploy/systemd/` changed:** run `./backup-control.sh install` in `deploy/` again.

## With Quadlet { #update-quadlet }

The files under `/etc/containers/systemd/` are copies from `deploy/quadlet/` with your own domain ([Set up a VPS, step 9](vps-kontext.md#9-kontext-mit-quadlet-starten)); `git pull` does not change them.

```bash
cd /opt/kontext && git pull
git diff ORIG_HEAD -- deploy/              # new image versions, settings, units
cd /etc/containers/systemd
nano kontext.container schreibzeug.container   # Image=…/kontext:<neue Version>, …/schreibzeug:<neue Version>
systemctl daemon-reload
for i in $(grep -h '^Image=' *.container | cut -d= -f2); do podman pull $i; done
systemctl restart kontext schreibzeug          # and every service whose image has changed
```

If more than the version changed in `deploy/quadlet/` (for example a new `Environment=` line), copy that into your copy too. `deploy/Caddyfile` is included directly, then `systemctl restart caddy`.

Then, **after every update**, run the [setup command](installation.md#einrichtungsbefehl):

```bash
podman exec -it kontext bun server/setup-stalwart.ts
```

## Versions and volumes { #versionen }

The images don't update themselves (not with Podman auto-update either): a new one only arrives when you raise the version. Exceptions that stay on `latest` until you enter a version: Schreibzeug with Compose without `SCHREIBZEUG_VERSION`, and the [phone box](installation-telephony.md).

??? note "Updating from a version before 0.1.3: hand over the volume"

    Since 0.1.3, the Kontext server no longer runs as root but as the user `bun`. A volume from an older version still belongs to root; hand it over once (`--cap-add CHOWN`, because the container otherwise has no capabilities, see [Hardening](installation-hardening.md#hartung)), then start. The first command changes the owner of everything under `/data`:

    ```bash
    docker compose -f deploy/compose.yaml run --rm --user root --cap-add CHOWN --entrypoint chown kontext -R bun:bun /data
    docker compose -f deploy/compose.yaml up -d
    ```

## Stalwart 1.4.0 { #stalwart-140 }

Make a backup, then raise `STALWART_VERSION=1.4.0` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.4.0`) together with the new Kontext version, not before: with an older one, saving an appointment in the event editor sets the organizer's own “tentative” or “declined” to “accepted”, and moving a mail into a colleague's mailbox loses its [internal notes and assignment](mail-team.md#notes) without asking.

- **No extra step,** unless you want [links for people outside](#calendar-links).
- **Going back to 1.3.2** is only possible while no role has the rights for these links; with them, 1.3.2 refuses every sign-in, and only the backup helps. A server first set up with 1.4.0 has them from the start.
- **Own MTA hooks, milters or TLS strategies** in Stalwart: read “Changed → SMTP” in its [changelog](https://github.com/stalwartlabs/stalwart/blob/v1.4.0/CHANGELOG.md); some now act more strictly.
- **Server health (Enterprise)** shows fewer failed sign-ins: 1.4.0 no longer counts requests sent without credentials.

### Links for people outside { #calendar-links }

With 1.4.0, people can give someone without an account a [link to a calendar](calendar-sharing.md#link). A server first set up with 1.4.0 offers it right away. One set up earlier lacks the rights in its default roles; the [setup command](installation.md#einrichtungsbefehl) says so (“Hinweis: Den Standardrollen für Benutzer oder Gruppen fehlen Rechte für Kalender-Links”).

1. Make a backup: after step 2 it is the only way back to 1.3.2.
2. Start Stalwart once with `STALWART_UPDATE_ROLE_PERMISSIONS=true` ([how](#role-permissions)).
3. Reload Caddy, so that it passes on the links' address (`/calfeed`).

- **The variable** also gives the default roles back rights newer than Stalwart 1.0 that you removed from them. A right listed under the role's `disabledPermissions` stays off.
- **Own roles** for people need `calendarLinkPublish` and `sysCalendarLinkGet`, `…Query`, `…Create`, `…Update` and `…Destroy`, those for shared mailboxes `calendarLinkPublish`.
- **Turn them off for the whole company:** with the switch under [*Administration → External recipients*](company-email-security.md#calendar-links). The setup command, run after the update, gives the Kontext server the rights for it.

## Stalwart 1.3.2 { #stalwart-132 }

Raise `STALWART_VERSION=1.3.2` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.3.2`) together with the new Kontext version, not before: with an older one, the event editor shows busy colleagues as free as soon as one person invited does not show their availability.

- **From 1.3.0 or 1.3.1** (withdrawn by Stalwart), move to 1.3.2.
- **From an older version,** go straight to 1.3.2 and also follow the sections for every version you skip, here and under [Older Stalwart versions](installation-stalwart-versions.md) (from 1.2.4 only [1.3.1](installation-stalwart-versions.md#stalwart-131)).
- **Spam filter rules:** 1.3.2 checks links rewritten by services such as Microsoft Defender Safe Links by their original destination. Existing servers need the rules in version 3.0.8 or later; update them as under [1.2.2](installation-stalwart-versions.md#stalwart-122).
- **Own `enableSpamFilter`:** if you changed this setting, exclude signed-in senders there (`is_empty(authenticated_as)`, the default); 1.3.2 no longer skips them by itself.

## Stalwart 1.2.1 { #stalwart-121 }

Raise `STALWART_VERSION=1.2.1` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.2.1`) together with the new Kontext version; it needs Stalwart 1.2 (rules with out of office reply).

1. Coming from 1.0.x, also do the step under [Stalwart 1.1.0](#stalwart-110).
2. Coming from before 1.2, start Stalwart once with `STALWART_UPDATE_ROLE_PERMISSIONS=true` ([how](#role-permissions)).
3. Run the [setup command](installation.md#einrichtungsbefehl): it turns off the new setting `shareFreeBusy` (“availability only through the calendars' shares”).
4. Reload Caddy, and turn on Exchange under *Administration → Email security* if needed.

Step 2 is needed because mail rules, junk lists, calendar settings and Exchange got their own permissions in the default roles (`sysMailRule*`, `sysBlockedSender*`, `sysSafeSender*`, `sysCalendarSettings*`, for admins `sysExchange*`). Kontext uses `sysCalendarSettingsGet` and `sysCalendarSettingsUpdate` for working hours, `sysExchangeGet` and `sysExchangeUpdate` for the Exchange switch; the setup command checks both.

- **Out of office:** 1.2 stores the reply in a new script and does not carry over the old one. An out of office that was on keeps replying from the old script; Kontext shows it as usual.
- **Nothing to do:** the next time out of office or rules are saved (also by the boss), Kontext moves them into the new script and deletes the old one.

??? note "Exchange and ActiveSync (beta): paths and DNS"

    `deploy/Caddyfile` forwards `/autodiscover`, `/EWS`, `/mapi`, `/oab` and `/Microsoft-Server-ActiveSync` (case-insensitive, with `flush_interval -1` for ActiveSync ping) to Stalwart. For Outlook to find the server automatically, an SRV record `_autodiscover._tcp.<domain>` pointing to `$KONTEXT_DOMAIN` port 443 helps (or an A/AAAA record `autodiscover.<domain>` to the same server).

## Stalwart 1.1.0 { #stalwart-110 }

Stalwart 1.1.0 brings **passkeys**: under *Settings → Password and security*, everyone creates their passkeys, and “Sign in with a passkey” signs in without a password ([Account](app-account.md#passkeys)).

Raise `STALWART_VERSION=1.1.0` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.1.0`) together with the new Kontext version. Kontext also keeps running with 1.0.3; then only the passkeys are missing.

- **Address:** Stalwart keeps passkeys next to the password and checks them against its public address, which is Kontext's (`STALWART_PUBLIC_URL=https://<KONTEXT_DOMAIN>` in `compose.yaml`, `Environment=STALWART_PUBLIC_URL` in `stalwart.container`).
- **A different address** there makes Stalwart reject every passkey that the browser signs on Kontext's page.

### Give the default roles the new rights { #role-permissions }

A Stalwart set up before 1.1.0 keeps its default roles: the *User* role lacks `sysPasskey*`, and passkeys don't appear in the settings. The [setup command](installation.md#einrichtungsbefehl) says so (“Hinweis: Die Standardrolle der Benutzer hat keine Rechte für Passkeys”).

Then start Stalwart once with `STALWART_UPDATE_ROLE_PERMISSIONS=true`; mail is down meanwhile:

```bash
docker compose -f deploy/compose.yaml stop stalwart
docker compose -f deploy/compose.yaml run -d --name stalwart-roles -e STALWART_UPDATE_ROLE_PERMISSIONS=true stalwart
docker logs -f stalwart-roles    # until Stalwart is running, then Ctrl+C
docker rm -f stalwart-roles && docker compose -f deploy/compose.yaml up -d stalwart
```

With Quadlet, add `Environment=STALWART_UPDATE_ROLE_PERMISSIONS=true` to `stalwart.container`, run `systemctl daemon-reload && systemctl restart stalwart`, delete the line again and reload and restart once more.

From 1.1.0 on, Stalwart also sends replies to invitations for appointments that Kontext added to the calendar from a mail, when you accept in the calendar ([Architecture](architecture-calendar-invitations.md#einladungen)).

## Other Stalwart versions { #other-versions }

Notes for 1.3.1, 1.2.4, 1.2.3, 1.2.2, 1.1.1 and 1.0.3: [Older Stalwart versions](installation-stalwart-versions.md).

Kontext and Schreibzeug have separate images and versions (`KONTEXT_VERSION`, `SCHREIBZEUG_VERSION`); at startup, Kontext only checks whether Schreibzeug answers, and otherwise writes a warning to the log.
