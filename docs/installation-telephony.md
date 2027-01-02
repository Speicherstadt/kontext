---
title: "Set up telephony and the phone box"
description: >-
  Open the server ports, register Kontext as a SIP device and set up the phone box in the office,
  with desk phones and checks if it does not register.
---

# Telephony on the server { #telefonie }

So that the company number rings in Kontext too and you can call from Kontext, you need LiveKit SIP and Redis on the server (already in the profile `calls`) and a phone box in the office.

Jump to: [Server](#server) · [Phone system](#phone-system) · [Box](#telefonbox) · [Desk phones](#tischtelefone) · [Not registering](#not-registering)

Set up [Calls](installation-modules.md#anrufe) first: telephony needs the profile `calls` and `LIVEKIT_SECRET`.

## On the server { #server }

1. Open **TCP 5060** (SIP from the boxes) and **UDP 20000–20100** (voice) in the firewall, in addition to the [ports for calls](installation-modules.md#anrufe).
2. Make sure `STALWART_ADMIN_KEY` is set: the telephony settings are part of Company admin.

Kontext registers the boxes with LiveKit SIP itself; *Administration → Telephony* shows whether that worked.

??? note "With Podman"

    `redis.container` and `livekit-sip.container` go to `/etc/containers/systemd/` in addition to `livekit.container`, plus `/opt/kontext/deploy/livekit-sip.env` with `SIP_CONFIG_BODY` on one line and the LiveKit secret as `api_secret`. The commands are in [Setting up a VPS, step 9](vps-kontext.md#9-kontext-mit-quadlet-starten); then `systemctl daemon-reload` and `systemctl start redis livekit livekit-sip`.

## In your phone system { #phone-system }

The box registers there as a SIP device (an IP phone), and the numbers stay in the phone system. That can be one in the office network, such as a FRITZ!Box, or a cloud phone system on the internet.

1. Create a SIP device of its own for Kontext and note its username and password.
2. Set which numbers it responds to and which one it calls with.
3. For direct extensions, create another SIP device per number that responds only to that number and calls with it. Enter it in Kontext under “Other numbers”.

- **FRITZ!Box:** Telephony → Telephony Devices → Configure New Device → “Telephone (with and without answering machine)” → “LAN/WLAN (IP telephone)”, name “Kontext”.
- **Cloud phone system:** a new SIP device that rings together with the existing phones ([how](telephony-setup.md#bestehende-cloud-telefonanlage)).

## In Kontext { #pair }

1. Open *Administration → Telephony*, “Phone system sign-in”.
2. Enter the **SIP registrar** and the username and password of the SIP device; choose who should ring.
3. Choose “Pair box”. The page shows by itself when the box is connected and registered.

- **Phone system in the office network:** its IP as the registrar, with a FRITZ!Box usually `192.168.178.1`. A name like `fritz.box` works too.
- **With a name,** the box resolves it to IPv4 itself, because `fritz.box` also points to the FRITZ!Box's IPv6 address, and Asterisk speaks only IPv4.
- **Cloud phone system:** the provider's registrar and turn on “Cloud phone system” ([how](telephony-setup.md#bestehende-cloud-telefonanlage)).

## The box { #telefonbox }

A device in the office network that is always on: a used thin client (Futro S740, Wyse 5070), Raspberry Pi with SSD, the company server or a NAS with Docker. Wired is best.

Only one file goes onto the device, `deploy/box.compose.yaml`: downloaded (the version in the path matching the Kontext server) or with the whole repository (`git clone`, then `-f deploy/box.compose.yaml`). Replace `<version>` with the server's version; the `echo` line writes `.env` anew:

```bash
mkdir -p /opt/kontext-box && cd /opt/kontext-box
curl -fsSLO https://raw.githubusercontent.com/Speicherstadt/kontext/v<version>/deploy/box.compose.yaml
echo KONTEXT_VERSION=<version> > .env      # the same version as the server; without this line: latest
KONTEXT_URL=https://kontext.firma.de PAIRING_CODE=K7QM-4XPA \
  docker compose -f box.compose.yaml up -d
```

- **Code:** in Kontext under *Administration → Telephony* → “Pair box”; only needed on the first start.
- **Version:** `box.compose.yaml` uses the image `tristanteu/kontext-box` in the version from `KONTEXT_VERSION` (Compose reads the `.env` in the file's folder), otherwise `latest`.
- **Update:** the box does not update itself. Raise the version there, then `docker compose -f box.compose.yaml pull` and `docker compose -f box.compose.yaml up -d`.

### Network { #network }

- **Fixed address** in the LAN (in a FRITZ!Box under Home Network → Network → device → “Always assign this network device the same IPv4 address”).
- **No open ports** to the outside, only outgoing: to Kontext (HTTPS, 443) and the Kontext server on TCP 5060 and UDP 20000–20100.
- **Cloud phone system:** also outgoing SIP and voice over UDP to the provider (the box registers every minute, so the router keeps the way back open).
- **Firewall on the device:** allow 5070 TCP+UDP, 10000–10200 UDP and 8089 TCP from the LAN. SIP on 5070 listens only after pairing; before that there is only the status page.

### With Podman { #box-podman }

1. Copy `deploy/quadlet/kontext-box.container` to `/etc/containers/systemd/` (it can also be downloaded on its own as above).
2. The file names `Image=…/kontext-box:latest`; better enter the server's version (`kontext-box:<version>`).
3. `systemctl daemon-reload`, `systemctl start kontext-box`. After a reboot, the box starts by itself.

- **Update:** raise the version, `systemctl daemon-reload`, `podman pull docker.io/tristanteu/kontext-box:<version>` and `systemctl restart kontext-box`. With `latest`, a restart does not fetch a new image.
- **Pairing:** without a code at start, the box shows a form for Kontext's address and the code at `http://<box>:8089`. With a code, `KONTEXT_URL` and `PAIRING_CODE` are in `/etc/kontext-box.env`.
- **Network:** it runs in the host network (SIP with the phone system on 5070, voice on 10000–10200).

## Desk phones (Snom) { #tischtelefone }

The box needs a fixed address in the LAN.

1. In Kontext, create the phones under *Telephony → Desk phones* with their MAC address.
2. In the phone (web interface → Advanced → Update), enter `http://<box>:8089/snom/{mac}.xml` as the setting URL.
3. Restart the phone; it fetches its account and settings from the box.

- **Password:** the box hands it out only on the first fetch. After a reset of the phone, delete the desk phone in Kontext and create it again.
- **Registered elsewhere before** (say the FRITZ!Box): delete that device there. The box is now its phone system; only the SIP device “Kontext” stays in your phone system.

## Check the box { #box-pruefen }

- `curl http://127.0.0.1:8089/` shows “Kontext-Telefonbox”.
- `podman exec kontext-box asterisk -rx "module show like res_pjsip.so"` shows `res_pjsip.so`.
- “There are no local system nameservers configured, resorting to system resolution” at startup is harmless: Asterisk on Alpine does not read the nameservers itself and then uses the system's.

### If it does not register { #not-registering }

With Docker, use `docker` instead of `podman`.

- **Status:** `podman exec kontext-box asterisk -rx "pjsip show registrations"`. `Registered`: all good.
- **“No objects found”:** Asterisk has not loaded the configuration; the status page shows the reason next to “Konfiguration”.
- **“Rejected”, “No response received”** in `podman logs kontext-box`: the phone system never answered. In the office network, enter its IP as the SIP registrar.
- **Reachable?** `ping 192.168.178.1` checks a FRITZ!Box. With a cloud phone system, check that “Cloud phone system” is on and the provider allows SIP over UDP.
- **“Rejected”, `403 Forbidden`:** username or password don't match the SIP device (the box tries again only after 5 minutes).
- **Port:** `ss -lunp | grep 5070` shows whether the box listens; a firewall on the device must let 5070 and 10000–10200 through from the LAN.

## Build the box yourself { #box-selbst-bauen }

For example for a version that is not on Docker Hub yet. Build from v0.1.4: the box up to v0.1.3 does not load the configuration from Kontext and never registers with the phone system.

```bash
git clone --depth 1 --branch v0.1.4 https://github.com/Speicherstadt/kontext.git /opt/kontext-box-src
cd /opt/kontext-box-src
podman build -f box/Dockerfile -t kontext-box:0.1.4 .
```

In the Quadlet, then use `Image=localhost/kontext-box:0.1.4` (Podman puts `localhost/` in front of locally built images). With Docker it is `kontext-box:0.1.4`, and `docker build` instead of `podman build`.
