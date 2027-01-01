---
title: "Local Stalwart and test data"
description: >-
  The local Stalwart for development, the Kontext server database, the seeded test company with its logins and how to reset it.
---
# Local Stalwart and test data

What [`bun run dev`](development.md) creates, where it is stored and how to start over.

## Local Stalwart { #lokaler-stalwart }

`dev/stalwart.ts` stores the data under `.dev/stalwart/`. On the first start it boots Stalwart in recovery mode,
creates the listeners on ports above 1024 (HTTP 18080, SMTP 10025, IMAP 10143) and then starts normally. The
admin is `admin` / `kontext-admin-dev`.

On every start:

- it registers Kontext as OAuth client `kontext` if it is missing,
- it allows directory queries and turns off `shareFreeBusy` (availability only through the calendars' sharing)
  as well as Stalwart's booking pages and polls, with the same code as the
  [setup command](installation.md#einrichtungsbefehl) (`server/stalwart-setup.ts`),
- it encrypts and compresses the storage (`server/stalwart-storage.ts`), with the fixed key `DEV_BLOB_KEY` from
  `dev/config.ts`, which it passes to Stalwart as `STALWART_BLOB_KEY`; so development and e2e tests run like a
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
these rules to the dev port.

The spam filter stays off there, because it puts every mail
from a `.test` domain in spam. This is how you try out the warnings in the mail, for example
a mail that pretends to be from your own company:

```bash
swaks --server 127.0.0.1:10025 --from chef@weber-haustechnik.test \
  --to jonas@weber-haustechnik.test --header "Subject: Dringend: Überweisung"
```

The E2E tests deliver such mails with `deliverMail` from `e2e/protocols.ts`.

As on a customer server, the script turns off Stalwart's RSVP page (`x:CalendarScheduling`,
`httpRsvpEnable: false`); Kontext sends the invitations (see
[Invitations](architecture-calendar-invitations.md#einladungen)). Mails to outside addresses (such as
`@hoffmann-bau.test`) arrive nowhere, the domains do not exist; what went out is in the
organizer's Sent folder – that is where `e2e/invitations.spec.ts` reads the invitations and their
reply links.

The local instance
allows IMAP logins without TLS (only on 127.0.0.1) so that mail programs and the
integration tests can connect.

## The server's database { #datenbank-des-servers }

The server stores everything that is not in Stalwart in SQLite (default `.dev/server/kontext.db`):
sessions, the encrypted Stalwart tokens and the second step each session signed in with, company settings, the
[activity log of Company admin](company-server.md#protokoll) (kept for one year unless the company chooses otherwise), migrations and
other mailboxes, categories, tasks, the chat, web push subscriptions, snippets,
snoozes, the times of scheduled mails, keys and certificates for PGP and S/MIME, confidentially sent mails, the
telephony, the folders in Documents, and the keys and log of the agents.

The schema
is in `server/db/schema/` (one file per area); after a change, run `bunx drizzle-kit generate` – the server
applies the migrations on start.

## Test data { #testdaten }

`bun run seed` (or `--seed`) creates the company “Weber Haustechnik”. The script is idempotent: it only adds
what is missing.

- Four employees, the shared mailboxes info@ and rechnung@, folders.
- Mails with attachments, an HTML newsletter with images from the internet, a test mail full of XSS tricks.
- An inquiry from a new sender that looks as if it came in from the internet (`fromOutside`:
  `Authentication-Results` on top, as Stalwart writes them; the other mails are imported without them).
- Contacts with the groups “Lieferanten” (suppliers) and “Team” (three with a birthday in the coming weeks).
- Events from yesterday to four days ahead, a weekly team meeting, a Teams invitation with notes in HTML
  (`dev/seed-teams.ts`) and open invitations.
- Anna has her own event today from 1:30 to 3 pm so that the screenshot shows a busy colleague at any time of
  day: Stalwart sends no invitation for an event that is already over at seed time.

Tasks and chat are not in Stalwart but in the Kontext server's database; the seed does not reach them. That is
why `bun run dev` creates them after the start (`dev:demo`, `dev/fill-demo.ts`), as soon as the test data is
in Stalwart and the server answers (`dev/demo-data.ts`): the tasks on info@'s board and on Jonas' own, the
channel `#baustelle-hoffmann` with a site measurement, a mail card and a task from a message, a word in info@
and `#allgemein`, and a direct message to Jonas. For that the four sign in via `POST
/api/auth/sign-in/stalwart`, like the login form.

This happens only once per database: if #baustelle-hoffmann is already there, everything stays as it is. If
you want to start over, delete `.dev/server/`. The screenshots use the same data (`e2e/demo-data.ts`); the e2e
tests do not, they expect an empty chat and no tasks, and their seed (`dev/stalwart.ts --seed`) only fills
Stalwart.

| Login                                                   | Password                    |
| ------------------------------------------------------- | --------------------------- |
| `jonas@weber-haustechnik.test` (boss, info@, rechnung@, Company admin) | `kaffee-werkbank-kontext` |
| `anna@weber-haustechnik.test` (office, info@, rechnung@) | the same                   |
| `sandra@…`, `max@…`                                     | the same                    |
