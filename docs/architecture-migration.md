---
title: "Migration into Kontext"
description: >-
  How Kontext migrates mail, contacts and calendars over IMAP, from Microsoft 365 or from files, and
  what limits apply.
---

# Migration { #umzug }

Bringing over mail, contacts and calendars from the old system.

Under *Settings → Company → Migration* the boss fetches an employee's data from the old system: via IMAP, from
Microsoft 365 or from files. All write with the server key into the new mailbox (`server/migration/importer.ts`)
and skip duplicates: mails with a known Message-ID, contacts with the same name and same first address, events with
a known UID. A migration can therefore be repeated safely.

## Categories { #kategorien-beim-umzug }

Categories come along (`server/migration/categories.ts`): from Microsoft 365 the mails' Outlook
categories, with the color from `masterCategories` (for this the app additionally needs
`MailboxSettings.Read`; without it they get their own colors); via IMAP the keywords, Thunderbird's
`$label1`–`$label5` under their German names (“Wichtig”, “Arbeit”, …).

- If a category is missing in the new mailbox, it is created, until the mailbox has 30: categories that were there
  before always stay, and the migration names the first 100 without room (`categoriesLeftOut` in its numbers).
- Their mails still get the keyword, so a category created later under the same name shows on them, unless the name has
  no Latin letters or digits to build one from.
- The same goes for [additional mailboxes](architecture-other-mailboxes.md#weitere-postfacher).
- Not from Outlook files (PST): `readpst` writes out categories only for contacts and events, not for mails.

## Stalwart's upload quota { #upload-grenze }

Stalwart counts uploads per account in fixed windows of `uploadTtl`
(one hour by default) and takes 1000 files or 50 MB per window (`x:Jmap.maxUploadCount`,
`x:Jmap.uploadQuota`; defaults in `crates/registry/src/schema/structs_impl.rs`, counted in
`crates/common/src/storage/blob.rs`, enforced in `crates/jmap/src/blob/upload.rs`). Refused uploads
count too, so retrying within the window does not help; there is room again in the next window,
with the default `uploadTtl` at the latest after an hour.

A big first run reaches the quota after some batches; Kontext
imports the mails Stalwart took and stops there instead of failing the whole batch
(`server/migration/importer.ts`, `folder-sync.ts`, `upload-quota.ts`), also for a large mail
uploaded on its own (HTTP 429). A note says so, and:

- a migration via IMAP goes on in the next runs from the mail where it stopped;
- one from Microsoft 365 reads the interrupted folder again in the next run, contacts and events
  follow;
- an Outlook file import ends as failed and must be started again.

Raising the two limits and reloading the settings (`ReloadSettings`) lets such a run go through in
one go ([Installation](installation-company-admin.md#umzug)).

## Connect a mailbox via IMAP (Gmail, GMX, WEB.DE, Telekom, IONOS, STRATO, your own server) { #postfach-verbinden-per-imap-gmail-gmx-webde-telekom-ionos-strato-eigener-server }

Kontext reads the old mailbox via IMAP (`imapflow` with mandatory TLS via `@speicherstadt/mail`), read-only, and syncs it in one direction:
the first run fetches everything, after that what is new every 15 minutes, until the boss completes the migration.
So the old mailbox keeps running in parallel as long as senders still use the old address. Kontext does not take over
mails over 50 MB (they count as failed); each one is fetched at most up
to this size, no matter what the server says about it.

- **Sign-in**: address and password – for Gmail an app password (2-Step Verification
  required). Kontext checks the sign-in immediately and stores the password encrypted (AES-GCM with
  the server secret, like the Stalwart tokens). If the provider rejects it later, the migration shows
  “Sign-in rejected” until a new password is entered. On completion it is
  deleted.
- **Folders** by their special use (RFC 6154), i.e. in any language: inbox,
  Sent, Drafts, Archive onto the standard folders. Gmail's labels become folders; a mail with
  several labels comes into the mailbox **once** and sits in all matching folders (JMAP allows
  several `mailboxIds`). “All Mail”, “Important”, “Starred”, spam and trash are left out;
  starred mails are flagged via `$flagged`.
- **State**: per folder `UIDVALIDITY` and the last imported UID (RFC 9051) in SQLite
  (`mail_sync`); a run fetches only higher UIDs. If `UIDVALIDITY` changes, the folder starts over
  from the beginning – duplicates drop out via the Message-ID.
- **Limits**: Gmail hands out about 2.5 GB a day via IMAP; a large mailbox takes
  several days, the sync continues on its own. With “Other server” only the IMAP ports
  993 (TLS) and 143 (STARTTLS) are allowed.
- **Not included**: sending as the old address and two-way sync. Anyone who wants to keep the old
  address permanently connects it themselves as an [additional mailbox](architecture-other-mailboxes.md#weitere-postfacher).
  For Gmail, contacts and calendars come via the Google export (see below).

Migration and additional mailboxes share the sync of a folder
(`server/migration/folder-sync.ts`).

## Microsoft 365 { #microsoft-365 }

For Microsoft 365 there is no IMAP with password any more; Kontext reads via Microsoft Graph with
an app that the customer's admin registers and approves once in their tenant
(application permissions `Mail.Read`, `Contacts.Read`, `Calendars.Read`, `User.Read.All`,
optionally `MailboxSettings.Read` for the category colors,
token via client credentials). The credentials are stored encrypted in Kontext's SQLite database
(`company_setting`); then the boss assigns a mailbox from the tenant to each employee
(the one with the same name before the @ is suggested). `server/migration/m365/`:

- **Mails** per folder with Graph's delta query (`messages/delta`); the delta link is stored in the
  migration's state, a later run fetches only what is new. Every new mail comes as MIME
  (`messages/{id}/$value`) via `Email/import` into the same folder, with read and flagged state.
  Kontext recognizes the standard folders by Graph's fixed names (`inbox`, `sentitems`, `drafts`,
  `archive` – in any language); Deleted Items, Junk Email, Outbox and similar
  are left out.
- **Contacts** of the default folder become JSContact, **events** JSCalendar, series with their
  rule (`recurrence` → `recurrenceRule`), read in German time
  (`Prefer: outlook.timezone="W. Europe Standard Time"`). Individually changed occurrences of a series
  do not come along yet, only the series.
- If Graph throttles (429), Kontext waits the given time and tries again.

For development and tests, `dev/fake-graph.ts` plays Microsoft's sign-in and Graph
(`M365_LOGIN_URL`, `GRAPH_URL`).

## Upload a file (Outlook PST, contacts as vCard, calendar as iCalendar) { #datei-hochladen-outlook-pst-kontakte-als-vcard-kalender-als-icalendar }

The app sends the file in chunks of 8 MB (`PUT /api/company/migrations/:id/file`); if
the connection drops, the server says how much it has. Then the server processes the migrations
one after another (`server/migration/runner.ts`), even after a restart:

1. **PST**: `readpst` (libpst) splits the file into one file per mail, contact and event, with
   one directory per Outlook folder (without parallel workers: with them readpst sometimes finishes
   before all files are written). Inbox, Sent Items, Deleted Items,
   Drafts, Junk Email and Archive (German or English) land in the standard folders, everything
   else under the same path; tasks and notes are left out.
2. **Mails** go via `Email/import` (RFC 8621) into the matching folder, with original date and
   read status; up to 25 mails and 6 MB per request, the blobs via `Blob/upload` in the same
   request, larger mails individually via the upload.
3. **Contacts** (`.vcf`, also Google's export with many cards) and **events** (`.ics`, one
   file with many events) are read by Stalwart itself (`ContactCard/parse`, `CalendarEvent/parse`);
   they go into the default address book or the default calendar, events prepared as when
   [importing from a file](architecture-calendar-sharing.md#termine-aus-einer-datei). readpst only numbers events
   (“0x1268”); then Kontext derives the UID from the content.

The progress is stored in SQLite (`migration_job`); the file sits next to the
database under `migrations/` until the end and is deleted after a successful migration.
