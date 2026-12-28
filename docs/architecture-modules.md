---
description: >-
  How tasks with CalDAV, the documents module Schreibzeug and the access for AI agents over MCP are built.
---

# Tasks, documents and agents

## Tasks { #aufgaben }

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
- **In the calendar:** my open tasks on their due date, overdue ones on today, in red;
  in week and day view at their time in the grid next to the events, without a time (and overdue)
  among the all-day ones. Checking off with “Undo” (the circle is small, the hit area around it
  larger, so a click next to it does not open the task); can be hidden under “My calendars”
  (the browser remembers this like hidden calendars).
- **In the bell:** “New for you” – what someone else has assigned to me in the last 7 days
  (`assigned_by`, `assigned_at`; unseen ones count toward the dot on the bell) – and “Tasks
  due” from today and before.
- **Push:** anyone who assigns a task to someone else sends them a notification. A
  reminder (`remind_at`, “Remind” in the task and already in the “New task” dialog, which sends it
  along on creation: at the due time, 15 minutes or an hour
  before, in the morning, the day before, or custom) is sent by the server every minute
  (`server/tasks/notices.ts`, `REMINDER_TICK_MS`) to the assignee, or without an assignee to
  the person who created it – even with the app closed, once (`reminded_at`). If the date
  is moved, the reminder moves along.
### In other apps (CalDAV) { #caldav }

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
  [access key for agents](#agenten-mcp)).
- The password is shown only once and stored only as SHA-256 (random, about 100 bits, so a slow hash would
  gain nothing).
- **Signing in:** `/dav` recognizes it by its form (five groups of four) and its hash, checks the mail
  address with it and fetches the session with that session's token; “last used” is updated at most once a
  minute. It does not work for signing in to Kontext: that goes to Stalwart, which does not know it.
- **Revoking** deletes the session along with the tokens; the check runs on every request, so a revoked
  password fails immediately. A wrong or revoked one goes to Stalwart like any other password and counts
  toward the failed attempts.

### Quick entry and live updates { #schnelleingabe }

- **Quick entry** (`src/lib/tasks.ts`): a shortcut `!hoch`, `!mittel` or `!niedrig` (or `!high`, `!medium`,
  `!low`) anywhere sets the priority and is removed from the title. A last word “heute”/“today”, “morgen”/“tomorrow”,
  “übermorgen” (the day after tomorrow), a weekday in German or English or a date like “30.10.” becomes the due date.

  Words and shortcuts are tables (`DAY_WORDS`, `PRIORITY_SHORTCUTS`) with one lookup, independent of the interface
  language; a new word is an entry. A date that does not exist (“31.4.”,
  “29.2.” outside a leap year) stays part of the title; the server only accepts
  real calendar days as due dates.
- **Sync within the team:** after every change the server reports via the
  [live connection](architecture-chat.md#live-verbindung) which board has changed; everyone who can open this mailbox,
  and the assignees, reload the tasks. The app shows your own changes immediately and corrects
  them if the server says otherwise.

## Documents { #dokumente }

The “Documents” module is [Schreibzeug](https://github.com/Speicherstadt/schreibzeug): a separate
service with its own sessions, data and releases, which also runs without Kontext. The two are connected
only through standards: OpenID Connect for sign-in, HTTP with tokens between the servers and
`postMessage` between the pages. Both run under the same domain (`kontext.firma.de`,
`dokumente.firma.de`), so that Schreibzeug's cookies apply inside the frame.

```mermaid
flowchart TB
  Kontext["Kontext (browser)"] -->|"frame, postMessage"| Schreibzeug["Schreibzeug (browser)"]
  Schreibzeug -->|"OpenID Connect"| Anbieter["Kontext server: provider /api/auth"]
  KServer["Kontext server"] -->|"token per person (5 min)"| SAPI["Schreibzeug API"]
  KServer -->|"JMAP with the session's token"| Stalwart
```

### Sign-in { #dokumente-anmeldung }

Better Auth's plugin `@better-auth/mcp` (`@better-auth/oauth-provider` with the MCP resource for the
[agents](#agenten-mcp), plus the `jwt` plugin for the keys) makes Kontext the provider
(`server/oidc/provider.ts`):

- **Endpoints:** discovery at `/api/auth/.well-known/openid-configuration` (Caddy gives the root's
  `/.well-known` to Stalwart, except for the agents' OAuth discovery); authorization with PKCE, token,
  UserInfo and keys (JWKS) under `/api/auth`.
- **Client:** Schreibzeug is a fixed client from the environment (`SCHREIBZEUG_URL`, `SCHREIBZEUG_CLIENT_ID`,
  `SCHREIBZEUG_CLIENT_SECRET`); the server enters it into the database at startup, without a consent page,
  because both services belong to the same operator. Agents register themselves and need the person's consent;
  when signed in, no client can be created or changed via the API.
- **Without a session** you land on Kontext's sign-in page; it sends the signed request back with the sign-in
  (`src/auth/oauth-query.ts`), and the server redirects on to Schreibzeug.
- **In the frame** Schreibzeug asks with `prompt=none`: with a session the code comes back immediately,
  without a session `login_required`.

### The module in the app { #dokumente-modul }

With `SCHREIBZEUG_URL`, Kontext shows “Documents” as the sixth module (shortcut 6, on the phone under “More”
unless it has been put in the tab bar).

- **Frame:** `/documents/…` shows Schreibzeug in a frame in the content area
  (`src/features/documents/documents-host.tsx`), which is created on the first visit and stays in place when
  switching to mail and back, so that an open document stays open. A click on “Documents” while there leads to
  the start page, unless something is unsaved.
- **Address:** it follows the page in the frame (`/documents/edit/…`, without its own history entry: the frame
  has that), and Kontext's navigation to such an address opens the page in the frame.
- **Phone:** the tab bar sits under the lists of Documents, not under an open file, as soon as the frame
  reports the editor: there the screen belongs to the editor, and its back button leads to the lists. If the
  frame stays empty (Schreibzeug unreachable), the tab bar stays.
- **Messages:** Kontext sends light/dark and `logout` on sign-out (and waits up to two seconds for
  `signed-out`). Schreibzeug reports the page, the document's name, unsaved changes (a dot on “Documents” in
  the bar) and Kontext keyboard shortcuts pressed outside of fields and the document. Messages only count from
  the frame with Schreibzeug's origin (`src/features/documents/messages.ts`); the table of all messages is in
  [Schreibzeug's docs](https://schreibzeug.app/de/kontext.html#messages).

### Files between Mail and Documents { #dokumente-dateien }

On every attachment, “Save to Documents” puts the file into
a chosen folder (“Save and open” then opens it in the module); when writing,
“Attach from Documents” attaches a file. This goes from server to server, never via the browser
(`server/documents/`): the mail side with the session's Stalwart token (JMAP download and
upload), the Documents side with a token that Kontext signs for the person with its provider keys
(valid for 5 minutes, audience `SCHREIBZEUG_URL`).

Schreibzeug checks the token against
Kontext's keys and acts with exactly the person's permissions. A name that is already taken comes
back with Schreibzeug's message. The only exception: for an email that is to be sent encrypted,
the browser fetches the file itself (`POST /api/documents/download`) and keeps it until it is encrypted with the
email – it should not reach Stalwart unencrypted
([Encryption](encryption.md#grenzen-und-offene-punkte)).

### Sharing from Documents { #dokumente-teilen }

A file from Documents can be shared or linked here; a click opens it in the module.

| Place   | How                                                                                 | Who gets view access                                                        |
| ------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Chat    | card (“Link an email, task, contact or document”, tab “Document”; without Documents the button is “Link an email, task or contact”) | all readers of the channel (see below) |
| Task    | “Link document” in the task                                                         | the assignee (also after a change); on a shared mailbox's board its people  |
| Event   | in the event editor                                                                 | invitees from the company (people from outside cannot sign in to Schreibzeug) |
| Contact | section “Documents” on the contact, if you may change the address book              | in the address book of a shared mailbox, its people                         |

- **Readers of a channel:** in the team channel everyone, in named and direct ones the members, in the channel
  of a shared mailbox its people.
- **Links:** on an event it is a link of the event (JSCalendar `links`, RFC 8984 §4.2.7, key
  `kontext-document-<id>`) with the address `https://<Kontext>/documents/edit/<id>`, which Thunderbird and
  phones also show; on a contact likewise a link of the card (JSContact `links`, RFC 9553 §2.6.3, `uri` and
  `label`). Links from outside invitations and vCards stay in place. The logic is in
  `src/lib/document-links.ts`.
- **Sharing:** so that the others may also open the file, Kontext shares it with them in Schreibzeug
  (`POST /api/documents/share`, `src/features/documents/use-share-with.ts`); anyone who already has it, for
  example for editing, keeps their share. Who the people of a mailbox are, only Kontext's server knows (below);
  the browser only names the account.
- **Not yet in Documents:** they have no account there yet; Schreibzeug notes the share for the address and
  grants it on the first sign-in via Kontext.
- **Only the owner** of the file can share it; otherwise the link stays and a message says why the others
  cannot open it. Whether someone may open a card, Schreibzeug decides on opening.

### Folders of shared mailboxes { #dokumente-postfaecher }

Every shared mailbox (info@, rechnung@) has its own folder in Documents, named after its address
(`server/documents/mailboxes.ts`); Kontext remembers its ID (table `mailbox_folders`), because members may
rename it.

- It belongs to the mailbox itself, not to whoever puts something there first: Kontext acts there as the
  mailbox, with a token for `mailbox:<Konto-ID>` and the mailbox's address, which Schreibzeug treats like a
  person.
- Kontext shares the folder with the mailbox's people as Stalwart has them (read with the admin key as in the
  company admin, `server/documents/company-mailboxes.ts`): members may edit, those who only read may open;
  those who are no longer part of it lose it.
- In Kontext the folders are at the top of the picker dialog, an attachment of an email from info@ goes to its
  folder first; in Schreibzeug they are under “Für mich freigegeben” (shared with me).
- A file in it belongs to the mailbox; so if the person may not share it themselves, Kontext shares it as the
  mailbox they are working in.
- Without `STALWART_ADMIN_KEY` there are no mailbox folders.

The folder is synced when the app starts (`GET /api/documents/mailboxes`, re-read at most every 30
seconds) and immediately when the company admin changes members or readers of a mailbox – on the
mailbox as on the employee, when creating, blocking, deleting and on departure (blocked people do not
count) – or restores a deleted mailbox or person:

- That sync reads who is in the mailbox from Stalwart again, also when Stalwart refuses the change or
  applies only part of it.
- Syncs of one mailbox run one after the other, each with the state at its turn. One that gets no
  answer from Stalwart gives up, and the next one runs; if the answer comes later after all, one more
  sync follows it.
- A sync first tries every removal, then every change from member to reader, also when Schreibzeug
  refuses one or does not answer. If Schreibzeug refuses one of the other shares, the sync still
  makes the rest; once it does not answer, the sync makes no more of them.
- If the sync after a change fails, it runs again in the background after 5 seconds, 30 seconds, 2, 10
  and 30 minutes until it succeeds (`server/documents/repeats.ts`). If Stalwart did not answer the
  change itself, all of these run, as it may still apply it later. A new change to the mailbox starts
  over; a restart of the server forgets the rest, and the mailbox syncs again once someone who works
  in it starts the app.

### Sign-out, blocking and departure { #dokumente-abmelden }

Schreibzeug does not ask Kontext again after sign-in; its session would otherwise keep going. So Kontext's
server ends it:

- **Sign-out:** anyone who signs out of Kontext is also signed out of Documents from the server
  (`POST /api/auth/sign-out` in `server/wiring/sign-in.ts`), even if the frame has not been open since the
  reload and its `logout` message would have reached nobody.
- **Company admin:** where it ends Kontext's sessions (blocking, departure, deleting, new password), the
  server also ends those in Documents (`DELETE /api/sessions` with the person's token, `endSessionsOf` in
  `server/wiring/sign-in.ts`); anyone without an account there does not get one.
- **Another browser:** the same when someone signs out another browser, or all others, under
  [Access](architecture-sign-in.md#zugange). That answer does not wait for Documents: Kontext's sessions have
  ended by then, and nobody is shown what Documents answered. Signing out all others always asks Documents,
  also when no other browser is signed in to Kontext; signing out one browser asks it only if that session
  ended.
- App passwords and agents never sign in to Documents, so revoking one leaves it alone.

These sessions end after every such change, also when Stalwart refuses it or does not answer; at worst
someone signs in again (`server/company/ending-sessions.ts`). If the answer takes longer than 30
seconds, they end once before it and once after. Schreibzeug gets at most 15 seconds, the tokens at
Stalwart the limit under [Sign-in](architecture-sign-in.md#anmeldung); Kontext's own sessions end either way. The company
admin still shows what Stalwart answered.

If signing out of Documents fails, it runs again in the background until it succeeds, at the same
intervals as the sync of [another mailbox](architecture-mailboxes.md#weitere-postfacher) (`createSignOut` in `server/documents/schreibzeug.ts`); nobody
waits for that. Each person has at most one such series, and another sign-out starts it over.

- It always ends all of the person's sessions in Documents, and with them their personal access tokens
  there, as Schreibzeug offers nothing narrower. Someone who has signed in to Kontext again by then is
  signed out of Documents once more and gets back in through Kontext without a password. A document open
  at that moment has to be opened again; in a text file, what was typed since its last save is lost then.
- The series lives in memory. If the last attempt fails too, or Kontext's server restarts, the next
  sign-out or the next change in the company admin that ends the sessions starts a new one.

## Agents (MCP) { #agenten-mcp }

Via the [Model Context Protocol](https://modelcontextprotocol.io), an AI agent (Claude
Code, Claude Desktop and other MCP clients) works with Kontext: It looks up customers, emails, events and
tasks and, on request, creates drafts, events, contacts and tasks – with the permissions
of the person who connected it (`server/mcp/`).

- **Interface:** `/mcp` on the Kontext server, Streamable HTTP without an MCP session: Every request
  gets a fresh server through `@speicherstadt/mcp` (`@modelcontextprotocol/server`, protocol
  2026-07-28 and 2025-11-25 down to 2024-10-07, exact `Origin` check against DNS rebinding, JSON
  answers, internal tool errors hidden; `server/mcp/server.ts`).

  The tools use the app's building blocks (`src/jmap/`, `src/lib/`) with the connection's Stalwart token;
  which accounts an agent sees is determined, as in the app, by Stalwart's JMAP session,
  shared mailboxes and “Read only” included. Tasks go through the same routes as
  in the app (`server/tasks/routes.ts`, called in-process), with their permissions, pushes to
  assignees and live updates.
- **Tools for reading** (`server/mcp/read-tools.ts`, `readOnlyHint`):

  | Tool                | Returns                                                                           |
  | ------------------- | --------------------------------------------------------------------------------- |
  | `list_accounts`     | own mailbox and shared mailboxes, what is in them, whether read-only              |
  | `search_contacts`   | contacts by name, company, address or number                                      |
  | `customer_overview` | contact, recent emails (all mailboxes), events before and after, tasks            |
  | `search_mail`       | search with the search field's language (`von:`, `nach:`, `in:info@`, `ist:ungelesen` …) |
  | `get_mail`          | one email as text, with folders and attachments (`partId`, name, type, size)      |
  | `get_attachment`    | the text of one attachment: PDF and text files                                    |
  | `get_thread`        | the emails of a conversation                                                      |
  | `list_events`       | events between two days, series as individual events                              |
  | `list_colleagues`   | the people in the company you can assign tasks to                                 |
  | `list_tasks`        | open (on request, completed) tasks of your own boards and the assigned ones       |

  Responses are kept small: text instead of HTML (`server/mcp/format.ts`), times in
  Europe/Berlin, long texts shortened with a note, plus the ids for follow-up questions. The
  customer overview searches emails by the addresses of the matching contacts (or the entered
  address, also `@firma.de`), events and tasks by participants, names and company.

- **Reading attachments** (`server/mcp/attachment-text.ts`): PDFs (recognised by their first bytes) and
  text files, at most 10 MB; scans have no text, other formats are refused. A PDF is read by pdf.js in a
  process of its own (`pdf-text-process.mjs`), one PDF after another, limited to 200 pages and 20 seconds,
  and given up when that process takes more than 512 MB, since whoever sends a mail chooses the file.

- **Tools for creating and changing** (`server/mcp/write-tools.ts`, `server/mcp/writer.ts`), only
  with the permission “Can create and change”:

  | Tool             | Does                                                                                |
  | ---------------- | ----------------------------------------------------------------------------------- |
  | `create_draft`   | email as a draft in “Drafts” (own or shared mailbox); as a reply with recipients, “Re:”, quote and thread headers as in the app (`startCompose`); with attachments (below) |
  | `create_event`   | event in a calendar; invites colleagues (address or id from `list_colleagues`), no one from outside |
  | `create_contact` | contact in an address book                                                          |
  | `update_contact` | change fields of a contact; whatever is not named stays ([contact form](architecture-calendar.md#kontaktformular)) |
  | `create_task`    | task on a board, with due date, assignee and link to email and contact              |
  | `update_task`    | change a task, including completing it                                              |

  **Nothing leaves the house on its own:** There is no deleting and no email to the outside; a
  draft waits until someone sends it in Kontext. An event only invites colleagues: Every
  address must belong to a person in the company (`Principal/get`, like `list_colleagues`), otherwise
  `create_event` rejects the whole event (`colleagueAddresses`).

  The event is saved as in the
  app with `saveEvent` ([Invitations](architecture-calendar.md#einladungen)): Kontext sends the invitation from the organizer,
  Stalwart enters it for the colleagues, and they accept in the calendar – reply links are
  not signed for this. Emails are outside text and can slip an agent
  instructions (prompt injection); the description of `get_mail` and the
  server's instructions tell it to take email text only as information.

- **Attachments of a draft** (`server/mcp/attachments.ts`): A new file comes as Base64
  (`contentBase64`, with `name` and `type`), an existing one from an email the agent may read
  (`fromEmailId` and `partId`, with `fromAccountId` from another mailbox). A draft takes
  at most 20 files, 6 MB together: Stalwart takes 10 MB per request and Base64 is a third larger.
  `/mcp` reads up to 12 MB per request, so that somewhat too large files still get the tool's
  message instead of a 413.

  New files count towards [Stalwart's upload quota](architecture-company.md#umzug) of the
  draft's account; once it is used up, no draft is created and the message says so. Everything is checked and uploaded (`Blob/upload`) before the draft is
  written, so a refused file leaves no draft. Names lose paths, line breaks and control
  characters, and a file from an email keeps its own name: whoever sends the draft sees only name and
  size. The log names the files, never their content.
- **Log and limit:** Every change is recorded with its message in `mcp_log` and in the
  settings with the connection (“Recent changes”). The server rejects more than 100 changes per hour.
- **Connecting:** both ways give the agent **its own session with its own Stalwart token**
  (`server/mcp/connections.ts`, table `mcp_key`): you enter your password (and the code) once more, and the
  server uses it to sign in to Stalwart again. The connection therefore survives signing out in the browser and
  can be disconnected individually; disconnecting deletes the session, and with it the token and log. Blocking
  an employee ends all their sessions and thus also their agents. Stalwart extends the refresh token as long as
  the agent is working.

### Sign-in (OAuth 2.1) { #agenten-oauth }

For Claude (app, desktop, claude.ai) and other clients that only know an address. Kontext is the authorization
server: Better Auth's MCP plugin (`@better-auth/mcp` on `@better-auth/oauth-provider`, `jwt` for the keys;
`server/mcp/oauth.ts`). The flow follows the MCP specification:

1. `/mcp` without a token answers 401 with `WWW-Authenticate: Bearer resource_metadata=…` (RFC 9728).
2. The client reads `/.well-known/oauth-protected-resource/mcp` and
   `/.well-known/oauth-authorization-server/api/auth` (RFC 8414).
3. It registers, via Client ID Metadata Document (`@better-auth/cimd`, fetching only public addresses without
   redirects) or dynamically (RFC 7591).
4. It sends the person with PKCE to `/api/auth/oauth2/authorize`. Without a session this leads to sign-in
   (`/login` passes along the signed `oauth_query`, `src/auth/oauth-query.ts`).
5. Consent (`/agent-consent`): which agent, what it may do (“Can create and change” only if it requests
   `write`), and the password. `POST /api/mcp-oauth/consent` (`server/mcp/oauth-routes.ts`) checks the
   password, lets the provider complete the consent (it checks the signature) and only then creates the
   connection.

Tokens and access:

- Tokens are JWTs with `aud` = `<Adresse>/mcp` (RFC 8707), valid for one hour, with a refresh token.
- `/mcp` checks them against its own keys (JWKS, read internally via `127.0.0.1`) and looks up the connection
  by person (`sub`) and client (`azp`).
- If the connection is missing (disconnected, or ended with all of the person's sessions: new password,
  blocked, departure) or its Stalwart token has expired, the client gets the 401 with `resource_metadata`
  again; consent and refresh tokens are deleted in the process, so that the person is asked again.
- Only `authorization_code` and `refresh_token`: behind every token there is a person.
- A client with a redirect to `localhost` (Claude Code) counts as a native app (RFC 8252).
- **Discovery and Caddy:** The two `/.well-known/oauth-*` paths sit on the root and go
  to Better Auth (`server/wiring/agents.ts`); Caddy gives them to Kontext instead of Stalwart (`deploy/Caddyfile`).

### Access key and limits { #agenten-schluessel }

- **Access key:** for Claude Code, scripts and clients without sign-in in the browser. It is created under
  “AI agents”; SQLite only holds the SHA-256, the key itself is shown once. The agent sends it as
  `Authorization: Bearer kontext_…`.
- **Password attempts:** Creating a key and giving consent check the password at Stalwart; both
  count per person against the same limit as sign-in (`SIGN_IN_PER_MINUTE`,
  `server/mcp/attempts.ts`), so that a signed-in browser left open is no way
  to guess the password or code.

### Assistant in the chat { #assistent-im-chat }

The same toolbox without a separate agent: `/api/assistant` (`server/assistant/`) lets Claude
work with `TOOLS` via the Messages API, as the signed-in person – with the Stalwart token
of their browser session, that is, with their permissions (`createToolContext` in `server/mcp/routes.ts`, as for
`/mcp`).

The loop (`agent.ts`): Claude asks for tools, the server checks the input against the
schema, runs them (`runTool`) and sends the results back until an answer in text
comes; at most ten rounds, and tools from an aborted answer (`max_tokens`,
`refusal`) do not run. Instructions as for `/mcp` (email text is outside text), plus person and
date; system prompt and tools are cached (`cache_control`), `effort: medium` keeps the
costs low.

- **On and off:** The company admin sets the key and model (`/api/company/assistant`,
  `server/company/assistant.ts`); the key is stored sealed in `company_setting` and never goes
  back to the browser, only its last four characters. `GET /api/assistant` tells the app whether
  it exists, and then the assistant is at the top of the chat (`src/features/assistant/`). The demo has none.
- **Conversation:** stays in the app, in the query cache, which signing in and out clears; every question sends
  the previous questions and answers along as text (answers without text are left out), the server keeps
  nothing. What was created comes back as the writer's message and is shown
  under the answer.
- **Limits:** ten questions and twenty changes per person and minute (in memory, like
  `server/mcp/attempts.ts`); changes do not end up in `mcp_log`, since they can be seen in the app. As with `/mcp`, outside email text can try to trigger
  changes (prompt injection); nothing beyond what the tools allow is possible: drafts, events only with
  colleagues, contacts and tasks, no sending to the outside, no deleting.

**Later:** calls and chat as tools; the assistant also via Amazon Bedrock (EU).
