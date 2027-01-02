---
title: "Company admin: accounts"
description: >-
  How Company admin manages accounts in Stalwart: roles, edition and license, masked addresses,
  deleted items, offboarding and Exchange.
---

# Company admin { #firmenverwaltung }

Accounts, roles and licenses, masked addresses, deleted items and accounts, sign-out after inactivity,
departure, and Exchange.

Under *Administration* the boss manages employees and shared mailboxes. This does not go through JMAP with the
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

## Accounts and roles { #konten-und-rollen }

- **Who may:** accounts with the Stalwart role `Firmenverwaltung (Kontext)` in addition to the role *User*. The role
  has no rights in Stalwart, it is only the marker; Kontext creates it the first time someone signs in. Your own account cannot take the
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

## Edition and license { #edition-und-lizenz }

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

## Masked addresses { #maskierte-adressen }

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

## Deleted items { #geloschte-elemente }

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

## Deleting and restoring accounts { #konten-loeschen }

In `server/company/deleted-accounts.ts`.

- “Delete account” exists only with Stalwart Enterprise (otherwise `DELETE /api/company/employees/:id` answers 403,
  and the app does not show the button); in Community offboarding remains.
- It is `x:Account/set` destroy (right `sysAccountDestroy`). Stalwart removes the account immediately, revokes its
  shares and schedules a `DestroyAccount` task that deletes the data (`schedule_account_destruction`,
  `crates/jmap/src/registry/mapping/principal/mod.rs`).
- Without a license, or without `archiveDeletedAccountsFor` in `x:DataRetention`, the task is due immediately; with a
  license that much later (`deleted_accounts_retention`, `crates/common/src/enterprise/config.rs`).
- **The list of deleted accounts** is the still pending tasks: `x:Task/query` with `{"@type": "DestroyAccount"}` and
  `x:Task/get` via back-reference, which adds `due` (`query.rs` and `mod.rs` in
  `crates/jmap/src/registry/mapping/task/`).
- **Restoring** means destroying the task (`x:Task/set` destroy, rights `sysTaskDestroy` and `taskDestroyAccount`):
  Stalwart recreates the account under the old id with only name and domain and rebuilds the shares (branch
  `Task::DestroyAccount` in `task/mod.rs`; without a license “Account recovery is not supported in this deployment”).
  Kontext then sets a new password and the shared mailboxes from the task (`memberGroupIds`).
- The company admin changes the retention with `x:DataRetention/set` and `ReloadSettings`.
- The routes under `/api/company/deleted-accounts` answer 403 without Enterprise, without asking Stalwart; the app
  only requests them with Enterprise.

## Sign out after inactivity { #abmelden-bei-untatigkeit }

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

## Offboarding and availability { #austritt }

- **Offboarding:** disable access, hand the mailbox over to a colleague (all folders via `shareWith` with all rights
  except sharing), forward new mails and reply automatically once a day. Forwarding and reply are one Sieve script
  (`kontext-austritt`, `redirect` and `vacation`), because Stalwart runs only one active script per account; it
  replaces out-of-office reply and rules until access is enabled again (see
  [Rules](architecture-rules-search.md#regeln)). Nothing is deleted.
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
