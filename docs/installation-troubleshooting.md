---
title: "Troubleshooting a Kontext server"
description: >-
  Fix sign-in blocks, spam in the inbox, missing certificates, mail that does not arrive, silent
  calls, the phone box and missing backup control.
---

# Troubleshooting { #fehlersuche }

The logs: `docker compose -f deploy/compose.yaml logs <dienst>` (Compose) or `podman logs <dienst>` (Quadlet), for the backup `journalctl -u kontext-backup`.

Jump to: [Sign-in](#sign-in) · [Mail](#mail) · [Certificates and live updates](#web) · [Calls and phone](#calls) · [Missing features](#missing)

## Sign-in { #sign-in }

### Nobody can sign in, even with the right password

Stalwart has blocked Kontext's address: Kontext signs everyone in from one address.

1. Add **`10.89.250.0/24`** to the allowed IPs ([step 6](installation-stalwart.md#addresses)). Without it, Stalwart blocks the address after 100 failed attempts a day.
2. Delete the block: Stalwart keeps it as `BlockedIp` (`x:BlockedIp/get`, then `x:BlockedIp/set` with `destroy`; [helper](vps-stalwart.md#10-stalwart-ohne-oberflache-einrichten)). With a ban duration (step 7) it expires on its own.
3. Trigger the action `ReloadBlockedIps` (`x:Action/set` with `{"@type":"ReloadBlockedIps"}`): without it, Stalwart keeps the block in memory.

If Kontext's log says `Stalwart lehnt die Anmeldung für Kontext ab` (Stalwart rejects the sign-in for Kontext), the OAuth client `kontext` or its scope `full` is missing ([step 12](installation-stalwart.md#oauth), [Stalwart 1.0.3](installation-stalwart-versions.md#stalwart-103)); with `invalid_scope`, it's the scope.

### One person only sees “Something went wrong”

Stalwart has blocked this person's address (`Banned due to authentication errors … remoteIp = <ihre Adresse>` in Stalwart's log), for example because Kontext up to 0.1.16 kept sending old tokens after the move to Stalwart 1.0.

1. Delete the block with `x:BlockedIp/set` and `destroy`.
2. Trigger the action `ReloadBlockedIps` (`x:Action/set` with `{"@type":"ReloadBlockedIps"}`).

Without step 2, Stalwart 1.0 keeps the block in memory and keeps answering with 403, even though it is no longer in the list.

### Behind a reverse proxy: one person locks out everyone, or nobody is banned

One person's failed sign-ins lock out everyone, or Stalwart bans nobody: `KONTEXT_TRUSTED_PROXIES` is missing or doesn't contain the address Traefik comes from ([Behind a reverse proxy](installation-reverse-proxy.md#settings)).

## Mail { #mail }

### Obvious spam lands in the inbox

1. Look at the spam score in the mail's details.
2. Check the [blocklists](installation-hardening.md#sperrlisten): `podman exec stalwart getent ahostsv4 2.0.0.127.zen.spamhaus.org` must show `127.0.0.2`.
3. `127.255.255.254`: Stalwart is not querying via Unbound (`DNS=` in `stalwart.container` or `dns:` in `compose.yaml` is missing, or `unbound` is not running).
4. Otherwise use “Mark as spam”: the filter learns from it.

### Mail doesn't arrive or lands in spam

- Port 25 unblocked by the provider and reverse DNS set ([VPS, step 5](vps.md#5-mail-sperre-aufheben)).
- SPF, DKIM and DMARC set; Company admin checks what is missing under “Email security”.
- Blocklists: [VPS, step 12](vps-go-live.md#12-mail-umstellen).

## Certificates and live updates { #web }

### No certificate, the browser warns

Caddy fetches the certificates at startup (`logs caddy`).

- The A records must point to the server beforehand and, with Cloudflare, must not go through the proxy ([Server and DNS](installation.md#1-server-und-dns)).
- Ports 80 and 443 must be open.
- If the server asked before the records existed, its resolver remembers that for a while ([VPS, step 7](vps-kontext.md#7-dns-bei-cloudflare)).

### New mail only appears after reloading

Push needs a connection that a proxy doesn't buffer. It doesn't work through the Cloudflare proxy. A proxy of your own in front of Caddy must pass `/api/live` and `/jmap/eventsource` through unbuffered and uncompressed, as `deploy/Caddyfile` does ([Behind a reverse proxy](installation-reverse-proxy.md)).

## Calls and phone { #calls }

- **Calls without sound or video:** TCP 7881 and UDP 7882 open, behind NAT set `node_ip` ([Calls](installation-modules.md#anrufe)).
- **Phone box doesn't register:** see [If it does not register](installation-telephony.md#not-registering); a box before v0.1.4 can't do it.

## Missing features { #missing }

- **“Schreibzeug antwortet nicht” (Schreibzeug is not answering) in Kontext's log:** harmless at first start if Schreibzeug didn't find Kontext yet ([VPS, step 9](vps-kontext.md#9-kontext-mit-quadlet-starten)). If it persists, check `SCHREIBZEUG_URL` in DNS (`getent hosts dokumente.firma.de` on the server) and `logs schreibzeug`.
- **“Control isn’t set up on the server” under Backup:** the systemd units are not installed or not running ([Backups](installation-backups.md#backup-units)).
- **Additional mailboxes missing, invitations without buttons:** `STALWART_ADMIN_KEY` is missing ([Turn on Company admin](installation-company-admin.md#firmenverwaltung-einschalten)).
- **Only Company admin missing:** your account in Stalwart doesn't have the role `Firmenverwaltung (Kontext)` yet ([The boss's account](installation.md#chef-konto)).
