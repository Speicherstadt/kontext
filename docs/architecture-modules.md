---
title: "Tasks and boards"
description: >-
  How tasks work in Kontext: storage, boards and columns, links to mail, contacts and events,
  reminders and CalDAV access.
---

# Tasks { #aufgaben }

Tasks and boards in Kontext and how they connect to mail, contacts, the calendar and CalDAV apps.

Tasks (`src/features/tasks/`, server `server/tasks/`) live in Kontext's SQLite (`tasks`,
`task_links`): Stalwart knows tasks only as CalDAV VTODO, without links to mails, columns
or order.

- **Who they belong to:** every task belongs to an account – your own mailbox or a
  shared one like info@. `/api/tasks` returns all tasks of the accounts in the signed-in
  person's JMAP session; anyone who can do more than read the mailbox may create, change and delete.
  Anyone assigned a task also sees and changes it on a colleague's own
  board; only she may move and delete it there. Done tasks stay in the lists for 30 days.
- **Views:** “My tasks” are those assigned to me and those in my own mailbox without an
  assignee; “Today” includes overdue ones, and tasks done today stay listed, crossed out. One
  board per mailbox (and project) with the columns Open, In progress, Waiting, Done (`status`);
  the order is `position`, and dragging places a task between its neighbors.
- **Boards for projects:** besides its board, an account has further ones (`task_projects`, id `p-…`,
  at most 50 per account); a task sits on one of them (`project_id`) or, without one, on the
  account's board. Anyone who sees the mailbox sees its projects; anyone who may write to it may create, rename and delete
  them (`/api/tasks/projects`).

  A board is named by its
  key everywhere (`boardKey`: project id, otherwise account id) – in the URL (`?board=`), for the columns
  and under `/dav/`. A project belongs to exactly one account: moved to another account,
  a task lands on that account's board unless a project there is named. When a project is deleted, its
  tasks go to the account's board, into the same column if it exists there,
  otherwise to “Open”.
- **Custom columns:** “Columns” on the board renames, adds (up to ten), reorders and deletes
  (`task_boards` for an account's board, `task_projects.columns` for a project; JSON). “Open” stays first, “Done” last, only “Done” counts as finished;
  custom columns are named `c-…`. Tasks of a deleted column and tasks that move to a board
  without their column land in “Open”.

## Priority and repeat { #prioritaet }

- **Priority and card order:** `priority` is `high`, `medium`, `low` or null (none); CalDAV writes
  `PRIORITY` 1, 5 or 9 and reads 1–4 as high, 5 as medium, 6–9 as low, 0 or none as no priority
  (RFC 5545, 3.8.1.9). A board's card order is `manual` or `priority`
  (`sort` in `task_boards` and `task_projects`, null = manual), sent next to the columns as
  `sorts` in `GET /api/tasks` and set with `PUT /api/tasks/boards/:key/sort` under the same rights
  as the columns. Setting it leaves the columns as they are.
- **Repeat:** daily, on weekdays, weekly, monthly, yearly (`repeat`). Once it's done,
  the server immediately creates the next one – open, steps unchecked, due on the next date
  after the old due date, but never in the past (`nextDue`); the reminder keeps
  its offset in local time. The done one no longer repeats afterwards, so
  reopening it does not create a duplicate.

## Links to mail, contact and event { #aufgaben-verknuepfen }

- **From a mail:** “Task” in the toolbar (key `t`): title from the subject without
  “AW:/Re:”, linked to the mail and its conversation (`threadId`); on request the
  mail is archived afterwards (the browser remembers this). The mail shows its task in the list and the
  reading pane.
- **From several mails:** “Create tasks” in the selection bar makes one task per
  mail, with a shared date, assignee and board. If the other party of the mail has a
  contact card, it is linked too (also for a single mail).
- **On the contact:** the tasks linked to the card or to a mail the
  person sent or received (From, To, Cc, any address on the card), no matter how old and in
  which mailbox – your own or a shared one you can open
  (`src/lib/task-context.ts`).

  Instead of searching the mails with the person, the app looks the other way round,
  at the mails tasks point to: one `Email/get` with `from`, `to`, `cc` per account
  (`participants` in `src/jmap/correspondence.ts`), at most 500 per account, those of the most recently
  changed tasks first; all contacts share the result. A mail is identified by account
  and id, not only by the conversation. “Task” creates a linked one.
- **On the event:** “Task for the appointment” in the event (desktop and phone) opens the dialog with the
  event's title and links it (`kind: "event"`, `eventLink`); the task shows the event
  with date and time, and a click opens it in the calendar. Because the calendar only finds what it is
  currently showing, the link carries the event's date in `threadId` (for mails, the
  conversation); for a series it is that one occurrence.

## Calendar, bell and push { #aufgaben-erinnern }

- **In the calendar:** my open tasks on their due date, overdue ones on today, in red;
  in week and day view at their time in the grid next to the events, without a time (and overdue)
  among the all-day ones. Checking off with “Undo” (the circle is small, the hit area around it
  larger, so a click next to it does not open the task); can be hidden under “My calendars”
  (the browser remembers this like hidden calendars).
- **In the bell:** “Newly assigned” – what someone else has assigned to me in the last 7 days
  (`assigned_by`, `assigned_at`; unseen ones count toward the dot on the bell) – and “Tasks
  due” from today and before.
- **Push:** anyone who assigns a task to someone else sends them a notification.
- **Reminder** (`remind_at`; “Remind” in the task and already in the “New task” dialog, which sends it along on
  creation):
    - at the due time, 15 minutes or an hour before, in the morning, the day before, or custom
    - the server checks every minute (`server/tasks/notices.ts`, `REMINDER_TICK_MS`) and sends it once
      (`reminded_at`), even with the app closed
    - to the assignee, or without an assignee to the person who created the task
    - if the date is moved, the reminder moves along

## In other apps (CalDAV) { #caldav }

Kontext offers the boards under `/dav/` as task lists (RFC 4791, VTODO only; `server/dav/`), at the address
from settings.

- **Lists:** one per board you have, “Meine Aufgaben (Kontext)” and “Aufgaben info@”, a project as
  “Baustelle Hoffmann (Kontext)” or “… (info@)”.
- **Sign-in** with mail address and password; Kontext queries Stalwart's JMAP session with them and caches the
  answer for one minute (so a locked account takes effect at most a minute later).
- **Methods:** clients read via PROPFIND (with `getctag` and `sync-token`) and REPORT
  `calendar-multiget`/`calendar-query`/`sync-collection`, write with PUT (`If-Match` on the ETag) and delete
  with DELETE.
- **Fields that go back and forth:** title, note, due date, done, repeat (`RRULE`, only what Kontext knows)
  and reminder (`VALARM`). Due times go out in UTC; incoming ones are read in the zone of the `TZID`, without a
  zone or with an unknown one as Berlin time.
- “In progress” is `IN-PROCESS` in the client and in Kontext the first column after “Open”.
- Checklist and links stay in Kontext. Whatever a client creates keeps its file name and its UID
  (`dav_name`, `dav_uid`).

**`sync-collection`** (RFC 6578, `server/dav/sync.ts`):

- The sync token is the board's ctag as a URI (`urn:kontext:sync:<ctag>`; the ctag is a hash over the ID and
  modification time of every listed task).
- Kontext keeps no change log; instead the server remembers in memory which tasks with which ETag a board had
  for the last 50 issued tokens. With one of them it compares that state with today's: new and changed tasks
  come with ETag (and with content on request), vanished ones (deleted or done for more than 30 days) as 404.
- A token it does not know (any more), for example after a restart, it rejects with `DAV:valid-sync-token`;
  the client then does one full resync (RFC 6578 §3.2), as it always would without `sync-collection`.

**App passwords** (`server/dav/app-passwords.ts`, table `app_password`): with two-step verification,
Thunderbird and the phone do not ask for a code, so you create a password per app.

- **Creating** (*Settings → Tasks in other apps*, `/api/app-passwords`): Kontext asks for password and code
  again, signs in to Stalwart with them and keeps the tokens in a session of its own (like an
  [access key for agents](architecture-agents.md#agenten-mcp)).
- The password is shown only once and stored only as SHA-256 (random, about 100 bits, so a slow hash would
  gain nothing).
- **Signing in:** `/dav` recognizes it by its form (five groups of four) and its hash, checks the mail
  address with it and fetches the session with that session's token; “last used” is updated at most once a
  minute. It does not work for signing in to Kontext: that goes to Stalwart, which does not know it.
- **Revoking** deletes the session along with the tokens; the check runs on every request, so a revoked
  password fails immediately. A wrong or revoked one goes to Stalwart like any other password and counts
  toward the failed attempts.

## Quick entry and live updates { #schnelleingabe }

- **Quick entry** (`src/lib/tasks.ts`): a shortcut `!hoch`, `!mittel` or `!niedrig` (or `!high`, `!medium`,
  `!low`) anywhere sets the priority and is removed from the title. A last word “heute”/“today”, “morgen”/“tomorrow”,
  “übermorgen” (the day after tomorrow), a weekday in German or English or a date like “30.10.” becomes the due date.

  Words and shortcuts are tables (`DAY_WORDS`, `PRIORITY_SHORTCUTS`) with one lookup, independent of the interface
  language; a new word is an entry. A date that does not exist (“31.4.”,
  “29.2.” outside a leap year) stays part of the title; the server only accepts
  real calendar days as due dates.
- **Sync within the team:** after every change the server reports via the
  [live connection](architecture-calls.md#live-verbindung) which board has changed; everyone who can open this mailbox,
  and the assignees, reload the tasks. The app shows your own changes immediately and corrects
  them if the server says otherwise.
