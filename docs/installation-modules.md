---
title: "Turn on optional features"
description: >-
  Turn on calls, Documents, location suggestions, sender logos and AI agents on your own Kontext
  server, name the app, and see which settings and ports each needs.
---

# Optional features

Each feature can stay off; without it, everything else works as before. Telephony needs Calls.

Jump to: [Calls](#anrufe) · [Telephony](#telefonie) · [Documents](#dokumente) · [Locations](#ortsvorschlage) · [App name and icon](#app-name) · [Sender logos](#absender-logos) · [AI agents](#ki-agenten)

## Calls { #anrufe }

Calls and meetings in the chat run over LiveKit, which `compose.yaml` starts with the profile `calls` (`calls` in `COMPOSE_PROFILES` in `.env`; `.env.example` has `https,calls,documents`).

This needs:

- **`LIVEKIT_SECRET`** in `.env`: at least 32 characters (`openssl rand -base64 48`). Kontext and LiveKit use the same one.
- **TCP 7881** and **UDP 7882** open in the server's firewall (and at the provider). Audio and video go through them; joining goes through Caddy (`https://kontext.firma.de/rtc`).
- **Public IP:** LiveKit finds it by itself (STUN). Behind NAT, enter `node_ip: <öffentliche IP>` under `rtc` in `deploy/livekit.yaml` and set `use_external_ip: false`.

With Podman:

1. Copy `deploy/quadlet/livekit.container` too.
2. Put `LIVEKIT_KEYS="kontext: <secret>"` in `/opt/kontext/deploy/livekit.env`.
3. Put the same secret as `LIVEKIT_API_SECRET` in `kontext.env`.

Without a secret, calls stay off. For ten people, the small VPS is enough; a video call with three people needs about 3–5 Mbit/s per participant in each direction at the server.

## Telephony { #telefonie }

The company number rings in Kontext too, with a phone box in the office: [Telephony on the server](installation-telephony.md).

## Documents { #dokumente }

The “Documents” module is [Schreibzeug](https://github.com/Speicherstadt/schreibzeug), a separate service with its own data and versions. `compose.yaml` starts it with the profile `documents` (in `COMPOSE_PROFILES` in `.env`, as in `.env.example`).

1. **Address:** give it its own under the same domain, such as `dokumente.firma.de` (A record like Kontext), as `SCHREIBZEUG_URL=https://dokumente.firma.de` in `.env`. Caddy gets the certificate by itself.
2. **Secret:** set `SCHREIBZEUG_CLIENT_SECRET` in `.env`, at least 32 characters (`openssl rand -base64 48`).

With the secret, Schreibzeug signs in to Kontext; Kontext registers it as a trusted client on startup, without a consent page. The same domain keeps the frame and sign-in free of detours (no third-party cookies).

- **Sign-in:** anyone signed in to Kontext is signed in to Documents; attachments can be saved there and documents attached to mails.
- **Shared mailboxes:** each gets a folder of its own for its people; Kontext reads the members with `STALWART_ADMIN_KEY`, as for Company admin.
- **On its own:** Schreibzeug also runs at its address, with “Sign in with Kontext”.
- **Lean server:** editing and text recognition run in the browser.

??? note "Documents with Podman (Quadlet)"

    1. Copy `deploy/quadlet/schreibzeug.container`.
    2. In `/opt/kontext/deploy/schreibzeug.env`, enter `SCHREIBZEUG_URL`, `SCHREIBZEUG_EMBED_ORIGIN=https://kontext.firma.de`, `OIDC_ISSUER=https://kontext.firma.de/api/auth` and `OIDC_CLIENT_SECRET` (the same secret).
    3. Enter `SCHREIBZEUG_URL` and `SCHREIBZEUG_CLIENT_SECRET` also in `kontext.env`.

### Without Documents { #without-documents }

Without `SCHREIBZEUG_URL`, the module is missing.

- **Compose:** remove `documents` from `COMPOSE_PROFILES` and delete the lines `SCHREIBZEUG_URL` and `SCHREIBZEUG_CLIENT_SECRET` from `.env`. Empty would also work: `compose.yaml` then gives Caddy a placeholder (`https://schreibzeug.internal`) that answers nobody.
- **Quadlet:** do not copy `schreibzeug.container` and leave out the two lines in `kontext.env`.
- **Quadlet, also** delete `Environment=SCHREIBZEUG_URL=…` in `caddy.container`: Caddy reads the address there, not from `kontext.env`, and would otherwise keep getting a certificate for it.

## Location suggestions { #ortsvorschlage }

In the “Location” field of an event, Kontext suggests addresses. For this, the Kontext server queries [Photon](https://github.com/komoot/photon) (komoot, data from OpenStreetMap) at `https://photon.komoot.io/api/`.

!!! warning "On without any setting"

    What someone types as a location goes from the server to komoot (not the browser's address).

- **Turn off:** `PLACES_URL=` (empty) in `.env` or `kontext.env`; the field still accepts any text.
- **Own Photon** (for example with only the data for Germany): `PLACES_URL=https://photon.firma.de/api/`.
- **Fair use:** komoot's public service is meant for moderate use; Kontext queries only after a pause in typing and from three letters on.

## App name and icon { #app-name }

What the installed app, the browser tab and the sign-in page call this server, and the color of its icon. Usually set under [*Administration → App name and icon*](company-texts.md#app-name); what is saved there wins. Without company admin, or as a default, in `.env` or `kontext.env`:

```sh
KONTEXT_APP_NAME="Kontext Weber"
KONTEXT_APP_COLOR=blue
```

In `.env` a name with a space needs the quotation marks; in `kontext.env` (Quadlet) leave them out, Podman would make them part of the name.

Colors: `gray` (default), `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `violet`, `pink`. With any other, or a name over 40 characters, the server does not start and names the variable.

## Sender logos { #absender-logos }

The Kontext server can fetch the [logos of known companies](architecture-contacts.md#logos) from their websites (https, port 443). This is off, also after an update: without your setting it asks none of them.

Turn it on under *Administration → External recipients*. The server then asks on its own schedule, not when someone reads a mail; the websites see its address and that it is Kontext, with the version.

## AI agents { #ki-agenten }

Agents like Claude connect via MCP to `https://<KONTEXT_DOMAIN>/mcp`; there is nothing to set up. Each person connects their agent under *Settings → AI agents* (key), or adds the address in Claude as a connector and signs in in the browser (OAuth).

- **Caddy** passes `/mcp` and the OAuth discovery (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`) to Kontext, other `/.well-known` paths to Stalwart (`deploy/Caddyfile`).
- **Internet:** the server must reach it (HTTPS). Claude and other clients sign in with an address where their description is hosted (Client ID Metadata Document).
- **Only public addresses:** Kontext fetches the description from there, without redirects.
- **Remove an agent:** disconnect it in the settings; locking an employee disconnects all of their agents.

### Assistant in the chat { #assistant }

The [assistant in the chat](agents.md#assistent-im-chat) needs a Claude API key.

1. Create the key at console.anthropic.com.
2. Enter it under *Administration → Team chat → Assistant in the chat* and choose the model (recommended: Claude Sonnet 5.5).

!!! warning "Questions go to the USA"

    The questions and what the assistant looks up go to Anthropic in the USA. This belongs in the privacy notice, along with Anthropic's data processing agreement (AVV).

Kontext stores the key encrypted and afterwards shows only its last four characters. Each person may ask ten questions per minute.
