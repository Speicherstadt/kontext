---
description: >-
  How Kontext is built: React app, Kontext server, Stalwart via JMAP, Caddy, LiveKit, phone box and
  Schreibzeug, and how they work together.
---

# Architecture

```mermaid
flowchart TB
  Browser["Browser / phone<br>Kontext (React SPA)"] -->|HTTPS| Caddy
  Caddy -->|"App, /api, /jmap, /mcp, WKD"| Server["Kontext server<br>(Bun, Hono, Better Auth)"]
  Agenten["AI agents (MCP)"] -->|"/mcp, OAuth"| Caddy
  Server -->|"JMAP with token"| Stalwart
  Server --> SQLite[("Sessions, tasks, chat, telephony")]
  Caddy -->|"/rtc"| LiveKit["LiveKit<br>(calls)"]
  Browser -.->|"Audio and video<br>UDP 7882, TCP 7881"| LiveKit
  LiveKit -->|Webhooks| Server
  Box["Phone box in the office<br>(Asterisk + agent)"] -->|"WebSocket"| Server
  Box -->|"SIP, RTP"| SIP["LiveKit SIP"] --> LiveKit
  Caddy -->|"dokumente.firma.de"| Schreibzeug["Schreibzeug<br>(documents)"]
  Schreibzeug -->|"OpenID Connect"| Server
  Caddy -->|"/dav, /calfeed, /.well-known (except OAuth and WKD)"| Stalwart
  Clients["Mail programs, phones"] -->|"IMAP, SMTP, CalDAV, CardDAV"| Stalwart
  Internet["other mail servers"] -->|SMTP 25| Stalwart
  Stalwart --> Daten[("RocksDB volume")]
  Daten -->|Restic, nightly| S3[("S3 with Object Lock")]
```

## The parts { #die-teile }

- **Stalwart** (Community Edition, AGPL, version 1.2; Enterprise with a license works the same way, see
  [Company admin](architecture-company.md#firmenverwaltung)) is mail, calendar and contacts server in
  one. Since 0.16 the whole configuration lives in its database; on disk there is only
  `config.json` with the storage location.
- **Kontext** is a single-page app. It speaks [JMAP](https://jmap.io): mail (RFC 8621),
  calendar (JSCalendar) and contacts (JSContact) over the same interface, push over the
  event stream.
- **The Kontext server** (Bun, Hono, Better Auth, SQLite) serves the app, handles sign-in and passes JMAP through
  to Stalwart. In doing so it inserts the session's Stalwart token; the browser knows neither password nor token.
  How it protects sessions and requests: [Sessions and access](architecture-sessions.md#schutz-der-sitzung).
  `server/app.ts` assembles the server; the parts (sign-in, company admin, calls, tasks, agents …) are each wired
  up by one file in `server/wiring/`.
- **Caddy** gets the certificate and forwards everything to the server, CalDAV/CardDAV for
  mail programs and [calendar links](architecture-calendar-sharing.md#calendar-links) (`/calfeed`)
  directly to Stalwart (`/dav/cal`, `/dav/card` …, `/.well-known/caldav` and `carddav`); the rest of `/dav` is Kontext's task lists. Under `mta-sts.<domain>` it serves
  Stalwart's MTA-STS policy, under `openpgpkey.<domain>` Kontext's WKD.
- **LiveKit** (Apache 2.0, optional) carries the [calls](architecture-calls.md#anrufe) in the chat: an SFU that distributes audio, video
  and shared screens between the browsers.
- **The phone box** (optional, `box/`) sits in the customer's office: Asterisk and a small agent
  that register as a SIP device with the phone system (a Fritzbox or a cloud phone system) and bring
  calls into Kontext via **LiveKit SIP**
  (see [Telephony](architecture-telephony.md#telefonie)).
- **Schreibzeug** (optional) is the [Documents](architecture-documents.md#dokumente) module, a separate service at its
  own address; Kontext is its identity provider.

## The features { #funktionen }

Each area has its own page.

### Mailboxes, rules and search

- [Shared mailboxes](architecture-mailboxes.md#gemeinsame-postfacher){ #gemeinsame-postfacher }
    - [Own addresses](architecture-mailboxes.md#eigene-adressen){ #eigene-adressen }
    - [Assigning mails](architecture-team-mail.md#mails-zuweisen){ #mails-zuweisen }
    - [Internal notes](architecture-team-mail.md#interne-notizen){ #interne-notizen }
    - [Mails open for too long](architecture-team-mail.md#offene-mails){ #offene-mails }
    - [Moving between mailboxes](architecture-mailboxes.md#verschieben-zwischen-postfachern){ #verschieben-zwischen-postfachern }
- [Other mailboxes](architecture-other-mailboxes.md#weitere-postfacher){ #weitere-postfacher }
- [Combined folders](architecture-other-mailboxes.md#alle-posteingange){ #alle-posteingange }
- [Rules](architecture-rules-search.md#regeln){ #regeln }
- [Categories](architecture-rules-search.md#kategorien){ #kategorien }
- [Search](architecture-rules-search.md#suche){ #suche }
    - [Searching everything](architecture-rules-search.md#suche-ueber-alles){ #suche-ueber-alles }
    - [Searching events and tasks](architecture-rules-search.md#termine-und-aufgaben-suchen){ #termine-und-aufgaben-suchen }

### Reading and sending mail

- [Conversations](architecture-mail.md#unterhaltungen){ #unterhaltungen }
- [Reading view on wide screens](architecture-mail.md#leseansicht-auf-breiten-bildschirmen){ #leseansicht-auf-breiten-bildschirmen }
- [Selecting several mails](architecture-mail.md#mehrere-mails-auswahlen){ #mehrere-mails-auswahlen }
- [Sender check](architecture-mail-checks.md#prufung-des-absenders){ #prufung-des-absenders }
- [Images from the internet](architecture-mail.md#bilder-aus-dem-internet){ #bilder-aus-dem-internet }
- [Attachments](architecture-mail-attachments.md#anhange){ #anhange }
    - [Risky attachments](architecture-mail-attachments.md#riskante-anhange){ #riskante-anhange }
- [Undo send and send later](architecture-mail-send.md#senden-ruckgangig-und-spater-senden){ #senden-ruckgangig-und-spater-senden }
    - [The Scheduled folder](architecture-mail-send.md#geplant){ #geplant }
- [Snippets](architecture-mail-send.md#textbausteine){ #textbausteine }
- [Snooze](architecture-mail-followup.md#wiedervorlage){ #wiedervorlage }
- [Delivery receipt](architecture-mail-followup.md#zustellbestatigung){ #zustellbestatigung }
- [Read receipt](architecture-mail-followup.md#lesebestatigung){ #lesebestatigung }
- [Unsubscribing from newsletters](architecture-mail-followup.md#newsletter-abbestellen){ #newsletter-abbestellen }
- [Printing](architecture-mail.md#drucken){ #drucken }

### Calendar and contacts

- [Availability](architecture-calendar.md#verfugbarkeit){ #verfugbarkeit }
- [Invitations](architecture-calendar-invitations.md#einladungen){ #einladungen }
    - [Invitations in mail](architecture-calendar-invitations.md#einladungen-in-der-mail){ #einladungen-in-der-mail }
- [Recurring events](architecture-calendar.md#wiederkehrende-termine){ #wiederkehrende-termine }
- [Event reminders](architecture-calendar.md#erinnerungen-an-termine){ #erinnerungen-an-termine }
- [Public holidays](architecture-calendar.md#feiertage){ #feiertage }
- [Birthdays](architecture-calendar.md#geburtstage){ #geburtstage }
- [Subscribing to calendars](architecture-calendar-sharing.md#kalender-abonnieren){ #kalender-abonnieren }
- [Events from a file](architecture-calendar-sharing.md#termine-aus-einer-datei){ #termine-aus-einer-datei }
- [Locations in events](architecture-calendar-invitations.md#orte-im-termin){ #orte-im-termin }
- [Notes of an event](architecture-calendar-invitations.md#notizen-eines-termins){ #notizen-eines-termins }
- [Sharing address books and calendars](architecture-calendar-sharing.md#adressbucher-und-kalender-teilen){ #adressbucher-und-kalender-teilen }
    - [Deputy](architecture-calendar-sharing.md#vertretung){ #vertretung }
    - [Private events](architecture-calendar-sharing.md#private-termine){ #private-termine }
- [Printing the calendar](architecture-calendar.md#kalender-drucken)
- [Photos](architecture-contacts.md#fotos){ #fotos }
    - [Company logos](architecture-contacts.md#logos){ #logos }
- [Contact form](architecture-contacts.md#kontaktformular){ #kontaktformular }
- [Contact groups](architecture-contacts.md#kontaktgruppen){ #kontaktgruppen }
- [vCard import and export](architecture-contacts.md#vcard-import-und-export){ #vcard-import-und-export }

### Team chat, calls and live connection

- [Team chat](architecture-chat.md#team-chat){ #team-chat }
    - [Files, voice and cards](architecture-chat-content.md)
- [Calls](architecture-calls.md#anrufe){ #anrufe }
- [Live connection](architecture-calls.md#live-verbindung){ #live-verbindung }
    - [Presence](architecture-calls.md#erreichbarkeit)
    - [Shared data](architecture-calls.md#geteilte-daten){ #geteilte-daten }
    - [Who is at a mail](architecture-calls.md#wer-ist-an-der-mail){ #wer-ist-an-der-mail }

### Telephony

- [Telephony](architecture-telephony.md#telefonie){ #telefonie }

### Tasks, documents and agents

- [Tasks](architecture-modules.md#aufgaben){ #aufgaben }
- [Documents](architecture-documents.md#dokumente){ #dokumente }
- [Agents (MCP)](architecture-agents.md#agenten-mcp){ #agenten-mcp }
    - [Assistant in the chat](architecture-agents.md#assistent-im-chat){ #assistent-im-chat }

### Company admin and migration

- [Company admin](architecture-company.md#firmenverwaltung){ #firmenverwaltung }
    - [Activity log](architecture-company-operation.md#protokoll){ #protokoll }
- [Migration](architecture-migration.md#umzug){ #umzug }
    - [Connect a mailbox via IMAP](architecture-migration.md#postfach-verbinden-per-imap-gmail-gmx-webde-telekom-ionos-strato-eigener-server){ #postfach-verbinden-per-imap-gmail-gmx-webde-telekom-ionos-strato-eigener-server }
    - [Microsoft 365](architecture-migration.md#microsoft-365){ #microsoft-365 }
    - [Upload a file](architecture-migration.md#datei-hochladen-outlook-pst-kontakte-als-vcard-kalender-als-icalendar){ #datei-hochladen-outlook-pst-kontakte-als-vcard-kalender-als-icalendar }
- [Company logo](architecture-company-texts.md#firmenlogo){ #firmenlogo }
- [Storage](architecture-company-operation.md#speicherplatz){ #speicherplatz }
- [Exchange and ActiveSync (beta)](architecture-company.md#exchange-und-activesync-beta){ #exchange-und-activesync-beta }

### App and notifications

- [App (PWA)](architecture-app.md#app-pwa){ #app-pwa }
- [Start page](architecture-notifications.md#startseite){ #startseite }
- [Notifications](architecture-notifications.md#benachrichtigungen){ #benachrichtigungen }
- [Appearance and keyboard shortcuts](architecture-notifications.md#darstellung-und-tastaturkurzel){ #darstellung-und-tastaturkurzel }

### Sign-in

- [Sign-in](architecture-sign-in.md#anmeldung){ #anmeldung }
    - [Access](architecture-sessions.md#zugange){ #zugange }
    - [Passkeys](architecture-sign-in.md#passkeys){ #passkeys }
    - [Sign-in with a company account](architecture-sign-in.md#anmeldung-uber-firmenkonto){ #anmeldung-uber-firmenkonto }

### Encryption

- [Transport and checks](architecture-encryption.md#transport)
- [Own keys](architecture-encryption.md#eigene-schlussel)
- [Keeping the key unlocked](architecture-encryption.md#entsperrt-lassen)
- [Unlocking with a passkey](architecture-encryption.md#passkey)
- [PGP mail](architecture-encryption.md#pgp-mails)
- [Storage encryption by Stalwart](architecture-encryption.md#speicherverschlusselung)
- [S/MIME](architecture-encryption.md#smime)
- [Link with code](architecture-encryption.md#link)
- [Attachments while sending confidentially](architecture-encryption.md#anhange)
- [Encryption by Stalwart when sending](architecture-encryption.md#versand-durch-stalwart)
- [Confidential chat](architecture-encryption.md#chat)

For developers, on GitHub only:
[interface details of Mail](https://github.com/Speicherstadt/kontext/blob/main/docs/internals/mail-ui.md),
[of chat](https://github.com/Speicherstadt/kontext/blob/main/docs/internals/calendar-chat-ui.md),
[code paths behind the installation](https://github.com/Speicherstadt/kontext/blob/main/docs/internals/installation.md),
[accessibility tests](https://github.com/Speicherstadt/kontext/blob/main/docs/internals/accessibility.md) and
[names inside Company admin](https://github.com/Speicherstadt/kontext/blob/main/docs/internals/company.md).

## Code { #code }

| Folder          | Contents                                                                                                                   |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `src/jmap/`     | JMAP client (session, methods, upload/download, push) and the calls for mail, calendar, contacts                           |
| `src/lib/`      | pure functions: folder tree, addresses, replies, search, HTML sanitizing, JSCalendar and JSContact conversion, PGP and S/MIME – with unit tests |
| `src/features/` | the views, each with its data hooks (`queries.ts`): mail, calendar, contacts, tasks, chat, calls (`calls/`), telephony (`phone/`), documents, agents, company admin, settings, encryption (`pgp/`, `smime/`, `secure/`) |
| `src/routes/`   | TanStack Router routes; a view's state is in the URL (open email, folder, event); a value a route cannot read (an old bookmark, a typo) counts as not set, so the view opens with its default |
| `src/sw/`       | service worker: app cache, Web Push, sharing into Kontext                                                                  |
| `server/`       | Kontext server: sign-in and JMAP forwarding, one folder per feature; among them `external/` (other mailboxes), `tasks/` and `dav/` (tasks, CalDAV), `oidc/` (provider for Schreibzeug), `mcp/` (agents) |
| `box/`          | the phone box: Asterisk and the box agent, which writes configuration and dialplan                                         |
| `dev/`          | local Stalwart, test data (seed), mocks (Graph, Photon, Schreibzeug, phone box)                                            |
| `deploy/`       | Caddy, Compose, Quadlets, LiveKit, backup                                                                                  |
| `e2e/`          | Playwright tests against a dedicated Stalwart                                                                              |
