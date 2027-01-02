---
title: "Server health, backup and activity log"
description: >-
  What Company admin shows about the server: health, control of the backup, the activity log and the
  storage that is used.
---

# Server health, backup and activity log

What Company admin shows about the running server (health, backup, activity log), and the storage each
person sees.

## Server health { #serverzustand }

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
- Kontext does not set up email notifications (Stalwart's `x:Alert`): Stalwart checks them every five minutes
  and sends one mail when the condition starts to hold, the next only after it stopped holding in between or
  Stalwart restarted (`crates/common/src/enterprise/alerts/mod.rs`).

## Backup control { #backup }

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

## Activity log { #protokoll }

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

## Storage { #speicherplatz }

The ring around your own picture (sidebar, on the phone the tab bar) shows the storage of your own mailbox
from `Quota/get` (RFC 9425, `octets`; with the mail capability in `using`, without which Stalwart 1.2.3 lists
no quota): yellow from 80 %, red from 95 % (`src/lib/storage.ts`); the tooltip
and the user menu give the numbers. Shared mailboxes have their own quota; it is shown as a bar at the bottom
of their folder list. The test data gives every user 5 GB.
