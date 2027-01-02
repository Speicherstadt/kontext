---
title: "Sharing calendars and address books"
description: >-
  How Kontext subscribes to calendars, imports events from files, shares calendars and address books
  and handles deputies.
---

# Sharing calendars and address books

Calendars and address books from elsewhere or shared with others: subscriptions, files, sharing,
deputies and private events.

## Subscribing to calendars { #kalender-abonnieren }

Stalwart has no subscribed calendars (JMAP Calendars has none), so the Kontext server fetches the file
(`server/subscriptions/`) and writes it with its key (`impersonate`) into a separate calendar in the person's
account, with `includeInAvailability: "none"`. The subscription itself (address, calendar, state) is stored
in the table `calendar_subscription`.

- **Fetching** (`fetch-calendar.ts`, `server/internet-get.ts`): `webcal://` counts as `https://`; only https on the
  internet (`internet-host.ts`); the connection goes to exactly the checked address (`pinned-get.ts`, no
  DNS rebinding), redirects are followed by hand and each one is checked, at most 5 MB and 15 seconds,
  and the response must start with `BEGIN:VCALENDAR`. This way the server cannot be pointed at Stalwart,
  the cloud's metadata or other machines on the network. When creating, the server fetches the file first:
  it reports a wrong address right away, and nothing is created.
- **Reading:** `CalendarEvent/parse` (as in migration). Stalwart sorts changed occurrences of a series into
  the series' `recurrenceOverrides` itself. One only comes as a separate entry (the date only under
  `iCalendar.properties`, `recurrence-id`) if its series is not in the file; then Kontext takes it over as a
  single event (`sync-plan.ts`).
- **Syncing:** one event per `uid`.
    - What was added is created, what the file no longer has is deleted, what has changed since the last write is
      changed.
    - The comparison is with the fingerprint of what Kontext last wrote (`written` per subscription), not with what
      Stalwart returns: Stalwart adds default values, otherwise every event would look changed on every run.
    - A change sets everything the file no longer has (description, location, …) to `null`, because Stalwart keeps
      whatever a patch leaves out.
    - Without invitations (`sendSchedulingMessages: false`).
- **When:** on creation, on “Update now” and every six hours (checked every 15 minutes, one subscription
  after another; only one run at a time per subscription, otherwise events would be created twice).

  Errors
  are shown on the subscription; a failing subscription does not hold up the others, and an event Stalwart
  refuses does not hold up the rest of its calendar. If someone deletes the
  calendar like any other, the subscription ends on the next run; “End subscription” deletes the calendar too.
  At most 20 subscriptions per person; without `STALWART_ADMIN_KEY` there are none.

## Events from a file { #termine-aus-einer-datei }

“Import from a file” (`src/features/calendar/ics-import.tsx`) runs entirely in the browser with the person's
token, without the server's key:

- **Reading:** the file is uploaded as a blob into your own account, and `CalendarEvent/parse` turns it into
  JSCalendar (`src/jmap/ics-import.ts`) – the same parser as for migration and subscriptions, not a separate
  one. Changed occurrences of a series are then already in its `recurrenceOverrides`; one without its series
  becomes an event of its own (`src/lib/ics-import.ts`). An event without a UID gets one derived from its
  content, so that importing a second time recognizes it.
- **Comparing:** Stalwart allows a UID only once per account, not per calendar (`assert_is_unique` in
  `crates/jmap/src/calendar_event/uid.rs`). So anything that has the same UID anywhere in the target account
  counts as “already there”; if it is in a calendar the person cannot see, Stalwart rejects the creation, and
  that also counts as already there.
- **Writing:** `CalendarEvent/set` in the account of the target calendar, 100 events at a time, with
  `sendSchedulingMessages: false`. `method` (Google's export carries `METHOD:PUBLISH`) is dropped:
  Stalwart rejects it on creation as immutable (`crates/jmap/src/calendar_event/set/patch.rs`).
  Migration uses the same preparation (`prepareEvent`).

## Sharing address books and calendars { #adressbucher-und-kalender-teilen }

Address books and calendars are shared via their `shareWith` (draft-ietf-jmap-contacts and
-calendars): the rights per colleague (principal ID, which in Stalwart is also the account ID). Kontext
offers two levels, and a third for calendars:

| Level                  | Address book                       | Calendar                                                                              |
| ---------------------- | ---------------------------------- | ------------------------------------------------------------------------------------- |
| **Availability only**  | –                                  | `mayReadFreeBusy` (see [availability](architecture-calendar.md#verfugbarkeit))                                |
| **View**               | `mayRead`                          | `mayReadFreeBusy`, `mayReadItems`                                                     |
| **Edit**               | `mayRead`, `mayWrite`, `mayDelete` | plus `mayWriteAll`, `mayWriteOwn`, `mayUpdatePrivate`, `mayRSVP`                      |

For address books, Stalwart only allows creating and changing with `mayWrite`; deleting contacts needs
`mayDelete`. For calendars, `mayWriteAll` already includes deleting. Sharing further (`mayShare`) and
deleting the whole calendar stay with the owner.

Anyone who gets something shared sees the colleague's account as another account in their JMAP session.
That is why in mail only accounts of **groups** count as shared mailboxes (via `Principal/get`). Contacts
and events are always queried per address book or calendar (`inAddressBook`, `inCalendar`), including your
own; this way the app shows exactly what is in the visible address books and calendars. Every event carries
the account it comes from; changing, moving and deleting go to that account.

The name and color of a calendar belong to each person (draft-ietf-jmap-calendars, “per-user
properties”; Stalwart puts them in the person's settings, `crates/jmap/src/calendar/set/patch.rs`), and so does
the name of an address book (`crates/jmap/src/addressbook/set/patch.rs`).

- **A colleague's calendar:** Kontext offers both, read rights are enough. The first change to any personal
  setting (name, color, shown or hidden, reminder) copies the name and color the person saw until then into their
  settings (`preferences_mut`, `crates/groupware/src/calendar/mod.rs`); later changes by the owner no longer reach them.
- **Calendars of shared mailboxes:** Kontext offers neither. Members count as owners, and Stalwart 1.4 also stores
  a member's change for the mailbox itself (`sync_owner_preferences`, same file), where members without settings of
  their own read it. The same happens once someone the calendar was only shared with becomes a member. Kontext
  therefore goes by the account's type in the directory (`ofColleague`, `src/features/calendar/queries.ts`).
- **Stalwart administrators** (permission `impersonate`) count as members of every account, so Kontext does not offer
  it to them for a colleague's calendar either; it recognizes them by `mayShare`, which its own sharing never grants.
  One gap stays: whoever renames a calendar first and becomes an administrator later passes their name and color on with
  their next change to it, such as hiding it. Nothing in the rights tells this beforehand.
- **Address books:** only your own can be renamed.

Moving a contact to another address book means
replacing its `addressBookIds` with the new one; that only works within one account and only where you may
write in all the old address books and in the new one (`mayWrite`: “move them to or from this AddressBook”).
Kontext only offers such targets (`src/lib/contact-selection.ts`, `moveTargets`); Stalwart checks the same
(`crates/jmap/src/contact/set/update.rs`).

With “Edit” you may change an event in someone else's calendar if you or the calendar's owner organizes it.
Accepting and declining are only available in your own calendar.

### Links for people outside { #calendar-links }

Stalwart 1.4.0 publishes a calendar as an iCal file at a secret address (`x:CalendarLink`); the browser manages
the links with the person's token (`src/jmap/calendar-links.ts`). What a link shows is up to Stalwart
(`crates/groupware/src/calendar/publish.rs`): never attendees, private events only as busy, secret ones not at all.

- **Whether it is offered:** nobody but the admin can read whether links are on (`publishEnable`), nor whether a
  shared mailbox's role allows them. So Kontext asks Stalwart once per account and page load to create a
  link for a calendar that does not exist. Stalwart checks the setting and the rights first (`forbidden`), then the calendar
  (`invalidProperties`; `prepare_link` in `crates/scheduling/src/publish.rs`), so nothing is ever created. Before
  1.4.0 it answers `unknownMethod`.
- **For the whole company,** the administration switches `publishEnable` in `x:Calendar` and reloads the settings
  (`server/company/calendar-links.ts`).
- **The address** is `/calfeed/<id>-<secret>.ics`. Caddy passes on only files of this form and asks Stalwart for
  exactly the one it checked; nothing else of Stalwart becomes public. It leaves the file name out of its log
  (`deploy/Caddyfile`).
- **The service worker** leaves `/calfeed/` alone; otherwise it would open the app instead of the file.

### Deputy { #vertretung }

*Settings → Deputy* shares all folders of your own mailbox, all your own calendars and address books with a
colleague in one step (`src/lib/deputy.ts` computes, `src/jmap/deputy.ts` sends one `…/set` per kind in a
single request). Only the path `shareWith/<Principal-ID>` is written, so shares with others stay untouched;
before each write the app reloads the objects so that folders created in the meantime are included.

| Level          | Folders (RFC 8621 §2)                                                          | Calendars, address books            |
| -------------- | ------------------------------------------------------------------------------ | ----------------------------------- |
| **View**       | `mayReadItems`, `maySetSeen`, `maySetKeywords` (like “View only”; one ACL)     | “View” as above                     |
| **Edit**       | plus `mayAddItems`, `mayRemoveItems`, `maySetMetadata`                         | “Edit” as above                     |

Creating, renaming, deleting and sharing folders further, and `maySubmit`, stay off: Stalwart only gives
sender addresses (`Identity/get`) to owners of the account anyway (“You are not an owner of
account”), so the deputy replies from their own account. The colleague then sees the account in her session
(`isPersonal: false`); mail shows it under “Mailboxes” because it has folders. Someone who only gets
calendars sees no mailbox; Stalwart then rejects `AddressBook/get` for the account entirely (checked against
0.16.27).

- `maySetMetadata` lets a moved mail [keep its notes and assignment](architecture-team-mail.md#interne-notizen). Shares
  made with Kontext 0.2.4 or earlier lack it and still show as “Edit”; sharing again adds it.
- “Share” sets exactly the chosen level; someone who already had more gets the chosen one.
- “Who has access” lists every colleague with read or write rights on one of the objects, including from the
  share dialogs, with the highest level per kind and “2 of 3” if not everything is shared.
- “Revoke all” takes away **all** these rights, not only those from the deputy setup: a list that still left
  something open after being emptied would be misleading, and Kontext does not record anywhere where a share
  came from. The exception is availability: if all other colleagues see a calendar's free and busy times (the
  company default), she keeps that; otherwise the entry goes away entirely.
- The list does not show shares with groups (shared mailboxes) and leaves them in place.

### Changes without reload { #freigaben-live }

**Shares that come and go** show in the colleague's open app:

- Stalwart pushes a `ShareNotification` in her own account, so the app fetches the own data and, as the
  rights stand on the others' folders and calendars, that of the other accounts
  (`src/features/live/use-push.ts`).
- Every JMAP answer carries `sessionState` (RFC 8620 §3.4), which Stalwart changes when an account comes or
  goes or shares another kind or level; if it differs from the known one, the client fetches the session
  again (`src/jmap/client.ts`).
- For an account that is gone, `applySession` (`src/auth/session.ts`) removes every query that names it, and
  asks again for the senders and for what Kontext keeps per mailbox. Encrypted mails opened from it stay in
  the tab's memory until reload (`src/mail-core/opened-mails.ts`).
- If an account only stops sharing one kind, Stalwart's refusal counts as an empty list
  (`src/jmap/shared-kind.ts`).
- A folder open in a mailbox that is gone gives way to the own inbox
  (`src/features/mail/use-leave-gone-account.ts`). A mail being written there, or in the own mailbox as that
  one's address, stays open, takes the own address (`use-sender-after-move.ts`) and is saved in the own
  mailbox; a file that only lay in the mailbox that is gone cannot be saved along, and the mail then stays
  open.

**Shared mailboxes (groups):** Stalwart pushes nothing when someone joins or leaves one. The app learns it
from the answer to its next JMAP request, else when Stalwart's stream notices it at its next ping and ends
(`PING_SECONDS` in `src/jmap/push.ts`) and the app connects anew, so within a minute.

**Accounts that are only shared:** Stalwart pushes nothing that happens inside them: it subscribes a person
to the own account and those of their groups (`member_ids` in `crates/common/src/auth/access_token.rs`,
checked against 1.3.2). For the others the app asks (`src/features/live/use-shared-accounts.ts`), so new
mails, events and contacts there show after up to 30 seconds:

- It asks only for the states of mails, folders, events, calendars, contacts and address books
  (`…/get` with `ids: []`, `src/jmap/shared-states.ts`) and loads an account again only when one changed.
- An account counts as only shared if it lacks a capability the own account has: Stalwart leaves out sending,
  rules and quota for accounts one is no member of (`crates/jmap/src/api/session.rs`). Without such an account
  there is no request.
- It asks every 30 seconds while the tab shows, and at once on coming back to it if the last answer is older
  than 5 seconds. A hidden tab rests.
- Many accounts go in requests of at most 16 calls, one after the other. A kind the account does not share or
  the person may not use is not asked for again until the session changes, and an account taken back leaves with
  the session.
- After a failure the app waits 30 seconds, then twice as long each time, up to 5 minutes.

### Showing and hiding calendars { #kalender-einblenden }

- Which calendars are shown is stored in their `isVisible` (draft-ietf-jmap-calendars), which Stalwart saves
  per person: a hidden calendar is hidden on every device, including a colleague's calendar you may only read
  (since Stalwart 1.0; 0.16 only allowed this with write rights, so until then the app kept the choice per
  device in the browser).
- Whatever a device had hidden that way before, the app sets once on the server on first load and forgets in
  the browser (`src/lib/calendar-visibility.ts`); whatever fails stays in the browser and is retried on the
  next load.
- Birthdays and Tasks due are not calendars and stay per device.
- For the calendars of shared mailboxes, Stalwart 1.0.1 takes over one member's settings on another member's
  next `Calendar/set` (`inherit_owner_preferences`): if Anna changes the reminder of
  info@'s calendar, which Jonas has hidden, it would be hidden for her too. That is why every change sends
  along your own `isVisible` (`withOwnVisibility`).

### Private events { #private-termine }

“Private” in the editor sets `privacy: "private"` (RFC 8984 §4.4.3), offered only in your own calendars and
those of shared mailboxes: Stalwart only lets the owner set anything other than `public` (`PrivacyNotAllowed` in
`crates/jmap/src/calendar_event/set/create.rs` and `update.rs`).

- The hiding is done by the server, not the app: whoever sees the event through a share (deputy, colleagues
  with read rights) only gets times, recurrence and `privacy` from `CalendarEvent/get` – no title, location,
  notes, attendees or reminders (`into_private_view` in `crates/groupware/src/calendar/privacy.rs`,
  `crates/jmap/src/calendar_event/get/project.rs`). Text search does not find private events for them
  (`crates/jmap/src/calendar_event/query/visibility.rs`), and they may not change or delete them
  (`assert_privacy` in `crates/jmap/src/calendar_event/set/mod.rs`); the same applies via CalDAV. So even
  someone who queries the JMAP API directly reads nothing more.
- For members of a shared mailbox, its calendar counts as their own (`AccessToken::is_member`): they see
  everything, may change private events in it and mark events as private (`isOwner` in
  `src/features/calendar/queries.ts`).
- `secret` (Outlook's “confidential”) is hidden from others entirely by Stalwart; the app keeps it on save.
- “Private” applies to the whole series: in the patch of a single occurrence Stalwart discards `privacy`
  (`is_forbidden_override_patch` in `crates/calcard/src/jscalendar/types.rs`), so the app writes a “Private”
  changed with “This event only” into the series.

The app shows an event without a title but with `privacy` as “Private” (`eventTitle` in
`src/lib/jscalendar.ts`), private events with a small lock, and leaves out “Edit”, “Duplicate”, “Task for the
appointment” and “Delete” for other people's private events
(`isOthersPrivate` in `src/features/calendar/queries.ts`). “Who's free?” never shows titles anyway.
