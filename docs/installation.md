---
title: "Install on your own server"
description: >-
  Install Kontext with Docker Compose: DNS records, start the services, set up Stalwart and the
  boss's account, encrypt the disk and plan backups.
---

# Installation

One server per customer. It needs Docker (or Podman), a static IPv4 address and a domain. For ten users, a small VPS is enough (2 vCPU, 4 GB RAM, 80 GB SSD).

There are two ways:

- **Docker Compose:** this page. Secure a new VPS first, [steps 1–5 there](vps.md); the [firewall](vps-kontext.md#8-firewall) there is written for Podman.
- **A fresh VPS with Podman and Quadlet:** [Setting up a VPS](vps.md) is a complete guide of its own and sends you here only for single steps. Don't install Docker there.

No server of your own or no IT of your own? See [Hosted or with a partner](hosted.md).

Jump to: [DNS](#1-server-und-dns) · [Start](#2-starten) · [Stalwart](#3-stalwart-einrichten) · [Encrypt](#4-platte-verschlusseln) · [Backups](#5-backups) · [All topics](#weitere-themen)

## 1. Server and DNS { #1-server-und-dns }

Check first: the provider must not block port 25, and you must be able to set the reverse DNS record (PTR) of the IP.

| Record | Name | Value |
| --- | --- | --- |
| A | `mail.firma.de` | IP of the server |
| A | `kontext.firma.de` | IP of the server |
| A | `dokumente.firma.de` | IP of the server (only with [Documents](installation-modules.md#dokumente)) |
| A | `mta-sts.firma.de` | IP of the server (MTA-STS, see below) |
| A | `openpgpkey.firma.de` | IP of the server (OpenPGP keys via WKD) |
| MX | `firma.de` | `10 mail.firma.de` |
| TXT | `firma.de` | `v=spf1 mx -all` |
| TXT | `<selector>._domainkey.firma.de` | DKIM key from Stalwart |
| TXT | `_dmarc.firma.de` | `v=DMARC1; p=none; rua=mailto:dmarc@firma.de` (later `quarantine`) |
| PTR | IP of the server | `mail.firma.de` (set at the provider) |

!!! warning "Cloudflare: DNS only"

    If the DNS is at Cloudflare, all records for mail and Kontext must be **“DNS only”** (gray cloud). No mail and no JMAP push gets through the Cloudflare proxy.

### Encryption in transit { #transit }

**MTA-STS** and **TLS-RPT** require other mail servers to deliver to `firma.de` only encrypted, and report problems ([concept](encryption.md)).

- **Records:** Stalwart shows them under *Domains → firma.de → DNS Records* (`_mta-sts.firma.de`, `mta-sts.firma.de`, `_smtp._tls.firma.de`).
- **Policy:** Stalwart writes it, Caddy serves it at `https://mta-sts.firma.de`. This needs `MAIL_DOMAIN=firma.de` in `deploy/.env`.
- **DANE:** with DNSSEC at the provider it comes on top (a TLSA record, also from Stalwart).
- **Check:** *Administration → Email security* shows which of these are set.

## 2. Starting { #2-starten }

!!! warning "Only for a new installation"

    `cp` overwrites an existing `deploy/.env` with the example, and with it your secrets and the storage key.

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
2. **Secrets:** replace all `change-me` placeholders: Kontext does not start with them, `backup.sh` does not back up.
3. **`KONTEXT_SECRET`:** use a long random string (`openssl rand -base64 48`); it signs the sessions and encrypts the Stalwart tokens.
4. **`STALWART_ADMIN_KEY`:** leave empty for now; it is added in [step 3](#3-stalwart-einrichten).
5. **`STALWART_BLOB_KEY`** (`openssl rand -base64 32`): encrypts the storage. Set it once and never change it; keep it in your password manager ([Encrypting storage](#speicher-verschlusseln)).
6. **Calls in the chat:** set `LIVEKIT_SECRET` and open **TCP 7881 and UDP 7882** in the firewall ([Calls](installation-modules.md#anrufe)).

With `https` in `COMPOSE_PROFILES` (as in `.env.example`), Caddy takes ports 80 and 443 and gets the certificate for `KONTEXT_DOMAIN` by itself. All settings: [Settings at a glance](installation-reference.md#einstellungen-im-uberblick).

- **Another reverse proxy** already has these ports: [Behind an existing reverse proxy](installation-reverse-proxy.md).
- **Podman:** the Quadlet files are in `deploy/quadlet/` (copy them to `/etc/containers/systemd/`, `systemctl daemon-reload`). Step by step: [VPS, step 9](vps-kontext.md#9-kontext-mit-quadlet-starten).
- **With Quadlet,** domain and addresses are written in each file itself. Each service gets only its own settings (`kontext.env`, `livekit.env` … with `chmod 600`), none of them `deploy/.env`.

## 3. Setting up Stalwart { #3-stalwart-einrichten }

Stalwart's own admin interface listens only on the server itself (`127.0.0.1:8080`), never on the internet. From your own computer, use an SSH tunnel, then `http://localhost:8080` in the browser:

```bash
ssh -L 8080:127.0.0.1:8080 root@<server>
```

- **Tailscale:** enter the server's Tailscale address instead (`TAILSCALE_IP` in `deploy/.env`, with Quadlet in `stalwart.container`) and reach it at `http://<tailscale-ip>:8080`.
- **First sign-in:** a temporary admin password is in the log (`docker compose -f deploy/compose.yaml logs stalwart`, with Podman `podman logs stalwart`). After every restart before setup, there is a new one.

!!! danger "Stalwart can switch the domain's mail over immediately"

    With DNS management, Stalwart itself publishes the records that are checked under *Publish DNS records* – after the initial setup with a token, that includes **MX, SPF and DMARC `p=reject`**. If the domain's mail still runs elsewhere, it is switched over immediately. So do the initial setup without DNS (`Manual`), and until the migration check only *DKIM* ([without the interface](vps-stalwart.md#10-stalwart-ohne-oberflache-einrichten)).

1. Create the **domain** `firma.de`, generate a DKIM key and put it into DNS as a TXT record.
2. **TLS** for `mail.firma.de` via ACME, so it has a valid certificate on 465 and 993 ([how](#certificate)).
3. Create **port 587** (submission with STARTTLS) under *Network → Listeners*: Stalwart's default has only 465, many mail programs use 587.
4. **Run the [setup command](#einrichtungsbefehl)** – required, not optional. Enter the API key it prints as `STALWART_ADMIN_KEY`, restart Kontext, then set up [the boss's account](#chef-konto).
5. **Set the remaining values** (steps 5–13): [Stalwart settings](installation-stalwart.md).

### Certificate for the mail server { #certificate }

Easiest is DNS-01 with an API token of the DNS provider (Cloudflare, Hetzner, INWX, IONOS, netcup and others, or RFC 2136), because port 443 belongs to Caddy.

??? note "Behind a reverse proxy: HTTP-01 works too"

    The proxy hands `http://mail.firma.de/.well-known/acme-challenge/` to Stalwart's port 8080 (the route `mail-acme` in the [example](installation-reverse-proxy.md), with Traefik's `allowACMEByPass`). The ACME provider in Stalwart gets the challenge type *HTTP-01* (`challengeType`); Stalwart answers it on that port.

### Setup command { #einrichtungsbefehl }

A command in the Kontext container sets up what Kontext needs in Stalwart. It asks for Stalwart's admin credentials (name, e.g. `admin@firma.de`, and password, which is not shown). The credentials stay only in memory; nothing of them is written or printed.

```bash
docker compose -f deploy/compose.yaml exec kontext bun server/setup-stalwart.ts
podman exec -it kontext bun server/setup-stalwart.ts      # with Quadlet
```

It prints the new key once, as the line `STALWART_ADMIN_KEY=API_…`: enter it in `deploy/.env` (with Quadlet in `deploy/kontext.env`) and restart Kontext (`docker compose -f deploy/compose.yaml up -d`, with Quadlet `systemctl restart kontext`).

What it sets up, and what to do if it reports something: [The setup command](installation-setup-command.md).

### The boss's account { #chef-konto }

After the setup command, with `STALWART_ADMIN_KEY` entered and Kontext restarted:

1. In Stalwart's admin interface, create the boss's account.
2. Sign in to Kontext at `https://kontext.firma.de` with it once: Kontext then creates the role `Firmenverwaltung (Kontext)`.
3. In Stalwart, give the account this role **in addition to User**.
4. Reload Kontext: *Administration* appears. There the boss creates the employees and shared mailboxes, and can pass the role on to further people.

On a phone, choose “Add to Home Screen” in the browser: Kontext then starts like an app and stays signed in.

## 4. Encrypt the disk { #4-platte-verschlusseln }

Mail, chat, tasks and files live on the server's disk. If it is encrypted, it is useless to anyone who walks off with the server or a disk.

!!! warning "Formatting a disk erases it"

    `cryptsetup luksFormat` deletes everything on the disk you give it.

- **When setting up,** encrypt the data disk with LUKS. Many VPS providers offer this when you create the server.
- **Otherwise** use a second disk with `cryptsetup luksFormat` and put the Docker volumes on it.
- **Key:** don't store it on the server; enter it at boot or unlock over the network (Clevis/Tang).

### Encrypt and compress storage { #speicher-verschlusseln }

On top of that, Stalwart itself encrypts what it stores: mail, attachments and files with a server key (AES-256-GCM), compressed with Zstandard beforehand, which saves space and therefore backup storage.

The key is not in Stalwart's database but in the environment variable `STALWART_BLOB_KEY` of the Stalwart container; a copy of the disk or a backup on its own does not give away the mail.

!!! danger "Never change or lose the key"

    Once it is set, it must never change and must not get lost: without it, Stalwart can no longer read the mail, not even from the backup.

The key is created in one place only: in [step 2](#2-starten) with Compose, in [step 9 of the VPS guide](vps-kontext.md#9-kontext-mit-quadlet-starten) with Quadlet. Here you only check it:

1. **It is set:** `deploy/.env` has a line `STALWART_BLOB_KEY=` with a value. With Quadlet it is in `deploy/stalwart.env`, and `EnvironmentFile=` for that file is not commented out in `/etc/containers/systemd/stalwart.container`.
2. **It is in the password manager** ([Store the credentials](vps-go-live.md#13-zugangsdaten-sichern)).
3. **It is used:** the [setup command](#einrichtungsbefehl) of step 3 encrypts with it and rewrites what is already stored in the background ([details](installation-setup-command.md#storage)).

### No storage key yet? { #new-storage-key }

!!! danger "Only for installations without a key"

    Look first, in the file named above and in your password manager. A new key in place of an existing one makes the stored mail unreadable.

1. Generate a key and add it as `STALWART_BLOB_KEY=…` to `deploy/.env`. With Quadlet it goes in `deploy/stalwart.env` (`chmod 600`); uncomment `EnvironmentFile=/opt/kontext/deploy/stalwart.env` in `stalwart.container`.

    ```bash
    openssl rand -base64 32
    ```

2. **Put the key in the password manager** ([Store the credentials](vps-go-live.md#13-zugangsdaten-sichern)).
3. Restart Stalwart (`docker compose -f deploy/compose.yaml up -d`, with Quadlet `systemctl daemon-reload && systemctl restart stalwart`).
4. Run the [setup command](#einrichtungsbefehl). It rewrites what is already stored in the background ([details](installation-setup-command.md#storage)).

## 5. Backups { #5-backups }

Set up the nightly backup before people work with the server: [Backups](installation-backups.md). New versions come only when you raise them: [Updates](installation-updates.md).

## Everything else { #weitere-themen }

### Optional features

- [Calls](installation-modules.md#anrufe){ #anrufe }
- [Telephony](installation-telephony.md){ #telefonie }
- [Documents](installation-modules.md#dokumente){ #dokumente }
- [Location suggestions](installation-modules.md#ortsvorschlage){ #ortsvorschlage }
- [App name and icon](installation-modules.md#app-name)
- [Sender logos](installation-modules.md#absender-logos){ #absender-logos }
- [AI agents](installation-modules.md#ki-agenten){ #ki-agenten }

### Company admin

- [Turning on Company admin](installation-company-admin.md#firmenverwaltung-einschalten){ #firmenverwaltung-einschalten }
- [Migration](installation-company-admin.md#umzug){ #umzug }
- [Phone with the authenticator app lost](installation-company-admin.md#wenn-jemand-sein-handy-mit-der-authenticator-app-verliert){ #wenn-jemand-sein-handy-mit-der-authenticator-app-verliert }
- [Nobody gets past the required second step](installation-company-admin.md#zweite-stufe-notausgang){ #zweite-stufe-notausgang }

### Stalwart Enterprise

- [Stalwart Enterprise (optional)](installation-enterprise.md){ #stalwart-enterprise }
- [Server health](installation-enterprise.md#serverzustand){ #serverzustand }
- [AI spam filter](installation-enterprise.md#ki-spamfilter){ #ki-spamfilter }
- [Sign-in with Microsoft Entra ID](installation-sso.md){ #sso-entra-id }

### Operation

- [Restore](installation-restore.md){ #wiederherstellen }
- [Updates](installation-updates.md#6-updates){ #6-updates }
    - [Stalwart 1.4.0](installation-updates.md#stalwart-140)
    - [Stalwart 1.3.2](installation-updates.md#stalwart-132){ #stalwart-132 }
    - [Stalwart 1.3.1](installation-stalwart-versions.md#stalwart-131){ #stalwart-131 }
    - [Stalwart 1.2.4](installation-stalwart-versions.md#stalwart-124){ #stalwart-124 }
    - [Stalwart 1.2.3](installation-stalwart-versions.md#stalwart-123){ #stalwart-123 }
    - [Stalwart 1.2.2](installation-stalwart-versions.md#stalwart-122){ #stalwart-122 }
    - [Stalwart 1.2.1](installation-updates.md#stalwart-121){ #stalwart-121 }
    - [Stalwart 1.1.1](installation-stalwart-versions.md#stalwart-111){ #stalwart-111 }
    - [Stalwart 1.1.0](installation-updates.md#stalwart-110){ #stalwart-110 }
    - [Stalwart 1.0.3](installation-stalwart-versions.md#stalwart-103){ #stalwart-103 }
    - [Upgrading Stalwart 0.16 to 1.0](installation-stalwart-016.md){ #stalwart-016-auf-10-heben }

### Reference

- [Settings at a glance](installation-reference.md#einstellungen-im-uberblick){ #einstellungen-im-uberblick }
    - [`deploy/.env` (Compose)](installation-reference.md#deployenv-compose){ #deployenv-compose }
    - [The Kontext server](installation-reference.md#der-kontext-server){ #der-kontext-server }
- [Hardening](installation-hardening.md#hartung){ #hartung }
- [Blocklists](installation-hardening.md#sperrlisten){ #sperrlisten }
- [Behind an existing reverse proxy](installation-reverse-proxy.md){ #hinter-einem-reverse-proxy }
- [Troubleshooting](installation-troubleshooting.md){ #fehlersuche }
