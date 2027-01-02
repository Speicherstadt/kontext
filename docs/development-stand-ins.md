---
title: "Stand-ins for other services"
description: >-
  Test Kontext without real providers: stand-ins for IMAP, Microsoft 365, place suggestions, Schreibzeug and the phone box.
---
# Stand-ins for other services { #attrappen }

Run these next to [`bun run dev`](development.md) instead of the real services.

## Migration and other mailboxes (IMAP, PST) { #attrappe-imap }

- **IMAP:** your own Stalwart is the “old provider” (Other server, `127.0.0.1`, port 10143). Start
  with `MAIL_SYNC_ALLOW_PLAIN=true bun run dev` for that, otherwise it requires TLS and an IMAP port.
- **Other mailboxes** work the same way; a stand-in (`e2e/fake-smtp.ts`) is the SMTP server there,
  because Stalwart does not accept a login for sending on its development port.
- **Outlook (PST):** the server needs `readpst` (`sudo apt install pst-utils`, macOS:
  `brew install libpst`). `e2e/fixtures.ts` downloads the PST files for the tests to `.dev/fixtures/`
  on the first run.

## Microsoft 365 { #attrappe-microsoft-365 }

`bun dev/fake-graph.ts` (port 18095) replaces Microsoft's login and Graph.

1. Also start `bun run dev` with
   `M365_LOGIN_URL=http://127.0.0.1:18095 GRAPH_URL=http://127.0.0.1:18095/v1.0`.
2. Enter tenant `contoso`, application `kontext-test`, secret `geheim`.

## Place suggestions { #attrappe-orte }

In development, the place suggestions in an event query the real Photon (komoot). Without internet:

1. `bun dev/fake-places.ts` replaces it (port 18099, a few places around Freiburg).
2. Start `bun run dev` with `PLACES_URL=http://127.0.0.1:18099/api/`.

The e2e tests always use it (28099).

## Documents (Schreibzeug) { #attrappe-schreibzeug }

`bun dev/fake-schreibzeug.ts` (port 18096) replaces Schreibzeug: it signs in through Kontext's
provider (OIDC with PKCE and `prompt=none`), speaks the messages of the frame and accepts files with
Kontext's tokens. Then start `bun run dev` with
`SCHREIBZEUG_URL=http://localhost:18096 SCHREIBZEUG_CLIENT_SECRET=schreibzeug-dev-secret-only-for-local-tests-0123`
(the secret from `dev/config.ts` that the script signs in with).

With the real Schreibzeug, start its server with these, see
[Schreibzeug in Kontext](https://schreibzeug.app/de/kontext.html):

- `OIDC_ISSUER=http://localhost:5173/api/auth`
- `OIDC_CLIENT_ID=schreibzeug`
- `OIDC_CLIENT_SECRET`
- `SCHREIBZEUG_EMBED_ORIGIN=http://localhost:5173`
- `SCHREIBZEUG_URL` (its Vite address)

## Phone box { #attrappe-telefonbox }

`dev/fake-box.ts` pairs with and talks to the server like the real box, but only rings on command.
Under Administration → Telephony “Pair box”, then:

```bash
bun dev/fake-box.ts --code K7QM-4XPA                                  # control on 18097
curl -XPOST localhost:18097/ring -d '{"from":"07223 81234"}'          # Petra Keller calls
curl -XPOST localhost:18097/hangup -d '{"call":"fake.1"}'             # she hangs up
curl -XPOST localhost:18097/mailbox -d '{"call":"fake.1","seconds":5}' # or leaves a voicemail
```

The control is on 18097 so that the stand-in can run next to `dev/fake-schreibzeug.ts` (18096);
a different port with `--control <port>`. The e2e tests use 28096 (`e2e/phone.spec.ts`), 28098 and
28094 (screenshots). You hear nothing: no LiveKit SIP runs locally.

The real box (`box/`, Asterisk and the agent) is built with
`docker build -f box/Dockerfile -t kontext-box .`. CI builds it and checks that:

- Asterisk starts with PJSIP,
- no module fails to load (`box/asterisk/modules.conf`),
- the agent's manager user is allowed `command`; without that, Asterisk rejects its `core reload`.
