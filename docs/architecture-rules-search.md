---
title: "Rules, categories and search"
description: >-
  How Kontext sorts new mail with Sieve rules, what categories are and how the search over mail,
  events and tasks works.
---

# Rules, categories and search

Sorting new mail on the server, categories and searching.

## Rules { #regeln }

Rules sort new mail on arrival, on the server: Kontext writes them as **one
Sieve script** (`kontext-regeln`, RFC 5228) and uploads it via JMAP (`SieveScript/set`, RFC 9661)
into the person's own account. So they work even when nobody is signed in, and on every device at once.

- **Conditions:** sender (`address "from"`), recipient (`address ["to", "cc"]`), subject
  (`header`), text (`body :text`), each with “contains”, “does not contain” or “is exactly”, for addresses
  also “has the domain” (`address :domain`: the domain itself or one below it, so not
  `angebote.example.net`); all of them or any one.
- **Actions:**
    - move to a folder (`fileinto :mailboxid`, with the path as a fallback in case the id is missing)
    - mark as read or flag (`addflag`)
    - forward with a copy (`redirect :copy`; Stalwart forwards a mail at most once)
    - no further rules
    - **Create task:** the script sets the keyword `kontext.task`. Every minute the Kontext server searches all
      mailboxes that a signed-in person may write to for mails marked this way, removes the mark and creates the
      task on the mailbox's board, linked to the mail, in the owner's own mailbox (`server/tasks/from-rules.ts`).
      Applied to existing mails, no task is created, just as nothing is forwarded.
- **Order:** all matching rules apply from top to bottom; the **first folder
  wins**, so a mail does not land as a copy in several folders. The script remembers
  the folder and “stop” in variables (RFC 5229) and files the mail once at the end.
- **Spam** leaves the script beforehand (`spamtest :percent` ≥ 50, like Stalwart's threshold): Stalwart
  only puts a mail in “Junk” if the script has not filed it anywhere (`is_spam &&
  !did_file_into`, `crates/email/src/sieve/ingest.rs`).
- **Out of office:** Stalwart runs only one active script per account, and `VacationResponse`
  is one itself, `managed` since Stalwart 1.2 (`crates/email/src/sieve/rules/managed.rs`), which
  replaces the active script when switched on. That's why (`server/rules/filters.ts`, used by app and
  server): without rules everything stays with `VacationResponse`; with rules the
  rules script includes it with `include :personal :optional "managed"`, and `VacationResponse` keeps
  the text, the period and whether out of office is on (Stalwart writes a switched-off one as
  `if false`).

  As long as the active script includes `managed`, Stalwart keeps it active.

  Before 1.2 the script was called `vacation`. 1.2 does not take it over; it keeps replying as an ordinary script.
  While `VacationResponse` is empty, Kontext therefore:

  - reads subject, period and text from the old script (`server/rules/legacy.ts`, MIME with postal-mime),
  - shows out of office as on while it runs,
  - writes it to `VacationResponse` on the next save; the same save deletes the old script (switched off first, since
    Stalwart refuses to delete an active one).
- **Stored**: the rules are kept as JSON in a comment line of the script
  (`# kontext:{…}`); the app only reads this line, never Sieve. User texts are escaped
  for Sieve, including `${`, which would otherwise be read as a variable.

### Where rules run { #regeln-wo }

- **Own mailbox:** in Settings; “Create rule …” on a mail in your own
  mailbox pre-fills the sender.
- **Shared mailboxes** (info@, rechnung@): on delivery, Stalwart runs the active
  script of the recipient account, so also the group's (`crates/email/src/message/
  delivery.rs`). The boss maintains the rules in Company admin (“Rules” on the mailbox); the
  server writes them with its key into the group account (`/api/company/mailboxes/:id/rules`),
  with the same code as the app.
- **Employees:** the same, on the person's entry (`/api/company/employees/:id/rules`, both via
  `server/company/rules-routes.ts`): the server writes the script into the personal account, so
  the same one the person reads and writes via JMAP in their settings – there are no
  “boss's rules” separate from their own, and their out-of-office reply stays as
  it is. The routes sit behind the Company admin check (admins only, otherwise 403) and
  only accept accounts that count as employees of the company (`userOf`), otherwise 404.
- **Apply to existing mails** (checkbox in the dialog): the saved rule runs once
  over the newest 1,000 mails in the inbox, with the same logic as the script
  (`server/rules/match.ts`: substring, case-insensitive, first folder wins, “no further
  rules”), and moves and marks via `Email/set`. Nothing is forwarded in the process.
  Difference: Sieve ignores case only for ASCII (`i;ascii-casemap`), the app also for
  umlauts.
- **Departure:** it activates `kontext-austritt`. While that runs, Kontext activates neither
  rules nor out of office; at “Set out of office”, Company admin says that the
  person has left. If access is granted again, the departure ends: the script
  is switched off, rules and out of office run again as saved.

## Categories { #kategorien }

Colored markers on mails, several per mail, alongside the one folder the mail is in. A
mail can thus be “Angebot” (quote) and “Wartet auf Antwort” (waiting for reply) at the same time,
without sitting twice in two folders as with Gmail's labels.

- **On the mail**, a category is a JMAP keyword (RFC 8621 §4.1.1, a flag in IMAP), written
  readably like `wartet-auf-antwort`. Thunderbird shows it as a tag; phone apps
  skip custom keywords.
- **Name, color and order** belong to the mailbox and live in Kontext's SQLite database
  (`mail_categories`), because Stalwart has no place for them. Without a custom list, “In
  Bearbeitung” (in progress), “Wartet auf Antwort” (waiting for reply) and “Erledigt” (done) apply.
  `/api/categories` returns the categories of
  all mailboxes of the signed-in person; who may open which mailbox is determined by Stalwart's
  JMAP session with their token, and anyone who can do more than read may change them.
- **Renaming** keeps the keyword, so the mails keep their category. Removing only hides
  it; the keyword stays on the mails.
- **Shared mailboxes:** categories on a mail in info@ are seen by all members. This turns
  info@ into a small task list (“In Bearbeitung” → “Erledigt”). A change to the list itself
  [reaches the others without a reload](architecture-calls.md#geteilte-daten).
- **Saving** the dialog sends only what the person changed (`PATCH /api/categories/<account>`: new, renamed,
  recolored and removed categories), and the server applies it to the current list in one transaction
  (`server/categories/changes.ts`). So two people can edit at the same time: what the other one added or
  removed meanwhile stays that way. If both change the same category, the last change counts, separately
  for name and color; the same new name from both becomes one category.
- **Limits:** at most 30 per mailbox, each with its own keyword. A new one that no longer fits is refused; the
  dialog says so and keeps what was typed. A longer list, stored by a migration before this limit applied
  there, stays complete: categories can be renamed, recolored and removed, and new ones are possible again
  once the list has at most 30 with them.
- **Set** in the mail's “Category” menu (several in a row, the menu stays open);
  **find** via the sidebar, which searches `in:info@ kategorie:"…"`, or with
  `kategorie:`/`label:` in search; **automatically** via a rule (“Set category”: Sieve
  `addflag "<keyword>"`).

## Search { #suche }

Search (`/mail/all/search?q=…`) covers all folders and mailboxes, trash and spam only with
`in:papierkorb` / `in:spam`. `src/lib/mail-search.ts` splits the text into words and operators
(German and English: `von:`/`from:`, `an:`, `betreff:`, `hat:anhang`, `ist:ungelesen`,
`ist:markiert`, `in:`, `nach:`, `vor:`, `kategorie:`/`label:`) and builds an `Email/query` filter
per account from them; the accounts' lists are merged as in “All inboxes”.

Stalwart searches with word stems, but finds a word that is already its own stem (“Angebot”) only
in exactly that form. So for every word the app also queries its base form (“Angebote” →
“Angebot”, “Rechnungen” → “Rechnung”). Stalwart does not find compound words (“Wartungsvertrag”
for “Wartung”).

**Senders and recipients** are also found by the start of a name or address (“netc” finds “netcup GmbH”, `von:info@netc`
finds `info@netcup.example`), from two letters on: besides the word itself the app asks for `from`, `to`, `cc` and
`bcc` with a `*` at the end, which Stalwart reads as “starts with” (`has_text` in
`crates/store/src/search/document.rs`). Subject and text stay with whole words, otherwise “net” would bring every mail
with “nett”.

**Attachments:** Since Stalwart 1.0 the `text` filter also searches the text in PDF, Word, Excel,
PowerPoint, OpenDocument, EPUB and RTF attachments (`crates/jmap/src/email/query/text.rs`, field
`Attachment`), so also in mails that Kontext files from additional mailboxes. With every search
page the app queries `SearchSnippet/get` (RFC 8621 §5, in the same request via a back-reference to
the ids).

In these snippets Stalwart only highlights subject and text; a hit for a free word without highlighting in a mail
with an attachment, where the word also appears in no address (not in Cc or Bcc either, which the filter searches
too), was in the attachment and gets “in attachment” (`src/lib/attachment-hit.ts`).

A mail without an attachment never gets the note: Stalwart also finds word forms the snippet does not highlight
(“Haus” in “Häuser”). If Stalwart refuses `SearchSnippet/get`, the app queries the page without it and shows the
hits without the note. Operators like `von:` do not search attachments.

**Search index:** After the switch to 1.0 Stalwart rebuilds the index (`stalwart-migrate` does not
copy it); until then search does not find everything. The company administration then shows
“Search is still being built” with the number of waiting entries, from `x:IndexQueueStatus`
(`server/company/search-index.ts`, permission `sysIndexQueueStatusGet` of the role
`Kontext-Server`).

Suggestions while typing come from the contacts (for `von:`/`an:`), the folders (for `in:`), the
operators and the recent searches (per device in the browser, until you sign out).

### Searching everything { #suche-ueber-alles }

Ctrl+K (`src/features/search/`) has no index and no route of its own. `hits.ts` asks the hooks the areas use
themselves: `useContacts` and `useTasks` filter what is loaded, `useEventSearch` and `useMailHits` ask Stalwart 250 ms
after the last letter. `useMailHits` builds the same filter per account as the results page
(`useSearchSources`), but loads only the newest five and no snippets.

Queries are keyed by the text, so a late answer
to an earlier text is never shown. A source that fails is named in the status line (`gaveNoAnswer` in
`src/lib/query-answer.ts`), the others stay. “All results in …” hands the text to the area as `?q=`; calendar, contacts
and tasks take it into their field and remove it from the address (`src/components/use-search-words.ts`).

Settings and areas are filtered in the browser, from the list the settings' navigation uses
(`useVisibleSections` in `src/features/settings/section-list.ts`); card titles are in `setting-hits.ts`.

The start loads the key, the dialog, the field and the areas (`global-search.tsx`, `search-panel.tsx`, `areas.ts`), so the
list is never empty at first, nothing typed is lost and iOS opens its keyboard; where the results come from
(`hit-source.ts`) is its own chunk, loaded when it is first opened.
Before a result opens, a mail being written is saved as a draft (`flushDrafts`).

Ctrl+K is free in the editors: Tiptap's link extension has no key, and the chat uses only
Ctrl+B and Ctrl+I. Browsers use it for their own search but let the page take it. On Apple devices only Cmd+K
counts, because Ctrl+K deletes to the end of the line in every text field there. A received mail is shown in a frame of its own;
`mail-frame.tsx` passes the key on from there.

### Searching events and tasks { #termine-und-aufgaben-suchen }

**Events** are searched by Stalwart: `CalendarEvent/query` with the `text` filter per visible
calendar (`src/jmap/calendar.ts`, `searchEvents`), without `expandRecurrences`. That way Stalwart
searches all time instead of a window and returns a series as one hit; `text` covers title,
description, location, organizer and participants, names as well as addresses, and `start` is
allowed as a sort order (`TEXT_FIELDS` and `EventSortKey::Start` in
`crates/jmap/src/calendar_event/query.rs`, the participants including `CN` from
`crates/groupware/src/calendar/index.rs`).

Each calendar returns at most 50 events, the latest
first; `src/lib/event-search.ts` merges them: upcoming ones by start, then past ones, most recent
first; a series counts with its first event. As in mail, Stalwart finds whole words and word stems,
not parts of words (“Hoffmann”, not “Hoff”). A hit opens `/calendar?event=…&account=…&date=…`; the
view finds the day's event via `baseEventId` (`findLinkedEvent`). Hidden calendars are left out,
because the view does not load their events.

**Tasks** are all loaded by the app anyway (`/api/tasks`); `taskMatches` in `src/lib/tasks.ts`
filters them in the browser by title, note, checklist and the name of the assigned person, each
word also as part of a word. The server gets no search of its own.
