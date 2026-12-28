---
description: >-
  How the company admin talks to Stalwart, how mailboxes move over from other providers, and how storage, logo and ActiveSync work.
---

# Company admin and migration

## Company admin { #firmenverwaltung }

Under *Settings → Company* the boss manages employees and shared mailboxes. This does not go through JMAP with the
session's token, but through the Kontext server (`/api/company`, `server/company/`): it talks to Stalwart's
management objects (`x:Account`, `x:Role`, `x:Domain`) with its own API key and allows only what the company admin
needs.

- For folders, out of office, signatures and Sieve the server works via JMAP *in the account* of the employee or the
  group. Stalwart allows this with the right `impersonate`: then the key counts as a member of every account
  (`AccessToken::is_member`). `server/company/management.ts` talks to the management objects,
  `server/company/mailstore.ts` to the accounts.
- Stalwart does not let the key grant roles or rights it does not have itself. The role of the server account
  therefore inherits *User* (otherwise it could not give anyone the role *User*) and additionally has only the rights
  for accounts, roles and domains (see [Installation](installation.md)).

### Accounts and roles { #konten-und-rollen }

- **Who may:** accounts with the Stalwart role `Firmenverwaltung (Kontext)` in addition to the role *User*. The role
  has no rights in Stalwart, it is only the marker; Kontext creates it on first use. Your own account cannot take the
  right away from itself and cannot disable itself.
- **Whom it shows:** users with the role *User* (with or without the marker) and groups with the default role.
  Stalwart's admins and accounts with other roles stay with the operator.
- **Creating:** Kontext generates an initial password (four groups of four without confusable characters, 80 bits)
  and shows it once. New accounts get German and Europe/Berlin.
- **Disabling** takes the `authenticate` right from the account: no more sign-in to Kontext, IMAP, SMTP or DAV, but
  mails to the address keep arriving. Kontext also ends all of the person's sessions, likewise after a new password.
- **Additional addresses** are Stalwart's aliases (`aliases`), only in the server's domains.
- **Shared mailboxes** are groups; a member is anyone who has the group in `memberGroupIds`. “Read only” goes to
  whoever has all folders of the mailbox shared with them via `shareWith` (`mayReadItems`, `maySetSeen`); the app
  reads this off the inbox.

### Edition and license { #edition-und-lizenz }

Community and Enterprise are the same program; a license key in Stalwart unlocks Enterprise.

- Stalwart says which one is running in `GET /api/account` (`edition`: `enterprise` with a valid license, otherwise
  `community`; `crates/http/src/auth/permissions.rs`).
- The server asks with its key and remembers the answer for ten minutes, after an error for one
  (`server/company/edition.ts`). Every signed-in user reads it at `GET /api/company/edition`; the company admin shows
  it under *Employees*.
- Kontext needs Enterprise for nothing; whatever only Stalwart Enterprise can do, the app offers only once the license
  is active (`useStalwartEdition`, `src/company-core/edition.ts`).

**License usage** (Enterprise): `GET /api/company/license` (only for the company admin; without a license
`{ license: null }`; `server/company/license.ts`).

- Stalwart has no route with the license data. The server counts used seats like Stalwart's `can_create_account`
  (`crates/common/src/enterprise/mod.rs`): every account, i.e. employees, shared mailboxes (groups) and the Kontext
  server's account, via `x:Account/query` with `calculateTotal`.
- Limit, expiry and domain are only in the key itself (`LicenseKey`, `crates/common/src/enterprise/license.rs`);
  `x:Enterprise/get` only reveals it with `sysEnterpriseGet` and `includeSecrets` turned on, otherwise as “****”. Then
  the company admin shows only the used mailboxes.

### Masked addresses { #maskierte-adressen }

Stalwart's `x:MaskedEmail` (`crates/registry/src/schema/structs.rs`).

- The app asks Stalwart directly with the session's token, not with the server's key: the role *User* has
  `sysMaskedEmail*` (`crates/common/src/auth/permissions.rs`), and Kontext's scope `full` includes it (`SETTINGS` in
  `crates/common/src/auth/oauth/scope.rs`). So Stalwart sees only the addresses of your own account.
- Stalwart makes the address: prefix (random or `emailPrefix`), dot, a checked identifier, `@` and the account's
  domain (`crates/jmap/src/registry/mapping/masked_email.rs`, `crates/common/src/network/masked.rs`).
- Mail is delivered as long as `enable` is on and `expiresAt` has not passed; otherwise Stalwart rejects the recipient
  (`crates/common/src/network/mta.rs`). `expiresAt` is fixed from creation.
- Since Stalwart 1.1.1 they are part of every edition; before that they were Enterprise, and without a license
  Stalwart answers `forbidden` (`crates/jmap/src/registry/mod.rs`). The app always shows the item and says on the page
  what is missing when Stalwart answers that way (`src/features/settings/masked-email-section.tsx`).

### Server health { #serverzustand }

Enterprise only: `GET /api/company/server-health?period=day|week` (`server/company/server-health-routes.ts`) answers
403 as long as the edition is not Enterprise; Stalwart rejects `x:Metric` and `x:Trace` without a license anyway
(`crates/jmap/src/registry/mod.rs`).

- **Metrics:** the server reads them with its key since the start of the period (`x:Metric/query` by `timestamp` and
  name, then `x:Metric/get` in chunks of 500). Stalwart writes them every collection interval (hourly): counters as
  the increase since the last time, gauges such as `queue.count` as the current value
  (`crates/common/src/telemetry/metrics/store.rs`).
- **Sums:** `server/company/server-health.ts` sums `message-ingest.ham`, `message-ingest.spam`,
  `queue.authenticated-message-queued` and `queue.dsn-queued` per hour (24) or Berlin day (7), plus `auth.failed` and
  `security.authentication-ban`.
- **Delivery problems:** from the traces of the last 200 delivery attempts (`x:Trace` with `event`
  `delivery.attempt-start`). `delivery-problems.ts` takes the last word per recipient – `delivery.failed`,
  `delivery.dsn-perm-fail`, `delivery.rcpt-to-rejected` (from code 500 permanent) and relatives – with `details` or
  `reason` and `hostname`.
- Whether Stalwart records anything at all is said by `x:MetricsStore` and `x:TracingStore` (`Disabled` is Stalwart's
  default).
- **Rights:** `sysMetricGet`, `sysMetricQuery`, `sysTraceGet`, `sysTraceQuery`, `sysMetricsStoreGet`,
  `sysTracingStoreGet`.
- **Storage** is the sum of `usedDiskQuota` of employees and shared mailboxes.
- Kontext does not set up email notifications (Stalwart's `x:Alert`): Stalwart checks them every five minutes and
  sends a mail every time the condition holds (`crates/common/src/enterprise/alerts.rs`).

### Deleted items { #geloschte-elemente }

Enterprise only. Stalwart keeps permanently deleted items as `x:ArchivedItem` (variants Email, FileNode,
CalendarEvent, ContactCard, SieveScript; `crates/registry/src/schema/structs.rs`).

- **Retention:** mails are kept for as long as `archiveDeletedEmailsFor` of the singleton `x:DataRetention` says
  (milliseconds, nothing without a value; `crates/common/src/enterprise/config.rs`; until Stalwart 1.2.2
  `archiveDeletedItemsFor`) and are restored into the inbox.
- Since 1.2.3 Stalwart also archives and restores the other kinds, each with its own setting
  (`archiveDeletedEventsFor` and so on, `crates/services/src/task_manager/tasks/restore_item.rs`); Kontext only sets
  the one for mails.
- **Restoring** is `x:ArchivedItem/set` with `status: "requestRestore"`: Stalwart removes the entry and schedules the
  task. `destroy` deletes permanently (`crates/jmap/src/registry/mapping/archived_item.rs`).
- **Access:** users' OAuth scopes do not include `sysArchivedItem…`, so the server asks with its key
  (`server/company/archive.ts`; filter `accountId` with `impersonate`) and decides itself whose items someone sees
  (`server/company/archive-routes.ts`): your own account and the shared mailboxes you are a member of; the company
  admin those of every employee and mailbox. Before restoring or deleting it reads the items and checks that they all
  belong to the account in the path.
- In Community the routes answer 404, and the app does not request them (`src/features/deleted-items/`).

| Route | Does |
| --- | --- |
| `GET /api/company/archive` | accounts, retention |
| `GET /api/company/archive/accounts/:id` | the items |
| `POST /api/company/archive/accounts/:id/restore` | restore |
| `POST /api/company/archive/accounts/:id/destroy` | delete permanently |
| `PUT /api/company/archive/retention` | company admin only; then `ReloadSettings` |

### Deleting and restoring accounts { #konten-loeschen }

In `server/company/deleted-accounts.ts`.

- “Delete account” exists only with Stalwart Enterprise (otherwise `DELETE /api/company/employees/:id` answers 403,
  and the app does not show the button); in Community offboarding remains.
- It is `x:Account/set` destroy (right `sysAccountDestroy`). Stalwart removes the account immediately, revokes its
  shares and schedules a `DestroyAccount` task that deletes the data (`schedule_account_destruction`,
  `crates/jmap/src/registry/mapping/principal.rs`).
- Without a license, or without `archiveDeletedAccountsFor` in `x:DataRetention`, the task is due immediately; with a
  license that much later (`deleted_accounts_retention`, `crates/common/src/enterprise/config.rs`).
- **The list of deleted accounts** is the still pending tasks: `x:Task/query` with `{"@type": "DestroyAccount"}` and
  `x:Task/get` via back-reference, which adds `due` (task_query, task_get in
  `crates/jmap/src/registry/mapping/task.rs`).
- **Restoring** means destroying the task (`x:Task/set` destroy, rights `sysTaskDestroy` and `taskDestroyAccount`):
  Stalwart recreates the account under the old id with only name and domain and rebuilds the shares (branch
  `Task::DestroyAccount` in `task.rs`; without a license “Account recovery is not supported in this deployment”).
  Kontext then sets a new password and the shared mailboxes from the task (`memberGroupIds`).
- The company admin changes the retention with `x:DataRetention/set` and `ReloadSettings`.
- The routes under `/api/company/deleted-accounts` answer 403 without Enterprise, without asking Stalwart; the app
  only requests them with Enterprise.

### Out of office and templates { #abwesenheit }

- **Out of office** of an employee (e.g. when sick) is their `VacationResponse`; the deputy appears as a separate line
  in the message. If they have rules, it runs in their script (see [Rules](architecture-mailboxes.md#regeln)); the
  server uses the same code as the app for this.
- **Out-of-office templates:** a list of title and text as JSON in `company_setting` (key `vacationTemplates`), read by
  every signed-in user (`GET /api/company/vacation-templates`), changed as a whole only by the company admin (`PUT`).
  They are filled in by the app on selection (`src/lib/vacation-template.ts`); as always only the finished text of the
  `VacationResponse` is stored.

### Signatures { #signaturen }

**Company signature:** a template with `[Name]` and `[E-Mail]`, stored in Kontext's SQLite database
(`company_setting`).

- “Apply to everyone” writes it into every sender address (`Identity`) of all active employees, filled in with the
  identity's name and address; new employees get it when created.
- `[Telefon]`, `[Mobil]`, `[Position]` and `[Abteilung]` each person enters themselves (*Settings → Profile*,
  `/api/signature-details`, table `signature_detail`; Stalwart's `x:Account` has no fields for this). Saving
  immediately rewrites the company signature into your own sender addresses.
- A line with a placeholder without a value is dropped (`server/company/signature.ts`): in plain text the line, in
  HTML its text including its icon, `<br>` and whatever it leaves empty (bold, a whole paragraph), in a table the
  whole row including its label (and the table if no row remains). Intentional blank lines of the template stay.
- In a layout table, where a cell holds several lines or spans rows, only the line goes
  (`server/company/signature-rows.ts`). Its label in the column beside it goes too if both columns have the same
  number of lines, at least two, and the values are nothing but placeholders.

**Signature with HTML and pictures:** your own signature and the company signature applied to you are the
`htmlSignature` of the JMAP `Identity`.

- One from HTML source is wrapped in `<div data-signature-html>`; the composer keeps that as one closed block
  (`src/mail-core/signature/block.ts`) and shows it in a shadow root, and in a quoted mail the mark is taken off.
  Rules from a `<style>` (Outlook) are written to the elements they apply to (`src/lib/signature-styles.ts`).
- The browser sanitizes it when it is saved, when it is shown and when a mail is written
  (`src/lib/signature-html.ts`); the server checks only the size of the company template.
- Uploaded and embedded pictures are stored inside it as `data:` URIs; one with a web address stays a link to the
  internet. While editing, one that cannot be loaded (`cid:`, a file path) is an `<img>` without `src` whose
  `data-picture` keeps its reference; preview and editor draw it as a placeholder (`src/lib/signature-gaps.ts`,
  `src/mail-core/signature/gap.ts`), and saving puts the alternative text there.
- Pictures embedded in a mail are shown from `blob:` URLs that end when it closes, so Kontext keeps those of the last
  copy in memory for a paste into a signature (`src/lib/copied-mail.ts`). It also remembers whether the mail was shown
  dark: the browser copies the colors it shows, and `lightColors` (`src/lib/mail-colors.ts`) turns them back for white
  paper, only roughly where a color had been raised further to be readable.
- The browser shrinks pictures, aiming for 40 KB each, because Stalwart by default takes at most 102,400 bytes per
  signature (`maxSignatureSize`); Kontext stops at 100,000.
- When a mail is written each embedded picture becomes a file of its own with a Content-ID. Unlike an attachment,
  which is uploaded at once, it stays in the browser until the draft is saved or the mail is sent, and goes out as an
  inline part (`cid:`), encrypted mails included.

**The signature follows the sender** (`src/features/mail/composer-signature.ts`):

- A signature written in the editor stands in the mail in a `<div data-signature-text>`
  (`src/mail-core/signature/text.ts`), one from HTML in its closed block. Both marks go into drafts, so the composer
  finds the signature again.
- When the sender changes, it compares the marked block with the signature it put there: unchanged, it is replaced;
  changed by hand, only after a question; missing although the sender had one, it was deleted and nothing is inserted.
  A draft from before the mark keeps its signature.
- Stalwart gives the account of a shared mailbox identities of its own, usually without a signature; then the one of
  the own identity with the same address applies (`withOwnSignature` in `src/lib/compose.ts`, as for “Reply to”).

**Several signatures** (`src/lib/signature-book.ts`, `src/jmap/signature-book.ts`):

- The default for new mails stays in the JMAP `Identity`, so that other programs see it. The others and the choices per
  address are in one JSON file, `kontext-signatures.json`, at the top level of the person's own file storage in
  Stalwart (`FileNode`).
- The file, because the private mailbox metadata in Stalwart 1.3 hold only 8,192 bytes, too few for a logo; a file may
  have 25 MB, and Kontext stops at 5 MB.
- Writes carry `ifInState` and are repeated on a conflict, so two devices do not overwrite each other. A file Kontext
  cannot read is never overwritten. Without the file everything is as with one signature; an older version ignores it.
- The mark in the mail (`data-signature-text`, `data-signature-html`) carries the id of the chosen signature, so a
  draft knows its choice (`src/mail-core/signature/choice.ts`).
- The company's templates are in `company_setting`: `signature` (the default for new mails, as before),
  `signatureTemplates` (the others and the default for replies) and `signaturePublished` (what was last applied;
  employees get only that, `/api/signature-details/templates`).
- “Apply to everyone” first puts a signature of their own into the person's file
  (`server/company/signature-apply.ts`); if that fails, the identity stays as it is.

### “External” hint and legal footer { #extern-hinweis }

**“External” hint** (`server/company/external-hint.ts`): the switch is in `company_setting`, the partner domains in the
table `partner_domain`, the trusted domains in `trusted_domain`.

| Route | Who | Does |
| --- | --- | --- |
| `GET /api/company/external-hint` | every signed-in user | read; the app needs your own domains for it (`x:Domain`, read with Kontext's Stalwart key) |
| `PUT /api/company/external-hint` | company admin | the switch and the partners |
| `PUT …/trusted` | company admin | the whole list of trusted domains |
| `POST …/trusted` | company admin | one more from the warning in the reading pane |

- The `POST` takes exactly the sender's domain (`trustableDomain` in `src/lib/sender-check.ts`).
- Whether an address is outside is decided by the app itself (`src/lib/external-hint.ts`: domain including
  subdomains). The confirmation before sending follows “Forgot the attachment?”, for events only for attendees who
  were not invited before.

**Legal footer:** plain text in `company_setting` (key `legalFooter`), read by every signed-in user
(`GET /api/company/legal-footer`), changed only by the company admin (`PUT`).

- The app appends it only when sending (`src/lib/legal-footer.ts`: HTML-escaped, text part with a blank line), to the
  normal mail, the encrypted and signed mail and the mail with the link from “Send confidentially”.
- Autosave and “Save as draft” take the text without it, so it does not appear twice after reopening a draft. A mail
  brought back with “Undo” was sent with it; when it is opened as a draft the composer takes it out
  (`withoutLegalFooter`, at the `data-legal-footer` block).
- It is appended by the app, not by the mail server; so it only applies to mails from Kontext.

### Sign out after inactivity { #abmelden-bei-untatigkeit }

The time in minutes is in `company_setting` (key `idleLogout`, 0 = off; allowed are 15, 30, 60, 240 and 480), read by
every signed-in user (`GET /api/company/idle-logout`), changed only by the company admin (`PUT`,
`server/company/idle-logout.ts`).

- **The app counts itself:** `src/lib/idle-logout.ts` is the state active → warning → expired over the time of the
  last input. `src/shell/idle-guard.tsx` feeds it with `pointerdown`, `pointermove`, `keydown`, `wheel`, `touchstart`
  and the tab becoming visible (which first catches up on a timer delayed in the background, then counts). An ongoing
  call counts as input every 20 seconds.
- While the question is shown, inputs do not count, only “Stay signed in”.
- **When the time is up,** every open composer saves what has changed since the last autosave
  (`src/lib/draft-flush.ts`, for at most 10 seconds, so that a hanging request does not hold up the sign-out), then
  the app signs out the usual way (`logout` in `src/auth/auth.tsx`).
- Even while the feature is off, the app writes the time of the last input: if the company admin turns it on, the time
  counts from there and not from sign-in, which may be hours ago.
- **Several tabs:** the time of the last input is in `localStorage` (`kontext.lastActive`, written at most once per
  second); the `storage` event notifies the other tabs. So typing in one tab keeps all of them signed in, all tabs ask
  at the same time, and a tab reopened after expiry (browser closed instead of signed out) signs out immediately. A
  sign-in resets the time. `BroadcastChannel` only knows open tabs, not the closed browser. Where the browser refuses
  `localStorage`, each tab counts on its own.

**Only in the browser, not on the server:** the server sees no inputs, only requests, and the app also makes requests
without a human in front of it (live connection, push, updates).

An expiry of the Better Auth session after inactivity
would need a “someone typed here” message from the browser (the same trust in the browser), a separate count per
session, and an exemption for the sessions for IMAP, CalDAV and agents. The feature protects against the next person
at the same computer, not against a stolen cookie. The session itself stays at 90 days.

### Offboarding and availability { #austritt }

- **Offboarding:** disable access, hand the mailbox over to a colleague (all folders via `shareWith` with all rights
  except sharing), forward new mails and reply automatically once a day. Forwarding and reply are one Sieve script
  (`kontext-austritt`, `redirect` and `vacation`), because Stalwart runs only one active script per account; it
  replaces out-of-office reply and rules until access is enabled again (see
  [Rules](architecture-mailboxes.md#regeln)). Nothing is deleted.
- In mail, Kontext shows handed-over mailboxes under “Mailboxes” like shared ones: a foreign account counts as a
  mailbox if it is a group or shows folders (someone who only shares a calendar shows none).
- **Calendar availability:** as in Outlook, everyone sees when colleagues are busy (see
  [Availability](architecture-calendar.md#verfugbarkeit)).
    - New employees share their calendars with all colleagues for availability only when created, and whoever still
      shows their calendars to everyone also shows them to the newcomer; whoever has turned it off for a calendar
      keeps it that way.
    - “Turn on for everyone” shares every calendar of every employee this way with everyone
      (`server/company/availability.ts`, `calendars.ts`, at most 16 accounts per request).
    - If the sharing fails on creation, the account still exists and the initial password is shown anyway.

### Backup control { #backup }

Kontext does not back up itself and has no access to the host, to Restic or to the credentials. It talks to the host
only through files in its own volume, under `/data/backup-control/` (`server/company/backup.ts`). Not
`/data/backup/`: that is where `backup.sh` puts the copy of the database, and that directory is backed up too.

| File | Written by | Content |
| --- | --- | --- |
| `settings.json` | Kontext, atomically via a file next to it | `{"enabled":true,"time":"03:00"}` |
| `run-now` | Kontext | marker for “Back up now” |
| `status.json` | host | state, last run, size, warning threshold, next run, target as display name without keys |
| `log.txt` | host | the last 200 lines of `backup.sh` |

1. On the host `kontext-backup-control.path` watches `settings.json` and `run-now` and starts
   `deploy/backup-control.sh apply`.
2. That takes from `settings.json` only `true`/`false` and a time that is exactly `HH:MM`, writes them as a drop-in
   into the timer (`kontext-backup.timer.d/time.conf`, time zone Europe/Berlin) and, for `run-now`, starts the backup.
3. `kontext-backup.service` calls `backup.sh` and writes the status at the start and at the end, also after an abort
   (`ExecStopPost`). The script takes a lock itself via `flock`, so even by hand or via cron two backups never run at
   the same time.

- **Safety:** the script enters the directory in the volume once, checks that it really is there, and afterwards
  works only with names inside it; writing goes via a file next to it and `mv -T`. So Kontext cannot redirect it to
  other paths via a link, not even by swapping the directory during a run.
- If `status.json` is missing or the host does not pick up a request within three minutes (or a run is more than six
  hours overdue), the app shows “Control isn’t set up on the server” or “The server isn’t responding”.

### Activity log { #protokoll }

Who changed what in Company admin is in the table `audit_log` (`server/db/schema/company.ts`): time, actor, action,
affected accounts and details. Actor and accounts are copied in with id, name and address, so an entry stays
readable after the account is gone. Rows are only added; the one thing that deletes them is the retention.

- **One place writes:** the middleware in `server/company/audit.ts` runs before every route under `/api/company`,
  the telephony's included. After a successful change it looks up the route in `DESCRIPTIONS` (`audit-people.ts`,
  `audit-settings.ts`) and adds one entry. A description names each field it takes from the request, so
  a new or unknown field never gets in by itself. Where the path has only an internal id, the route says who or
  what it was (`c.set("about", …)`).
- **No route is forgotten:** `audit.test.ts` compares every registered route that is not a GET with `DESCRIPTIONS`
  and `NOT_LOGGED`, and fails for a new one without either. `NOT_LOGGED` holds the routes that are no change of
  their own, with the reason: the SSO test, and the pieces of an uploaded file, which belong to the entry of
  `POST /migrations`.
- **What counts as done:** a refused change leaves no entry. Routes with several steps call `noted` or `applied`
  (`context.ts`) once Stalwart has taken one; if a later step fails, the entry is still written, with the detail
  `partly`. It lists what was intended, because Kontext cannot tell how far Stalwart got.

  If Stalwart's answer to
  the first step is lost, there is no entry, although Stalwart may have carried it out. A new SCIM token is `partly`
  although the answer is 200: it carries the only copy of the new token, and `oldKept` says why the old one may
  still work.
- **If writing the entry fails** (disk full), the change and its answer stay as they are: Stalwart already has the
  change, and the answer may hold a password that is shown only once. An error would only make the admin repeat it.
  The complete entry goes to the server's output instead (`Protokoll nicht geschrieben`).
- **Deleted items:** restoring or deleting your own (or those of a mailbox you are a member of) is not Company
  admin and leaves no entry; doing it for another account does.
- **Reading:** `GET /api/company/audit` (`person`, `area`, `before`, `limit`), page by page from the newest entry by
  its number, so that new entries do not shift the pages. The texts are in the app
  (`src/features/company/audit-text.ts`), which also builds the CSV: UTF-8 with a BOM, and a cell that a spreadsheet
  would run as a formula gets an apostrophe in front (`toCsv` in `src/lib/csv.ts`). There is no route that changes
  or deletes an entry.
- **Retention:** `company_setting` `audit_retention_days`, 90 days to 10 years, 365 if unset or unreadable. The
  server deletes older entries on save, on startup and hourly (`server/wiring/company.ts`).

## Migration { #umzug }

Under *Settings → Company → Migration* the boss fetches an employee's data from the old
system, in two ways. Both write with the server key into the new mailbox
(`server/migration/importer.ts`) and skip duplicates: mails with a known Message-ID,
contacts with the same name and same first address, events with a known UID. A migration
can therefore be repeated safely.

### Categories { #kategorien-beim-umzug }

Categories come along (`server/migration/categories.ts`): from Microsoft 365 the mails' Outlook
categories, with the color from `masterCategories` (for this the app additionally needs
`MailboxSettings.Read`; without it they get their own colors); via IMAP the keywords, Thunderbird's
`$label1`–`$label5` under their German names (“Wichtig”, “Arbeit”, …).

- If a category is missing in the new mailbox, it is created, until the mailbox has 30: categories that were there
  before always stay, and the migration names the first 100 without room (`categoriesLeftOut` in its numbers).
- Their mails still get the keyword, so a category created later under the same name shows on them, unless the name has
  no Latin letters or digits to build one from.
- The same goes for [additional mailboxes](architecture-mailboxes.md#weitere-postfacher).
- Not from Outlook files (PST): `readpst` writes out categories only for contacts and events, not for mails.

### Stalwart's upload quota { #upload-grenze }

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

### Connect a mailbox via IMAP (Gmail, GMX, WEB.DE, Telekom, IONOS, STRATO, your own server) { #postfach-verbinden-per-imap-gmail-gmx-webde-telekom-ionos-strato-eigener-server }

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
  address permanently connects it themselves as an [additional mailbox](architecture-mailboxes.md#weitere-postfacher).
  For Gmail, contacts and calendars come via the Google export (see below).

Migration and additional mailboxes share the sync of a folder
(`server/migration/folder-sync.ts`).

### Microsoft 365 { #microsoft-365 }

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

### Upload a file (Outlook PST, contacts as vCard, calendar as iCalendar) { #datei-hochladen-outlook-pst-kontakte-als-vcard-kalender-als-icalendar }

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
   [importing from a file](architecture-calendar.md#termine-aus-einer-datei). readpst only numbers events
   (“0x1268”); then Kontext derives the UID from the content.

The progress is stored in SQLite (`migration_job`); the file sits next to the
database under `migrations/` until the end and is deleted after a successful migration.

## Company logo { #firmenlogo }

Only with Stalwart Enterprise (`server/company/branding.ts`, in the company admin
`src/features/company/branding-section.tsx`; without a license the entry is missing, and the routes under
`/api/company/branding` answer 403). Stalwart itself sends the email reminder and
its emails about invitations (CalDAV, replies from the calendar, see [Invitations](architecture-calendar.md#einladungen)),
with its built-in templates and a logo (as a `cid:` image in the email). Kontext does not keep the
logo itself; it lives in Stalwart's singleton `x:Branding`, property `logo` (Enterprise only; struct
`Branding` in `crates/registry/src/schema/structs.rs` of stalwartlabs/stalwart v1.2.4). Null means
Stalwart's own.

Until 1.2.3 the logo was in `x:Enterprise`, and custom HTML templates for both emails existed
(`x:CalendarAlarm.template`, `x:CalendarScheduling.emailTemplate`). Stalwart 1.2.4 moves the logo
and deletes the templates on its first start (`server_logo()` and `templates()` in
`crates/common/src/manager/migrate/v1.rs`); since then the emails are styled only by the branding.

A logo whose stored value is longer than 350,000 characters (a file of about 256 KB as a `data:`
URI) is not moved but dropped: it fails `Branding::validate`
(`crates/registry/src/schema/structs_impl.rs`), and `server_logo()` then goes on without it.
Kontext offers the logo only, not the rest of `x:Branding` (accent color, footer text, dark logo).

Stalwart reads the branding when it needs it and forgets its cached copy itself when `x:Branding`
changes (`CacheInvalidation::Branding` in `crates/common/src/cache/invalidate.rs`), so Kontext
neither reloads the settings nor clears caches. For this the role `Kontext-Server` needs the
permissions `sysBrandingGet` and `sysBrandingUpdate`
([Installation](installation-company-admin.md#firmenverwaltung-einschalten)); if they are missing, the company
admin says to run the setup command again.

**Logo** (`src/lib/company-logo.ts`): Stalwart takes a `data:` URI, Base64 or an http(s) address
(`LogoSource::parse` in `crates/common/src/enterprise/logo.rs`) and checks it when it is saved: at
most 256 KB, PNG, JPEG, WebP or SVG, an SVG without scripts, event handlers or external references
(`validate_inline_image`, `validate_svg` in `crates/common/src/enterprise/brand/image.rs`).

For the emails Stalwart turns SVG and WebP into PNG. Kontext uploads the file as a `data:` URI and checks size and
type beforehand the way Stalwart does, the type by its content; a refused SVG comes back with
Stalwart's reason. A domain with its own logo (`x:Domain`, `branding`) keeps it.

## Storage { #speicherplatz }

The ring around your own picture (sidebar, on the phone the tab bar) shows the storage of your own mailbox
from `Quota/get` (RFC 9425, `octets`; with the mail capability in `using`, without which Stalwart 1.2.3 lists
no quota): yellow from 80 %, red from 95 % (`src/lib/storage.ts`); the tooltip
and the user menu give the numbers. Shared mailboxes have their own quota; it is shown as a bar at the bottom
of their folder list. The test data gives every user 5 GB.

## Exchange and ActiveSync (beta) { #exchange-und-activesync-beta }

Besides JMAP, Stalwart 1.2 also offers EWS, MAPI over HTTP, ActiveSync and Autodiscover on
the same mailboxes, calendars and contacts (`x:Exchange` in
`crates/registry/src/schema/structs.rs`, routing in `crates/common/src/config/exchange.rs` and
`crates/http/src/request.rs`). The company admin toggles `x:Exchange.enable` and reloads the
settings with `ReloadSettings` (`server/company/exchange.ts`); when the switch is off,
Stalwart rejects EWS, MAPI, OAB and ActiveSync, while `/autodiscover` keeps answering classic
IMAP/SMTP autodiscover (`crates/http/src/request.rs`). Caddy passes `/autodiscover`,
`/EWS`, `/mapi`, `/oab` and `/Microsoft-Server-ActiveSync` through to Stalwart without buffering (`flush_interval -1`).

Rules that Outlook creates over Exchange are stored by Stalwart as `x:MailRule` in the script `managed`;
Kontext's own rules script includes `managed` (`server/rules/filters.ts`), so that both
rule sets can run side by side (still to be tested with real clients).
