---
description: >-
  The Kontext demo in the browser: how it works without a server, what it can do, what is missing and
  how to build it.
---

# Demo { #demo }

The [demo](https://kontext.email/demo/) is the app without a server: a separate build
(`bun run build:demo`, Vite mode `demo`, to `dist-demo/`) answers the requests to `/jmap`
and `/api` in the page itself (`src/demo/`). The data is the test data from `dev/seed-data.ts`
and `dev/seed-pim.ts` without the XSS test mail, as JMAP objects in the browser; reloading starts
over. You sign in with one click as Jonas, Anna, Sandra or Max.

## What works { #was-geht }

### Mail { #demo-mail }

- Folders, shared mailboxes, reading with attachments and PDF preview, searching, flagging,
  categories, moving (also between mailboxes), drafts and sending with “Undo” and “Schedule send”.
- A mail to colleagues or info@/rechnung@ arrives there; everything else goes nowhere.
- “Save as .eml” gets the mail as MIME text, which the demo writes from its parts, because the test
  data has none (`src/demo/raw-message.ts`).
- Dragging a mail out as a file is missing: the browser itself would fetch it, bypassing the demo's
  `fetch` (`src/features/mail/mail-drag.ts`).

### Other mailboxes { #demo-weitere-postfaecher }

- Jonas has one (`jonas.weber@freemail.test`, `dev/seed-external.ts`) with two fetched mails in his
  inbox, one only by `Delivered-To`.
- “Fetch now” only notes the time, and a mail sent as that address is filed under Sent and goes
  nowhere (`src/demo/external.ts`).

### Calendar and contacts { #demo-kalender }

- The events and contacts of the test data (the same cards and events as in the seed,
  `dev/seed-objects.ts`), recurrences with individually changed or deleted occurrences.
- Invitations among colleagues with accept and decline, availability when planning, the birthdays.
- An event appears, as with Stalwart via iTIP, in the calendar of every colleague it concerns; what
  one changes, the others see.
- The app sends the invitation mails itself (`Email/import`, read with postal-mime).

### Documents { #demo-dokumente }

- The frame shows the [Schreibzeug demo](https://schreibzeug.app/demo/), just as static and with its
  own sample files.
- Its pages are behind `#`; Kontext puts the page there and `?embedded=kontext` in front of it
  (`frameSrcOf`, `src/features/documents/messages.ts`).
- Moving files between mail and documents only works with both servers (`connected: false`).

### Chat and tasks { #demo-chat }

- The routes of the Kontext server itself (`server/chat/routes.ts`, `server/tasks/routes.ts`), in the
  browser on in-memory stores (`server/chat/memory-store.ts`, `server/tasks/memory-store.ts`, the same
  as in their tests).
- As on the development server, the people themselves fill them through these routes (`fillWith` in
  `dev/demo-data.ts`): #baustelle-hoffmann with site measurement and mail card, info@, #allgemein, a
  direct message from Sandra, the tasks on the boards.
- Writing, reactions, threads, files and new tasks work. What others are doing right now does not
  arrive: the demo has no live connection, and only one person is ever signed in.
- Your own status can be set; the colleagues show fixed examples: online, away, only on the phone
  (`src/demo/presence.ts`).

### Snooze and scheduled mails { #demo-wiedervorlage }

- **Snooze** uses the server's own routes (`server/snooze/routes.ts`), in the browser on a store in
  memory (`server/snooze/memory-store.ts`, the same as in its tests). Snoozing a mail, the “Snoozed”
  folder, “All snoozed” and “Remind me if there’s no reply” work.
- On the demo's one-second beat, a mail that is due goes back to the inbox with `wake` or `remind`
  from `server/snooze/` (`src/demo/snooze.ts`), but only while someone who sees its mailbox is signed
  in; otherwise it stays due.
- A fresh demo has one mail snoozed at Jonas's and one in info@ (`dev/seed-snoozed.ts`).
- **Scheduled mails** also use the server's own routes and its mover (`server/scheduled/`,
  `src/demo/scheduled.ts`): a mail waits in “Scheduled” and moves to Sent once it is sent.

### Phone { #demo-telefon }

- The module as with a phone box in the office, with the calls of the last few days (answered, missed
  with a voicemail, dialed, the door), notes and statistics (`src/demo/phone.ts`).
- Nothing rings, and dialing does not work without a phone box.
- The voicemail plays a recording that comes with the demo (`src/demo/voicemail.m4a`, spoken with
  [Piper](https://github.com/rhasspy/piper), voice “kerstin”, CC0).
- An `<audio>` loads its sound itself, bypassing the demo's `fetch`; that is why every player with
  `src="/api/…"` gets the demo's answer as a blob URL (`src/demo/media.ts`).

## What is missing { #was-fehlt }

- Video calls and the company administration.
- Methods the demo does not know it answers like an empty server (`src/demo/jmap.ts`).
- Modules that need their own service (calls, phone, documents with Schreibzeug) are turned off as on
  a server without them (`src/demo/api.ts`).

## Changing the demo { #demo-aendern }

- **New server route:** If the app queries a new `/api` route on start, it needs an answer in
  `src/demo/api.ts`, otherwise `[demo] GET /api/…` appears in the console.
- **Trying it out:** `bun run build:demo`, then serve `dist-demo/` under `/demo/`
  (or with `DEMO_BASE=/ bun run build:demo` under `/`). The routes are behind `#` because GitHub
  Pages has no fallback to `index.html`; the demo has no service worker.
- **Published** by the docs workflow on every push to `main`, next to the docs under
  `/demo/`.
