---
description: >-
  Developing Kontext: local Stalwart with test data, Kontext server and app with bun run dev,
  stand-ins for Microsoft 365, Photon, Schreibzeug and the phone box, unit, component and
  E2E tests with Playwright, CI and releases.
---

# Development

Requires [Bun](https://bun.sh) 1.4 on Linux or macOS (Windows via WSL). Docker is not
needed: the development script downloads Stalwart as a single file from GitHub. For the migration from
Outlook the server needs `readpst` (`sudo apt install pst-utils`, macOS: `brew install libpst`).
`e2e/fixtures.ts` downloads the PST files for the tests to `.dev/fixtures/` on the first run.
You try the migration via IMAP locally with your own Stalwart as the “old provider” (Other
server, `127.0.0.1`, port 10143): start with `MAIL_SYNC_ALLOW_PLAIN=true bun run dev` for that,
otherwise it requires TLS and an IMAP port. Other mailboxes work the same way; a stand-in
(`e2e/fake-smtp.ts`) serves as the SMTP server there, because Stalwart does not accept a
login for sending on its development port. For Microsoft 365, `bun dev/fake-graph.ts`
(port 18095) replaces Microsoft's login and Graph; then also start `bun run dev` with
`M365_LOGIN_URL=http://127.0.0.1:18095 GRAPH_URL=http://127.0.0.1:18095/v1.0` and
enter tenant `contoso`, application `kontext-test`, secret `geheim`.

In development, the place suggestions in an event query the real Photon (komoot); without internet
`bun dev/fake-places.ts` replaces it (port 18099, a few places around Freiburg), then start `bun run dev`
with `PLACES_URL=http://127.0.0.1:18099/api/`. The e2e tests always use it (28099).

For the “Documents” module, `bun dev/fake-schreibzeug.ts` (port 18096) replaces Schreibzeug: it signs
in through Kontext's provider (OIDC with PKCE and `prompt=none`), speaks the messages of the
frame and accepts files with Kontext's tokens. Then start `bun run dev` with
`SCHREIBZEUG_URL=http://localhost:18096 SCHREIBZEUG_CLIENT_SECRET=schreibzeug-dev-secret-only-for-local-tests-0123`
(the secret from `dev/config.ts` that the script signs in with). With the real Schreibzeug: start its server with `OIDC_ISSUER=http://localhost:5173/api/auth`,
`OIDC_CLIENT_ID=schreibzeug`, `OIDC_CLIENT_SECRET`, `SCHREIBZEUG_EMBED_ORIGIN=http://localhost:5173`
and `SCHREIBZEUG_URL` (its Vite address), see
[Schreibzeug in Kontext](https://schreibzeug.app/de/kontext.html).

```bash
bun install
bun run dev   # Stalwart, test data, Kontext server and app: http://localhost:5173
```

`bun run dev` uses `bun run --parallel` to start everything side by side in one terminal, each line
prefixed with the name of its script:

| Script              | What it does                                                                       |
| ------------------- | ---------------------------------------------------------------------------------- |
| `dev:stalwart:seed` | Stalwart on 18080 (with download the first time), then the test data               |
| `dev:livekit`       | LiveKit for calls; if it is missing, everything except calls works                 |
| `dev:server`        | the Kontext server on 18090 (login, JMAP; restarts on changes)                     |
| `dev:app`           | Vite on 5173                                                                       |
| `dev:demo`          | waits for the test data and the server, creates tasks and chat, and exits          |

Loading the test data is idempotent; a second start creates nothing twice. LiveKit
(`dev/livekit.ts`) listens on 17880, media over TCP 17881 and UDP 17882, only on 127.0.0.1; on
Linux the script downloads the release file from GitHub, on macOS it takes `livekit-server` from the
PATH (`brew install livekit`). If it cannot be downloaded, does not start or exits,
`dev:livekit` reports that and exits with 0; the rest keeps running. Vite passes `/rtc` on to LiveKit, LiveKit's webhooks go to the server. You try a call with
two browser windows (one private), say Jonas and Anna.

For telephony there is a stand-in phone box (`dev/fake-box.ts`): it pairs with and
talks to the server like the real one, but only rings on command. Under Settings →
Telephony “Pair box”, then:

```bash
bun dev/fake-box.ts --code K7QM-4XPA                                  # control on 18097
curl -XPOST localhost:18097/ring -d '{"from":"07223 81234"}'          # Petra Keller calls
curl -XPOST localhost:18097/hangup -d '{"call":"fake.1"}'             # she hangs up
curl -XPOST localhost:18097/mailbox -d '{"call":"fake.1","seconds":5}' # or leaves a voicemail
```

The control is on 18097 so that the stand-in can run next to `dev/fake-schreibzeug.ts` (18096);
a different port with `--control <port>`. The e2e tests use 28096
(`e2e/phone.spec.ts`), 28098 and 28094 (screenshots).

You hear nothing (no LiveKit SIP runs locally). The real box (`box/`, Asterisk and the
agent) is built with `docker build -f box/Dockerfile -t kontext-box .`; CI builds it and checks that Asterisk
starts with PJSIP, no module fails to load (`box/asterisk/modules.conf`) and the agent's
manager user is allowed `command` – without that, Asterisk rejects its `core reload`. Stalwart's own log is in `.dev/stalwart.log`. Ctrl+C
stops everything, Ctrl+Z pauses everything (resume with `fg`): the terminal sends both to all processes
in the foreground. If one of the scripts fails, `bun run --parallel` stops the rest; a script that
exits with 0 (`dev:demo`, a shared Stalwart, a shared or missing LiveKit) leaves the others running.

If a Stalwart is already running on 18080, `bun run dev` uses it and only loads the test data;
if a different service answers there, `bun run dev` aborts with the port and the reason.
That way you can run Stalwart in its own terminal (`bun run dev:stalwart`, with the log in
the console) while you restart the rest. `bun run dev:server` and
`bun run dev:app` also work on their own. Vite's keyboard shortcuts (`h`, `r`, `o`, `q`) only exist with `bun run dev:app` alone:
under `bun run --parallel` no script gets the keyboard.

## Local Stalwart { #lokaler-stalwart }

`dev/stalwart.ts` stores the data under `.dev/stalwart/`. On the first start it boots Stalwart
in recovery mode, creates the listeners on ports above 1024 (HTTP 18080, SMTP 10025,
IMAP 10143) and then starts normally. The admin is `admin` / `kontext-admin-dev`. On every start
it registers Kontext as OAuth client `kontext` if it is missing, allows directory queries and
turns off `shareFreeBusy` (availability only through the calendars' sharing) as well as Stalwart's booking pages and polls, with the same code as the [setup command](installation.md#einrichtungsbefehl)
(`server/stalwart-setup.ts`). It also encrypts and compresses the storage
(`server/stalwart-storage.ts`), with the fixed key `DEV_BLOB_KEY` from `dev/config.ts`, which it
passes to Stalwart as `STALWART_BLOB_KEY`; so development and e2e tests run like a
set-up server.

The script turns off Stalwart's own web interface (`/admin`, `/account`) on the first start:
Kontext does not need it, and Stalwart downloads it from GitHub before opening the ports (up to 60 s
when GitHub is slow). Only the start in recovery mode still downloads it; the script waits up to
90 s for that.

A new Stalwart does not open data from an older Stalwart major version (since 1.0: `The data
store was created by a Stalwart version prior to 1.0`, in `.dev/stalwart.log`). After such an
update, run `bun dev/stalwart.ts --fresh --seed` once.

| Option                          |                                                     |
| ------------------------------- | --------------------------------------------------- |
| `--fresh`                       | delete the data first                               |
| `--seed`                        | load the test data as soon as the server is running |
| `--instance e2e --http 28080 …` | second, separate instance (how the E2E tests run)   |
| `--app 5174`                    | port of the app: Stalwart's public address becomes `http://localhost:<port>` as in the deployment, so that passkeys work (default 5173) |

The SMTP port behaves like port 25 of a real server: mail arrives without login, as if
from a mail server on the internet, and Stalwart checks SPF, DKIM, DMARC and reverse DNS and adds
`Authentication-Results`. Stalwart ties that to `local_port == 25`; on every start the script extends
these rules to the dev port. The spam filter stays off there, because it puts every mail
from a `.test` domain in spam. This is how you try out the warnings in the mail, for example
a mail that pretends to be from your own company:

```bash
swaks --server 127.0.0.1:10025 --from chef@weber-haustechnik.test \
  --to jonas@weber-haustechnik.test --header "Subject: Dringend: Überweisung"
```

The E2E tests deliver such mails with `deliverMail` from `e2e/protocols.ts`.

As on a customer server, the script turns off Stalwart's RSVP page (`x:CalendarScheduling`,
`httpRsvpEnable: false`); Kontext sends the invitations (see
[Invitations](architecture-calendar.md#einladungen)). Mails to outside addresses (such as
`@hoffmann-bau.test`) arrive nowhere, the domains do not exist; what went out is in the
organizer's Sent folder – that is where `e2e/invitations.spec.ts` reads the invitations and their
reply links.

## The server's database { #datenbank-des-servers }

The server stores everything that is not in Stalwart in SQLite (default `.dev/server/kontext.db`):
sessions, the encrypted Stalwart tokens and the second step each session signed in with, company settings, the
[activity log of Company admin](company.md#protokoll) (kept for one year unless the company chooses otherwise), migrations and
other mailboxes, categories, tasks, the chat, web push subscriptions, snippets,
snoozes, the times of scheduled mails, keys and certificates for PGP and S/MIME, confidentially sent mails, the
telephony, the folders in Documents, and the keys and log of the agents. The schema
is in `server/db/schema/` (one file per area); after a change, run `bunx drizzle-kit generate` – the server
applies the migrations on start.

## Test data { #testdaten }

`bun run seed` (or `--seed`) creates the company “Weber Haustechnik”: four employees, the
shared mailboxes info@ and rechnung@, folders, mails with attachments, an HTML newsletter with
images from the internet, a test mail full of XSS tricks, an inquiry from a new sender that looks
as if it came in from the internet (`fromOutside`: `Authentication-Results` on top, as Stalwart
writes them; the other mails are imported without them), contacts with the groups “Lieferanten” (suppliers)
and “Team” (three with a birthday in the coming weeks), events from yesterday to four days ahead, a weekly team meeting, a Teams invitation with notes in HTML (`dev/seed-teams.ts`) and open invitations. Anna has
her own event today from 1:30 to 3 pm so that the screenshot shows a
busy colleague at any time of day: Stalwart sends no invitation for an event that is already over at seed time.
The script is idempotent – it only adds what is missing.

Tasks and chat are not in Stalwart but in the Kontext server's database; the seed
does not reach them. That is why `bun run dev` creates them after the start (`dev:demo`, `dev/fill-demo.ts`),
as soon as the test data is in Stalwart and the server answers (`dev/demo-data.ts`): the tasks on info@'s board and on Jonas' own, the channel
`#baustelle-hoffmann` with a site measurement, a mail card and a task from a message, a word in info@
and `#allgemein`, and a direct message to Jonas. For that the four sign in via
`POST /api/auth/sign-in/stalwart`, like the login form. This happens only once per
database: if #baustelle-hoffmann is already there, everything stays as it is. If you want to start over,
delete `.dev/server/`. The screenshots use the same data
(`e2e/demo-data.ts`); the e2e tests do not, they expect an empty chat and no tasks, and their
seed (`dev/stalwart.ts --seed`) only fills Stalwart.

| Login                                                   | Password                    |
| ------------------------------------------------------- | --------------------------- |
| `jonas@weber-haustechnik.test` (boss, info@, rechnung@, Company admin) | `kaffee-werkbank-kontext` |
| `anna@weber-haustechnik.test` (office, info@, rechnung@) | the same                   |
| `sandra@…`, `max@…`                                     | the same                    |

## Demo { #demo }

The [demo](https://kontext.email/demo/) is the app without a server: a separate build
(`bun run build:demo`, Vite mode `demo`, to `dist-demo/`) answers the requests to `/jmap`
and `/api` in the page itself (`src/demo/`). The data is the test data from `dev/seed-data.ts`
and `dev/seed-pim.ts` without the XSS test mail, as JMAP objects in the browser; reloading starts
over. You sign in with one click as Jonas, Anna, Sandra or Max.

- **What works:** Mail – folders, shared mailboxes, reading with attachments and PDF preview,
  searching, flagging, categories, moving (also between mailboxes), drafts and sending with
  “Undo” and “Schedule send”. A mail to colleagues or info@/rechnung@ arrives there;
  everything else goes nowhere. “Save as .eml” gets the mail as MIME text, which the
  demo writes from its parts, because the test data has none (`src/demo/raw-message.ts`).
  Dragging a mail out as a file is missing: the browser itself would fetch it, bypassing the
  demo's `fetch` (`src/features/mail/mail-drag.ts`).
- **Other mailboxes:** Jonas has one (`jonas.weber@freemail.test`, `dev/seed-external.ts`) with two
  fetched mails in his inbox, one only by `Delivered-To`. “Fetch now” only notes the time, and a
  mail sent as that address is filed under Sent and goes nowhere (`src/demo/external.ts`).
- **Calendar and contacts:** the events and contacts of the test data (the same cards and events
  as in the seed, `dev/seed-objects.ts`), recurrences with individually changed or deleted
  occurrences, invitations among colleagues with accept and decline, availability when planning and
  the birthdays. An event appears – as with Stalwart via iTIP – in the calendar of every colleague
  it concerns; what one changes, the others see. The app sends the invitation mails itself
  (`Email/import`, read with postal-mime).
- **Documents:** The frame shows the [Schreibzeug demo](https://schreibzeug.app/demo/),
  just as static and with its own sample files. Its pages are behind `#`; Kontext puts the
  page there and `?embedded=kontext` in front of it (`frameSrcOf`, `src/features/documents/messages.ts`).
  Moving files between mail and documents only works with both servers (`connected: false`).
- **Chat and tasks:** the routes of the Kontext server itself (`server/chat/routes.ts`,
  `server/tasks/routes.ts`), in the browser on in-memory stores
  (`server/chat/memory-store.ts`, `server/tasks/memory-store.ts`, the same as in their tests).
  As on the development server, the people themselves fill them through these routes
  (`fillWith` in `dev/demo-data.ts`): #baustelle-hoffmann with site measurement and mail card, info@,
  #allgemein, a direct message from Sandra, the tasks on the boards. Writing, reactions,
  threads, files and new tasks work; what others are doing right now does not arrive – the demo has
  no live connection, and only one person is ever signed in.
- **Snooze:** the routes of the Kontext server itself (`server/snooze/routes.ts`), in the browser
  on a store in memory (`server/snooze/memory-store.ts`, the same as in its tests). Snoozing a mail,
  the “Snoozed” folder, “All snoozed” and “Remind me if there’s no reply” work. On the demo's
  one-second beat, a mail that is due goes back to the inbox with `wake` or `remind` from
  `server/snooze/` (`src/demo/snooze.ts`), but only while someone who sees its mailbox is signed
  in; otherwise it stays due. A fresh demo has one mail snoozed at Jonas's and one in info@
  (`dev/seed-snoozed.ts`).
- **Scheduled mails:** also with the server's own routes and its mover (`server/scheduled/`,
  `src/demo/scheduled.ts`): a mail waits in “Scheduled” and moves to Sent once it is sent.
- **Phone:** the module as with a phone box in the office, with the calls of the last few days
  (answered, missed with a voicemail, dialed, the door), status, notes and
  statistics (`src/demo/phone.ts`). Nothing rings, and dialing does not work without a phone box.
  The voicemail plays a recording that comes with the demo
  (`src/demo/voicemail.m4a`, spoken with [Piper](https://github.com/rhasspy/piper), voice
  “kerstin”, CC0). An `<audio>` loads its sound itself, bypassing the demo's `fetch`; that is why
  every player with `src="/api/…"` gets the demo's answer as a blob URL (`src/demo/media.ts`).
- **What is still missing:** video calls and the company administration.
  Methods the demo does not know it answers like an empty server (`src/demo/jmap.ts`);
  modules that need their own service (calls, phone, documents with Schreibzeug) are
  turned off as on a server without them (`src/demo/api.ts`).
- **New server route:** If the app queries a new `/api` route on start, it needs an answer in
  `src/demo/api.ts`, otherwise `[demo] GET /api/…` appears in the console.
- **Trying it out:** `bun run build:demo`, then serve `dist-demo/` under `/demo/`
  (or with `DEMO_BASE=/ bun run build:demo` under `/`). The routes are behind `#` because GitHub
  Pages has no fallback to `index.html`; the demo has no service worker.
- **Published** by the docs workflow on every push to `main`, next to the docs under
  `/demo/`.

## Tests { #tests }

|                 | Command               |                                                                                                             |
| --------------- | --------------------- | ----------------------------------------------------------------------------------------------------------- |
| Types           | `bun run typecheck`   | TypeScript strict                                                                                           |
| Format and lint | `bun run lint`        | Biome and `checks` ([firsttris/workflows](https://github.com/firsttris/workflows#checks)): files up to 400 lines, every page in `e2e/accessibility.spec.ts`, texts in both languages, all used, none in the code, no import cycles between modules, no `let` outside tests; existing deviations are recorded in `.checks/` (`checks <prüfung> --init`, `--clean`) |
| Unit            | `bun run test`        | Vitest, for everything in `src/lib/` and the protocol helpers                                               |
| Components      | `bun run test`        | Vitest with Testing Library for UI building blocks without a server (recipient field, keyboard shortcuts)   |
| Deployment      | `bun run test`        | Vitest for `deploy/`: `compose.yaml` through `docker compose config` (needs the Docker CLI, no daemon), the Caddyfile with the real Caddy of `compose.yaml`, downloaded once from its GitHub releases into `.dev/bin/` and checked against the fixed SHA-512 in `deploy/caddy-binary.ts` |
| Integration     | `bun run e2e`         | `e2e/integration.spec.ts`: JMAP functions, IMAP (shared mailboxes), CalDAV and CardDAV against Stalwart     |
| End-to-end      | `bun run e2e`         | Playwright, desktop and phone (Pixel 7), against a freshly created Stalwart on 28080, LiveKit on 27880 and Vite on 5174; Chromium with fake camera and microphone |
| Documents       | `bun run e2e`         | `e2e/documents.spec.ts` and `e2e/documents-links.spec.ts` against `dev/fake-schreibzeug.ts` (28097): sign-in through Kontext's provider, frame, saving and attaching attachments, sign-out, documents in chat, tasks, events and on contacts with their sharing, info@'s folder |
| Places          | `bun run e2e`         | `e2e/places.spec.ts` against `dev/fake-places.ts` (28099, instead of Photon): choosing a suggestion, Escape, “Open in Maps”, on desktop and on phone |
| Accessibility   | `bun run e2e`         | `e2e/accessibility.spec.ts`: axe-core checks every page light and dark, on desktop and on phone, against WCAG 2.2 AA; `e2e/keyboard.spec.ts`: the keyboard-only paths ([Accessibility](accessibility.md)) |
| App (PWA)       | `bun run e2e`         | `e2e/pwa.spec.ts` against the built app as in production (server on 28090 serves `dist/`): updates, offline start, cache headers, Brotli, what is precached, sharing; `e2e/offline-pwa.spec.ts`: reading without a network in the installed app |
| Dependencies    | `bun audit`           | known vulnerabilities; in CI on every push and nightly                                                      |
| Screenshots     | `bun run screenshots` | the images in `docs/screenshots/` and for the install dialog in `public/screenshots/`                       |

**Windows:** run the tests in WSL, like everything else here; the suite is not tested natively on
Windows, where many tests in `deploy/`, `box/` and `server/` fail. Never run it natively in a
checkout that holds uncommitted or unpushed work: with Bun 1.4 on Windows, `rm("", { recursive:
true })` deletes the contents of the current directory
([oven-sh/bun#47420](https://github.com/oven-sh/bun/issues/47420)), and a test cleanup did exactly
that. Tests therefore delete recursively only through `removeTempDir` (`dev/temp-dir.ts`), which
refuses everything that is not a full path inside the temp directory; `dev/cleanup-rule.test.ts`
fails on any other recursive removal in a test (the one exception: Playwright's
`e2e/backup.spec.ts` clears its server's directory under `.dev/`).

Before the first `bun run e2e` (or `bun run screenshots`), download Playwright's Chromium once:
`bunx playwright install chromium`. If you already have a Chromium, point to it instead with
`PW_CHROMIUM_PATH=/pfad/zu/chromium` (`playwright.config.ts`); a full Chromium works too, started
without its print preview, which would otherwise hold the keyboard for a moment after printing. In
CI the tests run in the official Playwright image, which includes the browser.

`bun run check` does types, lint, unit and component tests and the build. `bun run e2e` builds
the app first (`bun run build`: `vite build`, then Brotli and gzip in advance, `dev/precompress.ts`), because the PWA tests need the service worker, which only exists in the build;
it is deliberately off in the dev server so that reloading takes nothing from a cache. The other
tests then also run against the built app (`vite preview`, `E2E_BUILT=1`), which loads immediately
instead of compiling each module on first use; its service worker is blocked there.
If you start `playwright test` directly, you get the dev server. Each person signs in once
per test run through the form; after that their tests start with the cookies of that session
(`login` in `e2e/helpers.ts`), and after signing out, locking or a new password, with the
form again. Whether a kept session is still valid, `login` asks the server (`/jmap/session`) instead
of waiting to see where the app jumps – that raced with the app's own redirect.

### Parts and lanes { #e2e-teile }

The E2E tests take about an hour one after the other, so the CI runs them in twelve **lanes**. A lane
is a complete setup of its own (Stalwart, server, app, stand-ins) with its own ports and data
(`e2e/lane.ts`, `E2E_LANE`); a **part** is a CI job with two lanes next to each other.

- **Dealt out by duration:** `e2e/split.ts` gives each lane files that together take about as long
  as those of the others, by the numbers in `e2e/durations.json`. A new file needs no entry, it
  counts with an estimate. When the parts drift apart, `bun dev/e2e-durations.ts` reads new numbers
  from the logs of the last green runs on `main`.
- **A file stays in one lane,** so no lane is shorter than its longest file. Which files share a
  server changes with the numbers: a test must not count on another file having run before it, and
  leaves nothing behind that others trip over.
- **Ports and paths** come from `e2e/lane.ts`, never as a number in a test: it would reach into the
  other lane.
- **Locally:** `bun run e2e` runs everything in one lane on the ports named above,
  `bun run e2e:part --part 3/6` what the third job runs. The logs carry the lane at the start of
  each line; the reports are in `playwright-report/lane-0` and `lane-1`.
- **Traces** are recorded in the CI only for the second attempt, because recording slows down every
  test; locally and at night always.

### Robust E2E tests { #robuste-e2e-tests }

All tests in a CI lane share one Stalwart and one server database, and a
failed test runs once more in CI – in the state the first attempt left
behind. Therefore:

- **The test data is read-only.** A test that creates or changes something brings it itself and
  names it uniquely (`unique()`, `addMail()` in `e2e/helpers.ts`) instead of replying to or
  moving seed mails – other tests count on them.
- **A test starts clean.** What an earlier attempt may have created (own key,
  certificate, folder in the “old provider”), it clears away at the start via the API.
- **The seed's day, not the clock's.** The seed places its events relative to the day it runs
  in Berlin; a test that runs after midnight is a day later. A test that looks for a seeded event
  takes the day from `seedDay()` (`e2e/seed-day.ts`), not from `new Date()`, and opens the view
  on it (`?date=`) or, where the view takes its day from the clock, sets the browser's clock to
  it with `atSeedDay(page)`.
- **Berlin days from one file.** In CI the runner runs in UTC (locally in the machine's time zone),
  the browser and the test data in Berlin.
  A test that needs a day or a time in Berlin takes it from `e2e/berlin.ts` (`berlinDay(1)` for
  tomorrow, `addDays()`, `inBerlin()`, `berlinClock()`) instead of formatting its own: days there
  are calendar days, right across midnight, the turn of the year and the changes of the clocks
  (`e2e/berlin.spec.ts`).
- **Wait for states, not for time.** For background work (Autocrypt, sync,
  delivery) use `expect.poll` on the API instead of fixed pauses; `waitForTimeout` only to show
  that *nothing* happens within a time.
- **Wind the browser's clock forward instead of waiting.** A deadline that runs in the browser (a
  notice with “Undo”, saving a draft) is skipped with `page.clock`; deadlines of the server or of
  Stalwart are not affected by it, there the test makes them short. `deletionSent()` in
  `e2e/helpers.ts` and `stopwatch()` / `autosaveDue()` in `e2e/autosave.ts` do it for the two common
  cases. Call `page.clock.install()` after signing in and before the deadline starts (one already
  running stays real), and not while the frame of a mail loads. From then on the page is ahead of
  the real time.
- **Account for the immediate display.** Your own chat message appears immediately
  (`data-message="pending-…"`) and briefly next to the server's; look for the server's
  (`:not([data-message^="pending-"])`) or deliberately `.last()`.
- **Find mails without text filters.** Stalwart answers the text filters of `Email/query` (`text`, `from`, `to`,
  `subject`, `body`) from its full-text index, which it fills in the background;
  a mail that just arrived is missing there for a while, and the check “the word is in no
  mail” would be green for the wrong reason. Tests fetch the newest mails (`recentMails()`,
  by subject `mailsWithSubject()`, folders via `mailboxWithRole()` in `e2e/helpers.ts`) and
  search themselves; `rawInboxMail()` reads what is on the server.
- **Only type once the focus is there.** After a menu, the focus returns to the text a moment later;
  keys typed before that go nowhere (`await expect(feld).toBeFocused()`).
- **Only measure sizes once they are settled.** What appears or grows only after loading
  (tiles of a call, a message just sent) is measured with `expect.poll`,
  not with a single `boundingBox()`.
- **The phone box stand-in only uploads once Kontext knows the call.** It reports a call
  and uploads a fax or voicemail in the same breath; if the upload came first, there would be an “Unknown
  call” (`dev/fake-box.ts`, `uploadOnceKnown`).
- **Three times at night.** The nightly CI run executes every E2E test three times and without retries
  (`--retries=0`): three passes in a row, each with a fresh Stalwart and the same
  files per lane as for a pull request. Whatever fails there is flaky and gets
  fixed, not skipped. Not `--repeat-each=3`: with all copies on one server
  the tests collide in a way they never do for a pull request. Locally that works with
  `bun run e2e --repeat-each=3`, on a branch with **Actions → CI → Run workflow** and “repeat”.
- **Do not look for hints via `title`.** Buttons show their name as a tooltip
  (`src/components/ui/tooltip.tsx`), not as `title`; tests find them by role and name
  (`getByRole("button", { name })`), the hint itself after a `hover()` via
  `getByRole("tooltip")`.
- **Answer questions in the app's dialog.** Kontext asks before deleting in a dialog of its own
  (`src/components/ui/confirm.tsx`), never with `window.confirm`. A test clicks the action in it,
  for example `page.getByRole("alertdialog").getByRole("button", { name: "Löschen", exact: true })`
  (the tests run in German), instead of `page.on("dialog", …)`; a Vitest test renders the
  component inside `ConfirmProvider`.
- **Lists only show what fits on the screen.** The mail list only renders the visible
  rows. An old mail from the test data sits below everything other tests wrote before;
  a test that looks for it among many results sorts by “Oldest first”.

The local instance
allows IMAP logins without TLS (only on 127.0.0.1) so that mail programs and the
integration tests can connect.


## CI and releases { #ci-und-releases }

- **CI** (`.github/workflows/ci.yml`): types, lint, build and `bun audit` in one job; the unit
  tests in three; the E2E and integration tests in the official Playwright image, in six parts
  at once with two lanes each ([Parts and lanes](#e2e-teile)), Stalwart is cached. The check “End-to-end
  tests (Stalwart + Playwright)” combines the six. Draft pull requests do not build;
  only “Ready for review” starts the run; a new push cancels the old run of a pull request,
  runs on `main` finish. Everything runs again at night so that new security advisories get noticed, the
  E2E tests three times without retries (see [Robust E2E tests](#robuste-e2e-tests)).
  If a push or pull request only changes text (Markdown files, `docs/`, `LICENSE`), CI does
  not run; a release afterwards then tests itself before it builds.
- **Documentation** (`.github/workflows/docs.yml`): every pull request and every push to `main`
  that changes `docs/` or `mkdocs.yml` builds the pages with [Zensical](https://zensical.org/), the successor of MkDocs Material (`--strict`); on `main`
  they are then published with the demo on GitHub Pages at [kontext.email](https://kontext.email/)
  (one-time: Settings → Pages → Source “GitHub Actions” and Custom domain
  `kontext.email`; DNS is at Cloudflare, A/AAAA to GitHub Pages, without the Cloudflare proxy).
  Locally: `pip install -r requirements-docs.txt && zensical serve`. README and documentation are
  in English (the app's interface stays bilingual); the earlier addresses under
  `/en/` redirect to the page of the same name (`redirects` in `mkdocs.yml`). The home page is
  the tour in pictures, `ueberblick.md` the overview. Every page needs a `description:` in the front matter, for
  search engines and the preview when a link is shared; the workflow checks that, as well as Open Graph
  on every page, the structured data on the home page and `robots.txt`. The date under
  each page comes from the last commit of its file; the Markdown extension in
  `dev/docs-revision-date` writes it until Zensical can do it itself. The pages load nothing from Google Fonts
  or a CDN: the `privacy` plugin downloads fonts and Mermaid at build time
  (cache in `.cache/`), and the workflow checks that no page fetches them from there. The footer of every
  page shows the Impressum (legal notice) and privacy policy (`copyright` in `mkdocs.yml`).
- **New versions of Stalwart, LiveKit & co.** (`.github/renovate.json5`): The
  [Renovate app](https://github.com/apps/renovate) opens a pull request for every new release of the images in
  `deploy/` (Stalwart, LiveKit, LiveKit SIP, Redis, Caddy) and of the Bun base images in the
  Dockerfiles; open ones are listed in the issue “Dependency Dashboard”. The pull request bumps Stalwart
  together in `deploy/.env.example`, `deploy/quadlet/` and `dev/config.ts`, LiveKit in
  `deploy/compose.yaml`, `deploy/quadlet/` and `dev/config.ts`, so that its E2E tests already run against the new release. Before merging a
  Stalwart update, read its changelog and `UPGRADING/` and check the workarounds that are marked in the code
  with the Stalwart version (`git grep -n 'Stalwart [01]\.'`). A Caddy update also needs the SHA-512 of
  its release archives in `deploy/caddy-binary.ts`, otherwise `deploy/caddy-binary.test.ts` fails: download
  `caddy_<version>_checksums.txt` with `.sig` and `.pem` from the release, check them with
  `cosign verify-blob --certificate caddy_<version>_checksums.txt.pem --signature caddy_<version>_checksums.txt.sig --certificate-identity https://github.com/caddyserver/caddy/.github/workflows/release.yml@refs/tags/v<version> --certificate-oidc-issuer https://token.actions.githubusercontent.com caddy_<version>_checksums.txt`
  and copy the values for `linux_amd64`, `linux_arm64`, `mac_amd64` and `mac_arm64`. A new
  major version may need a data migration at the customers (like
  [0.16 to 1.0](installation.md#stalwart-016-auf-10-heben)). Renovate does not touch the own images (`tristanteu/*`).
  All other packages, the actions and the images come with the
  shared settings from
  [firsttris/workflows](https://github.com/firsttris/workflows#renovate-in-every-project):
  minor and patch updates on the 1st of the month in one pull request, which Renovate merges itself
  when CI is green; majors only when they are ticked in the Dependency Dashboard; security updates immediately.
  Check: `bunx --package renovate renovate-config-validator
  .github/renovate.json5`.
- **Screenshots**: after each successful release on their own, if something that shapes the look
  (`src/`, `public/`, `messages/`, the seed data, the screenshot specs) changed since the last
  pictures; then _Docs_ publishes the site with them. In between: Actions → _Update screenshots_ →
  Run workflow (or `bun run screenshots`, locally with `PW_CHROMIUM_PATH` if Playwright's own browser
  is missing).
- **Release**: Actions → _Bump version_ → Run workflow on `main` and choose `patch`, `minor` or `major`
  (for a release candidate `preminor`, then `prerelease`, at the end `patch`). The run bumps
  the version in `package.json`, commits it as “Release vX.Y.Z”, sets the tag and starts
  _Release_ (`.github/workflows/release.yml`) on it. That is the way to make a release. The scripts
  `release:patch` (`:minor`, `:major`) in `package.json` call `npm version`, so they need
  npm, and push commit and tag directly to `main` – bypassing pull requests; do not use them.
- **What the release publishes:** It skips CI if `main` has already tested that state green,
  and builds for `linux/amd64` and `linux/arm64` the images
  `docker.io/tristanteu/kontext` and `ghcr.io/speicherstadt/kontext` (Docker Hub and GitHub Container
  Registry) as well as `docker.io/tristanteu/kontext-box` (Docker Hub only; GHCR only holds its
  build cache), each with the tags `X.Y.Z`, `X.Y` and `latest` (a release candidate only `X.Y.Z-rc…` and
  `next`). It also creates the GitHub release and then sets `KONTEXT_VERSION` in
  `deploy/.env.example` and the image in `deploy/quadlet/kontext.container` to the new version
  (commit “deploy: images of vX.Y.Z” on `main`). The same commit moves the changelog entries that the tag had
  under “Unreleased” into a section with the version and date (`dev/changelog.ts`); what came to `main` after the
  tag stays under “Unreleased”, and a release candidate moves nothing. If that fails, the version is set anyway
  and the run shows a warning; add the section by hand then. The workflows come from
  [firsttris/workflows](https://github.com/firsttris/workflows) (`docker-release.yml`,
  `bump-version.yml`).
