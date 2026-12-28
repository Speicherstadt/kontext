---
description: >-
  Calls, the phone box, Documents, location suggestions, sender logos and AI agents on your own Kontext server.
---

# Optional features

## Calls { #anrufe }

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

## Telephony { #telefonie }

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

Set up the SIP device:

- **FRITZ!Box:** Telephony → Telephony Devices → Configure New Device → “Telephone (with and without
  answering machine)” → “LAN/WLAN (IP telephone)”, name “Kontext”.
- **Cloud phone system:** a new SIP device that rings together with the existing phones, see
  [Telephony → Existing cloud phone system](telephony-setup.md#bestehende-cloud-telefonanlage).

**In Kontext:** Settings → Telephony, under “Phone system sign-in”: the **SIP registrar**, the
username and password of the SIP device; choose who should ring, then “Pair box”. The page shows by
itself as soon as the box is connected and registered with the phone system.

- **Phone system in the office network:** its IP as the registrar, with a FRITZ!Box usually
  `192.168.178.1`. A name like `fritz.box` works too: the box resolves it to IPv4 itself, because it
  also points to the FRITZ!Box's IPv6 address, and Asterisk speaks only IPv4.
- **Cloud phone system:** the provider's registrar and turn on “Cloud phone system”, see
  [Telephony → Existing cloud phone system](telephony-setup.md#bestehende-cloud-telefonanlage).

### The box { #telefonbox }

A device in the office network that is always on – a used thin client (Futro S740, Wyse 5070), Raspberry
Pi with SSD, the company server or a NAS with Docker. Wired is best.

Only one file goes onto the device, `deploy/box.compose.yaml`: downloaded (the version in the path
matching the Kontext server) or with the whole repository (`git clone`, then `-f deploy/box.compose.yaml`).
Replace `<version>` with the server's version:

```bash
mkdir -p /opt/kontext-box && cd /opt/kontext-box
curl -fsSLO https://raw.githubusercontent.com/Speicherstadt/kontext/v<version>/deploy/box.compose.yaml
echo KONTEXT_VERSION=<version> > .env      # the same version as the server; without this line: latest
KONTEXT_URL=https://kontext.firma.de PAIRING_CODE=K7QM-4XPA \
  docker compose -f box.compose.yaml up -d
```

- **Code:** in Kontext under Settings → Telephony → “Pair box”; only needed on the first start.
- **Version:** `box.compose.yaml` uses the image `tristanteu/kontext-box` in the version from
  `KONTEXT_VERSION` (Compose reads the `.env` in the file's folder), otherwise `latest`.
- **Update:** the box does not update itself. Raise the version there, then
  `docker compose -f box.compose.yaml pull` and `docker compose -f box.compose.yaml up -d`.

**Network:**

- The box needs a **fixed address in the LAN** (in a FRITZ!Box under Home Network → Network → device →
  “Always assign this network device the same IPv4 address”).
- No open ports to the outside, only outgoing: to Kontext (HTTPS, 443) and the Kontext server on TCP 5060
  and UDP 20000–20100.
- With a cloud phone system also outgoing SIP and voice over UDP to the provider (it registers every
  minute, so the router keeps the way back open).
- If a firewall runs on the device, allow 5070 TCP+UDP, 10000–10200 UDP and 8089 TCP from the LAN. SIP on
  5070 listens only after pairing; before that there is only the status page.

**With Podman:**

1. Copy `deploy/quadlet/kontext-box.container` to `/etc/containers/systemd/` (it can also be downloaded on
   its own as above).
2. The file names `Image=…/kontext-box:latest`; better to enter the server's version there
   (`kontext-box:<version>`).
3. `systemctl daemon-reload`, `systemctl start kontext-box`. After a reboot, the box starts by itself.

- **Update:** raise the version, `systemctl daemon-reload`,
  `podman pull docker.io/tristanteu/kontext-box:<version>` and `systemctl restart kontext-box`. With
  `latest`, a restart does not fetch a new image.
- **Pairing:** without a code at start, the box shows a form for Kontext's address and the code at
  `http://<box>:8089`; with a code, `KONTEXT_URL` and `PAIRING_CODE` are in `/etc/kontext-box.env`.
- It runs in the host network (SIP with the phone system on 5070, voice on 10000–10200).

### Desk phones (Snom) { #tischtelefone }

The box needs a fixed address in the LAN.

1. In Kontext, create the phones under Telephony → Desk phones with their MAC address.
2. In the phone (web interface → Advanced → Update), enter `http://<box>:8089/snom/{mac}.xml` as the
   setting URL and restart; it fetches its account and settings from the box.

- The box hands out the password only on the first fetch: after a reset of the phone, delete the desk
  phone in Kontext and create it again.
- If the phone was registered with your phone system before (say the FRITZ!Box), delete that device there:
  the box is now its phone system; only the SIP device “Kontext” stays in your phone system.

### Building the box yourself { #box-selbst-bauen }

For example for a version that is not on Docker Hub yet. Build from v0.1.4 –
the box up to v0.1.3 does not load the configuration from Kontext and never registers with the phone system:

```bash
git clone --depth 1 --branch v0.1.4 https://github.com/Speicherstadt/kontext.git /opt/kontext-box-src
cd /opt/kontext-box-src
podman build -f box/Dockerfile -t kontext-box:0.1.4 .
```

In the Quadlet, then use `Image=localhost/kontext-box:0.1.4` (Podman puts `localhost/` in front of locally built
images); with Docker it is `kontext-box:0.1.4`, and `docker build` instead of `podman build`.

### Checking the box { #box-pruefen }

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

## Documents { #dokumente }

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

## Location suggestions { #ortsvorschlage }

In the “Location” field of an event, Kontext suggests addresses. For this, the Kontext server queries
[Photon](https://github.com/komoot/photon) (komoot, data from OpenStreetMap) at
`https://photon.komoot.io/api/` – this is on without any setting. What someone types as a location thus goes
from the server to komoot (not the browser's address). With `PLACES_URL=` (empty) in `.env` or
`kontext.env`, the suggestions are off; the field still accepts any text. You enter a Photon of your own
(for example with only the data for Germany) as `PLACES_URL=https://photon.firma.de/api/`.
komoot's public service is meant for moderate use; Kontext queries only after
a pause in typing and from three letters on.

## Sender logos { #absender-logos }

The Kontext server can fetch the [logos of known companies](architecture-calendar.md#logos) from their websites (https, port
443). This is off, also after an update: without your setting it asks none of them. You turn it on in Company admin
under *Settings → External recipients*. The server then asks on its own schedule, not when someone reads a mail; the
websites see its address and that it is Kontext, with the version.

## AI agents { #ki-agenten }

Agents like Claude connect via MCP to `https://<KONTEXT_DOMAIN>/mcp`; there is nothing
to set up. Each person connects their agent themselves under *Settings → AI agents* (key)
or adds the address in Claude as a connector and signs in in the browser (OAuth). For this,
the following applies:

- Caddy passes `/mcp` and the OAuth discovery (`/.well-known/oauth-protected-resource`,
  `/.well-known/oauth-authorization-server`) to Kontext, and the other `/.well-known` paths on
  to Stalwart (`deploy/Caddyfile`).
- The Kontext server must be allowed to reach the internet (HTTPS): Claude and other clients sign in with
  an address where their description is hosted (Client ID Metadata Document), and Kontext
  fetches it from there – only public addresses, without redirects.
- Anyone who no longer wants an agent disconnects it in the settings; locking an
  employee disconnects all of their agents.

The **assistant in the chat** ([AI agents → Assistant in the chat](agents.md#assistent-im-chat)) is
available with a Claude API key: create it at console.anthropic.com and enter it in
Company admin under *Chat → Assistant in the chat*, and choose the model (recommended:
Claude Sonnet 5.5). Kontext stores the key encrypted and afterwards shows only its
last four characters. Each person may ask ten questions per minute. The questions and what the assistant looks up go to Anthropic in
the USA: this belongs in the privacy notice, along with Anthropic's data processing agreement (AVV).
