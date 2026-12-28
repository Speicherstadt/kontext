---
description: >-
  How Kontext builds availability, invitations, recurring events, reminders, holidays, contact photos and sharing with JMAP, JSCalendar and JSContact.
---

# Calendar and contacts

## Availability { #verfugbarkeit }

While you type, the “Attendees” field first suggests the people in the company (`Principal/get`, the same
list in which availability finds its colleagues), then contact groups and contacts
(`src/lib/suggestions.ts`); the “To” field when writing a mail does the same.

If you invite colleagues to an event, the editor shows whether they are free at that time, and the next
times when everyone is free (like Outlook's Scheduling Assistant). The basis is
`Principal/getAvailability` (draft-ietf-jmap-calendars, capability
`urn:ietf:params:jmap:principals:availability`): per colleague the busy periods without titles, with
`busyStatus` (confirmed, tentative, unavailable). Kontext asks about all attendees in one request (up to 16
calls, Stalwart's `maxCallsInRequest`), for the day shown and the two weeks in which the suggestions search
(from the day shown, or from today for a past day).

Stalwart merges adjacent and overlapping periods into
one (the IDs of the events are only available with `showDetails` and read rights on the events). When
changing an event, the editor therefore cuts its old time out of the period that contains it, for everyone
it was sent to; an event right before or after it thus stays busy (`withoutEvent` in
`src/lib/availability.ts`).

Stalwart only answers from calendars whose availability you may read (`mayReadFreeBusy` or
`mayReadItems` in `shareWith`), and leaves out events set to “Free”
(`freeBusyStatus: "free"`, “Show as” in the editor), secret or cancelled ones
(crates/jmap/src/principal/availability.rs). Calendars with `includeInAvailability: "none"` do not count.
If you may read the availability of none of the calendars someone can access, their shared mailboxes
included, Stalwart 1.3.2 answers `forbidden` and the editor shows “No info”.

Someone who shares nothing but
is in a shared mailbox with you still gets an empty list and looks free, as does everyone who shares nothing
on older versions; the editor says so. Stalwart 1.2 shows everyone's
availability without a share via `shareFreeBusy` (in `x:Calendar`, on by default); that defeats
“No access”, so the setup command turns it off (`server/stalwart-setup.ts`). External attendees
(no person of the company under `Principal/get`) are shown as “No info”.

A share for availability only does not attach the colleague's account to the JMAP session (unlike View);
their events stay invisible. That is why the company can turn this on for everyone without calendars
showing up under “Shared with me”.

- **Sharing:** the level “Availability only” (`mayReadFreeBusy`) per colleague, plus “All colleagues” for
  everyone at once and “Include in availability” (`includeInAvailability`) per calendar.
- **Suggestions** (`src/lib/availability.ts`): on the half hour, Mon–Fri 7 am–6 pm, in the length of the
  event; tentative events count as busy. When changing an event, its old time is left out for those who
  already received it; someone who is only just being added has a real other event at the same time.
- **Working hours** (`src/jmap/calendar-settings.ts`, `src/lib/working-hours.ts`): each person maintains
  their working hours in Stalwart's singleton `x:CalendarSettings.workingHours` (days, several time blocks
  per day as a `List` object, times as `HH:MM`, time zone). Stalwart reports times outside them in
  `Principal/getAvailability` as `busyStatus: "unavailable"`, and an invitation the person has declined or not answered
  yet the same way, without saying which it is.

  Kontext shows both, times outside working hours and such invitations, hatched as “Unavailable”, suggests no events there and derives the visible hour range of day and week views from them. If the
  default role lacks the permissions `sysCalendarSettingsGet` / `sysCalendarSettingsUpdate` (servers before
  1.2), the card shows a hint about `STALWART_UPDATE_ROLE_PERMISSIONS=true`.
- **Rooms and equipment** (`server/company/resources.ts`, `src/features/calendar/resource-field.tsx`):
  Stalwart 1.2 keeps them as `x:Account` with `@type: "Resource"` (`kind: "room" | "equipment"`,
  `booking: Automatic | Manual`, `Duration` in JMAP as milliseconds). `Principal/get` returns rooms as
  `type: "location"` and equipment as `type: "resource"` (`crates/jmap/src/principal/get.rs`);
  `Principal/getAvailability` works directly for them (`principal/availability.rs`). In the event they are
  entered per RFC 8984 §4.4.6 with `kind: "location"` or `"resource"`; Stalwart answers invitations
  automatically via iTIP, and managers (`delegateIds`) see the resource's calendar in their JMAP session.
- **View:** on the desktop one row per attendee with bars across the day, the chosen time framed; on the
  phone the status per attendee and a schedule with time running downward.

## Invitations { #einladungen }

Kontext sends invitations itself, not Stalwart. Stalwart's own mail (iMIP,
`crates/services/src/task_manager/imip.rs`) carries its logo and buttons pointing to
`https://<STALWART_HOSTNAME>/calendar/rsvp` (`crates/common/src/config/groupware.rs`); Caddy answers there,
not Stalwart, and only the Enterprise Edition supports a custom logo
([Company logo](architecture-company.md#firmenlogo)). That is why in Stalwart under
`x:CalendarScheduling` **`httpRsvpEnable` stays off**, but scheduling itself (`enable`) stays on: it reads
the replies (REPLY) that come back.

**Sending** (`src/jmap/invitations.ts`): an event with attendees goes to Stalwart with
`sendSchedulingMessages: false`. Afterward the app compares the stored event before and after
(`src/lib/invitation-plan.ts`) and sends each attendee a separate mail from the organizer – as from the
“New mail” window, with `Email/import` and `EmailSubmission/set`; the copy is in “Sent”:

| What                                    | Who gets what                                 | iCalendar                       |
| --------------------------------------- | --------------------------------------------- | ------------------------------- |
| new event                               | everyone: “… is inviting you”                 | `METHOD:REQUEST`                |
| time, location, title, note, series changed | everyone except those who declined: “… changed the event” | `REQUEST`, `SEQUENCE` + 1 |
| new attendee                            | them: the invitation                          | `REQUEST`, `SEQUENCE` + 1       |
| attendee removed                        | them: “… removed you from this event”         | `CANCEL` only with them, `SEQUENCE` + 1 |
| event deleted                           | everyone: “… canceled the event”              | `CANCEL`, `STATUS:CANCELLED`    |

**When no mail goes out, or Stalwart sends it:**

- Replies, or who else is coming, do not count as a change.
- Past events get no mail (like Stalwart's `EventInPast`).
- Kontext only sends if you may send as the organizer (an identity with their address in the calendar's
  account). If you change an event in the shared calendar of a colleague who organizes it, Stalwart keeps
  sending.
- Accepting in your own calendar goes through Stalwart (REPLY to the organizer). Since Stalwart 1.1.0 this
  also works for events that Kontext entered from a mail without scheduling (`itip_unscheduled_update` in
  `crates/groupware/src/scheduling/event_create.rs`); before that, no reply went out there.

**Who invites** (`organizerFor` in `src/lib/event-form.ts`): an event keeps its organizer. A new one in the
calendar of a shared mailbox gets that mailbox's address, otherwise the user's. Stalwart schedules an event
with the addresses of the account it is in (`account_info.addresses()` in
`crates/jmap/src/calendar_event/set.rs`), and the members have the info@ identity; so the invitation goes
out from info@ and the replies come back there.

JMAP's `ParticipantIdentity` does not help with this: Stalwart only returns and changes the user's own
addresses there (`crates/jmap/src/participant_identity/get.rs` reads `access_token.account_id()`, `set.rs`
rejects another account).

### The mail and the iCalendar { #einladungsmail }

**The mail** (`src/lib/invitation-mail.ts`):

- HTML in the Kontext look (zinc colors, tables and inline styles for mail programs), the same details as
  plain text.
- The iCalendar twice: as `text/calendar; method=…` in `multipart/alternative`, so that Gmail, Outlook and
  Apple show their own buttons (RFC 6047), and as `invite.ics`.

**The iCalendar** is built by `src/lib/itip.ts` from the JSCalendar event Stalwart returns, because JMAP has
no export (in `crates/jmap-proto/src/request/method.rs` there is only `CalendarEvent/parse`, the other
direction, and an event has no `blobId`). It contains:

- `UID`, `SEQUENCE`, `ORGANIZER`, each attendee as `ATTENDEE;PARTSTAT=…;RSVP=TRUE`
- series with `RRULE`, `EXDATE` and one `VEVENT` per changed occurrence (`RECURRENCE-ID`), and the rule of a
  series with everything other programs write (`BYSETPOS`, `BYMONTH` …)
- all-day events as `VALUE=DATE`
- a `VTIMEZONE` for the time zone (`src/lib/ical-zone.ts`, from the browser's time zone data), with a yearly
  rule where it fits; otherwise (Israel, Egypt, Chile, Morocco) every transition until the end of the
  series, at the latest around 2100, for a series without an end ten years

**`SEQUENCE`:** Kontext increments it, on a change and when attendees join or leave: the app writes
`sequence` + 1 into the event. Otherwise someone who was removed and invited again would get an invitation
under the number of their cancellation, and Stalwart as well as other programs discard it
(`OutOfSequence`).

**Export of a whole calendar:** the same `VEVENT`s (`toCalendarFile`, without `METHOD`, each time zone
once). `CalendarEvent/query` with `inCalendar` and without `expandRecurrences` returns each series once. A
download via CalDAV would not be possible: Stalwart answers `GET` on a calendar collection with 405
(`crates/dav/src/calendar/get.rs`).

### Colleagues and the answer page { #antworten }

**Colleagues on the same server** get the same mail. Stalwart reads the `text/calendar` part
of every mail it delivers if the sender was signed in (`crates/email/src/message/ingest.rs`,
`itip_ingest`), and enters the event into their calendar – exactly how Stalwart's own invitations used
to arrive. They then accept in the calendar as before.

**Yes / No / Maybe** in the mail lead to `/rsvp?t=<token>&r=<antwort>`, a Kontext page without sign-in
(`src/features/calendar/rsvp-page.tsx`).

- **Token:** the server signs it (`/api/invitations/links`, only for the organizer, who can read the event
  with their own token): HMAC-SHA-256 with a key derived from `BETTER_AUTH_SECRET`, for one account, one
  event, its UID and one attendee. It is valid until 60 days after the event (for series after the last
  occurrence, without an end a good year; `server/invitations/`).
- **Answer:** the page shows the event and enters the answer with the server's key (`STALWART_ADMIN_KEY`,
  `impersonate` like the company admin) as `participationStatus` at the organizer's, and for colleagues also
  in their own copy. Afterward it says “You accepted.”, and the answer can be changed.
- **Protection:** the page sends the answer, not merely opening the link, so a virus scanner that opens links
  in mails does not accept anything. Attempts are counted per address like sign-ins (`SIGN_IN_PER_MINUTE`).
- Without `STALWART_ADMIN_KEY` the invitations go out without these buttons.

**Mail programs and phones** (CalDAV) stay with Stalwart's scheduling: whoever invites from an iPhone
sends Stalwart's mail.

### Invitations in mail { #einladungen-in-der-mail }

A mail with an invitation carries the iCalendar object as `text/calendar; method=…` (RFC 6047) or as an
`.ics` file. The bar above the text (`src/features/mail/invitation-bar.tsx`) has Stalwart read it
(`CalendarEvent/parse`, which returns JSCalendar with the iTIP method in `method`) and looks in the mail's
account for the event with the same `uid` (`CalendarEvent/query`).

What the bar shows (`src/lib/mail-invitation.ts`):

- **`request`:** Accept / Maybe / Decline (with the previous answer, from the calendar if the event is there)
  and “Add to calendar”.
- **`cancel`:** “Remove from calendar”.
    - If the organizer cancels only one day of a series, the cancellation carries `RECURRENCE-ID` and Kontext
      removes only that day, as an exception in `recurrenceOverrides`.
    - If the calendar has a higher `SEQUENCE` than the cancellation, the organizer has invited again since,
      and the button is missing.
- **`publish`, or an `.ics` without a method:** only “Add to calendar”.
- **`reply` and your own invitations:** nothing; Stalwart enters those itself.

Also:

- A missing participation status counts as `needs-action` (RFC 8984 §4.4.6), and so does an unknown one
  (RFC 5545 §3.2.12), here as in the calendar, the bell and on the `/rsvp` page
  (`src/lib/participation.ts`). An organizer without one is listed as “Organizer”.
- The unnamed `text/calendar` part is not shown as an attachment.
- Only an event with a start counts as an invitation, not a task (`VTODO`) or an entry without `DTSTART`
  (`isAppointment`, `src/lib/local-time.ts`; the same for “Import from a file”).
- If the bar cannot be drawn, a line says so in its place and the mail stays readable (`CatchBoundary` of
  TanStack Router).

**Entering the event:** Stalwart only enters an invitation from outside by itself if DMARC passes **and**
the sender is in the contacts or `autoAddInvitations` is on (`itip_ingest` in
`crates/groupware/src/calendar/itip.rs`, `crates/email/src/message/ingest.rs`). Otherwise Kontext creates the
event.

**Kontext sends the reply itself** (`src/jmap/mail-invitations.ts`):

1. It writes the answer into the event with `sendSchedulingMessages: false`. If the mail carries a newer
   version, that is a higher `SEQUENCE`, it takes it over completely in the process.
2. It sends a mail to the organizer from the identity with your own address among the invitees, with one line
   of text and the iTIP `REPLY` as `text/calendar; method=REPLY` (`src/lib/invitation-reply.ts`; only UID,
   SEQUENCE, ORGANIZER and your own ATTENDEE with PARTSTAT, RFC 5546 §3.2.3), subject as with Outlook
   (“Accepted: …”). The copy is in “Sent”.

If the organizer has set `RSVP=FALSE`, no reply goes out. This also applies to events Stalwart entered
itself: it then does not send a second reply.

Why not Stalwart: up to Stalwart 1.0.3, a change to an event that the attendee had created via JMAP (without
`schedule_tag`) counted as a new event, for which only the organizer may send (`itip_create` and
`NotOrganizer` in `crates/jmap/src/calendar_event/set.rs`). Since 1.1.0 Stalwart sends the reply for this
itself (`itip_unscheduled_update`), but in English (“Accepted: … at 10:00 AM”), without a copy in “Sent” and
not from the chosen identity; so, as with invitations, Kontext sticks with its own mail.

## Recurring events { #wiederkehrende-termine }

In Stalwart a series is **one** event with `recurrenceRule` (JSCalendar, RFC 8984; Stalwart
0.16 and 1.0 take the singular). The calendar views query with `expandRecurrences` and get every single
occurrence with its own ID, `baseEventId` and `recurrenceId`. Since Stalwart 1.0 such a query may span at
most 365 days (`maxExpandedQueryDuration`); `queryEvents` queries longer periods (two years of public
holidays, splitting a long series, agents) in sections. The single occurrences come with `utcStart`/`utcEnd`,
a series with `recurrenceOverrides`: Stalwart 1.0 rejects both together (`src/jmap/calendar.ts`).

- **This event only**: change or delete via the ID of the single occurrence; Stalwart records this in the
  series' `recurrenceOverrides` (as `excluded` when deleting).
- **Whole series**: change or delete via the `baseEventId`. If the time of day is changed, the start of the
  series shifts by the same amount.
- **This and all following** (`src/lib/series-split.ts`, `src/features/calendar/split-series.ts`):
  the series gets `until` one minute before the occurrence (instead of `count`), and changed occurrences from
  there on drop out of `recurrenceOverrides`. When changing, Kontext creates a new series from the occurrence
  on with the form's details (new `uid`); if the old one ended after a number of occurrences, the new one gets
  what is left of it, so that the total stays the same (skipped and moved occurrences count too, RFC 8984
  §4.3.3).

  The new series is created first and the old one is ended only afterward: if creating fails, the
  old one stays whole. Both go through `saveEvent`: attendees get the changed old series and an invitation to
  the new one, as with Outlook. If the occurrence is the first of the series, this is the same as “All events
  in the series”.
- Rules the form cannot represent (such as “last Friday of the month” from another program) stay unchanged
  on save.

Dragging in the week grid always changes only that one occurrence.

### Times and zones from other programs { #zeitzonen }

`src/lib/local-time.ts`, for the app, the server and CalDAV:

- A calendar can hold entries without a start, such as tasks from other programs; the views, the search,
  the export and the reminders leave them out.
- Stalwart names a fixed offset `Etc/GMT-15` (UTC+15), also beyond the names of the IANA database; Kontext
  reads it as that offset (`intlZone`).
- In a zone `Intl` does not know, the time stands as written with the zone's name behind it, for example
  “12:00–13:00 (Example/Zone)”: which instant it means is not known. The calendar views take the instant from
  Stalwart (`utcStart`); where there is none, it counts as a time without a zone. An invitation or export
  names the zone without a `VTIMEZONE`.
- Stalwart accepts only names of the IANA database when an event is written. Dragging an event whose
  zone has no such name writes it in Berlin time.
- An event ends on 31 December 9999 at the latest, because a `LocalDateTime` has four-digit years.

### Fields from other programs { #felder-anderer-programme }

`src/lib/event-fields.ts`, for the app and the server: wherever Kontext reads
an event from Stalwart, a field whose value does not have the type RFC 8984 gives it counts as left out, such
as a title that is not text or a time that is not a date. Fields Kontext does not know stay as they are, so
that an import keeps them.

### Delayed deleting { #termine-loschen }

Deleting waits for the “Undo” notice to go (`src/features/calendar/pending-delete.ts`), however long the mouse
or the focus keeps it: until then the app only hides the appointment, and nothing reaches the server or the attendees. Waiting deletions run one after
another, and “this and all following” reads the series only then, so that none overwrites another's change.
Closing or reloading the tab asks first; when the sign-in ends on its own, the waiting deletions are dropped.

## Event reminders { #erinnerungen-an-termine }

Each event has at most one reminder, stored as a JSCalendar alert (RFC 8984 §4.5.2, in iCalendar a
`VALARM`): an offset before the start (`OffsetTrigger`, `relativeTo: "start"`) and `action` “display”
(notification) or “email” (mail). The form does not offer more than one because Stalwart only triggers the
first reminder of an event (`next_alarm` in `crates/groupware/src/calendar/alarm.rs`).

The choices range
from “At the start” to “1 week before”; for all-day events from “On the day” to “1 week before”, each at
9 am (`src/lib/reminders.ts`). Reminders from other programs that the form cannot represent (several, after
the end, at a fixed time) are shown as “Own” and left unchanged on save. New events with a time remind
15 minutes before by notification, as Kontext used to do for every event; events without a reminder do not
remind.

Stalwart triggers both, even when Kontext is closed (`crates/services/src/task_manager/alarm.rs`):

- **Email:** Stalwart sends it to your own address, sender “Stalwart Calendar” (configurable under
  `x:CalendarAlarm`, `fromName`), with its own English text. For this the account needs the permission
  `calendarAlarmsSend`, which users in Stalwart have by default.
- **Notification:** Stalwart puts a `calendarAlert` into the JMAP event stream
  (`crates/jmap/src/api/event_source.rs`). The Kontext server already listens there for new mail for everyone
  with a push registration (`server/push/mail-watch.ts`, types `Email,CalendarAlert`), fetches the event and
  sends the push “Reminder: &lt;title>” with day, time and location (`server/push/reminders.ts`).

  The open app
  shows the same reminder itself (`src/features/notifications/announcements.ts`, not for a canceled event)
  under the same `tag` (`reminder-<Konto>/<Termin>[/<Datum der Serie>]`), so it appears only once. A click
  opens the event; because the views load single occurrences of a series with their own ID, the calendar page
  also searches via the ID of the stored event and the day (`findLinkedEvent`).

All-day events have no time zone; Stalwart computes their reminder in UTC
(`next_alarm(now, Tz::Floating)`), so email and push arrive at 10 am (11 am in summer time) instead of
9 am. Reminders for events in calendars of shared mailboxes go to everyone who sees the mailbox.

## Public holidays { #feiertage }

`src/lib/holidays.ts` computes the statutory public holidays of the 16 German states: the nine nationwide
ones and each state's own (Epiphany, International Women's Day, Easter Sunday and Whit Sunday in Brandenburg
and Hesse, Corpus Christi, Assumption Day in Saarland, World Children's Day, Reformation Day, All Saints'
Day, Day of Repentance and Prayer in Saxony); Easter by Gauss's method. Days that only some municipalities
observe (Assumption Day in Bavaria, Corpus Christi in parts of Saxony and Thuringia, the Augsburg Peace
Festival) are missing.

The same choice of state is available in the telephony opening hours: there the button enters the public
holidays from today for about a year as closed days (`comingHolidays`).

“Add public holidays” (`src/features/calendar/holiday-queries.ts`) looks in your own account for the
calendar “Feiertage &lt;state>” or creates it, reads its events for the current and next year and creates the
missing ones (same day, same name) with one `CalendarEvent/set`: all-day (`showWithoutTime`, without time
zone), `freeBusyStatus: "free"` and without invitations (`sendSchedulingMessages: false`). This is not a
subscription that updates itself; in return, the calendar sits in Stalwart like any other and reaches the
phone via CalDAV.

## Birthdays { #geburtstage }

The “Birthdays” calendar is created in the browser, not in Stalwart: `src/lib/birthdays.ts` reads the
anniversary of kind `birth` (JSContact `anniversaries`, RFC 9553 §2.8.1) from the contacts of all address
books you can see (your own, shared ones, those of info@ & co.) and turns it into all-day, “free” events for
the days of the open view. The date is a `PartialDate` with or without a year (a vCard with `BDAY:--0504`
yields none) or a `Timestamp` whose date counts in UTC.

If the year is known, the age the person turns on
that day follows the name (“Petra Keller (52)”), and nothing appears before the year of birth; without a
year, just the name. Someone born on 29 February appears on 28 February in years without that day. If the
same person is in two address books, they appear once (same name on the same day; case and spaces do not
count).

Why not a calendar on the server: a created calendar would have to be updated every time a contact changes,
and would be another pile of events per account. In the browser it is always as current as the contacts,
needs no storage and cannot get anything wrong; in return it does not reach the phone via CalDAV and does
not count for availability.

The events carry the contact (`contact`); a click opens it
(`src/features/calendar/event-link.tsx`) instead of an event. Showing and hiding works as for tasks, via the
hidden calendars in the browser (key `birthdays`, `src/features/calendar/hidden-calendars.ts`).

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
- **Syncing:** one event per `uid`. What was added is created; what the file no longer has is deleted; what
  has changed since the last write is changed. The comparison is with the fingerprint of what Kontext last
  wrote (`written` per subscription), not with what Stalwart returns – Stalwart adds default values, otherwise
  every event would look changed on every run. A change sets everything the file no longer has (description,
  location, …) to `null`, because Stalwart keeps whatever a patch leaves out. Without invitations
  (`sendSchedulingMessages: false`).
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
- **Comparing:** Stalwart allows a UID only once per account, not per calendar
  (`crates/jmap/src/calendar_event/mod.rs`, `assert_is_unique_uid`). So anything that has the same UID
  anywhere in the target account counts as “already there”; if it is in a calendar the person cannot see,
  Stalwart rejects the creation, and that also counts as already there.
- **Writing:** `CalendarEvent/set` in the account of the target calendar, 100 events at a time, with
  `sendSchedulingMessages: false`. `method` (Google's export carries `METHOD:PUBLISH`) is dropped:
  Stalwart rejects it on creation as immutable (`crates/jmap/src/calendar_event/set.rs`).
  Migration uses the same preparation (`prepareEvent`).

## Locations in events { #orte-im-termin }

While you type, the “Location” field (`src/features/calendar/place-field.tsx`) suggests places, like the
“Attendees” field: arrow keys, Enter; Escape closes the list and not the event. Free text stays as it is; a
suggestion writes a single-line address into the field (JSCalendar `locations`, RFC 8984 – only the name, as
before).

- **Where from:** after a short typing pause (from three letters on) the app asks the Kontext server,
  `GET /api/places?q=…` (`server/places/routes.ts`, signed in only). It asks
  [Photon](https://github.com/komoot/photon), komoot's place search on OpenStreetMap
  (`https://photon.komoot.io/api/?q=…&limit=5&lang=de`), with its own user agent, a four-second timeout and
  at most 120 characters. From the GeoJSON response, `server/places/places.ts` builds the line “name, street
  house number, postal code city” (without duplicates, the country only outside Germany).
  If Photon does not answer or answers nonsense, there are no suggestions – the field stays a text field.
- **Privacy:** the browser only talks to Kontext (`connect-src 'self'` stays), so people's IP addresses do
  not go to komoot. The typed place, however, goes from the Kontext server to Photon – with the server's IP.
  If you do not want that, set `PLACES_URL=` (empty: no suggestions) or run your own Photon and enter its
  `/api/` ([Installation](installation-modules.md#ortsvorschlage)).
- **Open in Maps** (`src/lib/maps.ts`): a plain link, no map and no map library in the app. On iPhone, iPad
  and Mac `https://maps.apple.com/?q=…`, otherwise
  `https://www.google.com/maps/search/?api=1&query=…`; on the phone both open the maps app.
  It is not offered for meeting links and other web addresses in the location, nor for the name of a
  video meeting (“Microsoft Teams-Besprechung”, as Outlook writes it, “Zoom Meeting”, “Online”).

## Notes of an event { #notizen-eines-termins }

An event's notes are JSCalendar `description` (RFC 8984). With `descriptionContentType: "text/html"` they
are HTML. Such notes come from:

- iCalendar's `STYLED-DESCRIPTION`, which Stalwart reads that way (calcard, `jscalendar/import/convert.rs`).
- Outlook: from Stalwart 1.3, events it writes over EWS, MAPI or ActiveSync keep their HTML, such as a Teams
  invitation with its “Join” link and dial-in numbers (`src/lib/event-description.ts`).

Google Calendar writes HTML into a `DESCRIPTION` that counts as plain text, without `ALTREP` or
`X-ALT-DESC`. Such notes are taken for HTML when all of this holds:

- every `<` in them opens one of Google's tags (`<b>`, `<br>`, `<a href>`, `<ul>`, `<html-blob>` …)
- there are at least two
- one of them is `<html-blob>` or a link with an address

Their lines of text (the details of a Meet call) become `<br>`, and the addresses in them links. Text that
quotes tags (`with <b>bold</b>`, `with <br>`) or has angle brackets of its own (`<Name>`, `a < b`) stays
text; so does Google HTML with neither a wrapper nor a link, which then shows its tags.

**Shown** in the event and on the answer page of an invitation (`src/features/calendar/event-notes.tsx`):

- **HTML** like a mail: cleaned by the same sanitizer (`sanitizeMailHtml` in `src/lib/html.ts`), in a
  sandboxed frame without scripts and with the mail's CSP, links in a new tab (`rel="noopener noreferrer"`).
  The frame with its link guard (`MailFrame` in `src/components/mail-frame.tsx`) is the one normal,
  decrypted (PGP, S/MIME) and confidential mails use; the guard watches every document the frame loads.
  Pictures from the internet are not loaded and not shown.
- **Text:** web addresses are links, drawn in the page itself and watched by the same guard
  (`useLinkGuard`).
- **Text with labelled links** (`Text<https://…>` or `Text <https://…>`, from a Teams invitation that came by
  mail, or notes Kontext saved as text): a link with that text and without the long address. Such notes are
  shown in the frame, so the link guard asks before a link whose text names another domain than it leads to
  (`labelledLinksHtml`).
- **Long notes** (a Teams invitation with its dial-in numbers) are folded after about seven lines, with
  “Show more” / “Show less” (`aria-expanded`), so the buttons below them stay in reach on a phone
  (`src/features/calendar/collapsed-notes.tsx`); focus moving into them unfolds them.
- **Edited** as text: the form shows the HTML's text with each link's address behind its text
  (`Join <https://…>`). Saved with the notes unchanged, the HTML stays as it was; changed, the notes are
  saved as that text with `descriptionContentType: "text/plain"`. A duplicate keeps them the same way.
- **Sent:** the invitation mail and iCalendar's `DESCRIPTION` (plain text, RFC 5545) carry the text.

## Printing the calendar { #kalender-drucken }

The printer in the calendar's header, `p` or Ctrl+P prints the calendar, the same way a
[mail is printed](architecture-mail.md#drucken) (`src/features/calendar/print-calendar.ts`).

- **What goes on the sheet** (`src/lib/calendar-print.ts`): per day the events of the calendars shown,
  all-day ones first, then by start. An event that starts before the day or ends after it appears as “22:00–”
  or “–10:00”, and a day it fills from midnight to midnight as all-day.
- **Page** (`src/lib/calendar-print-document.ts`): landscape A4, week as seven columns with location, month as
  a grid with only start and title.
- **Month:** weeks without a day of the month are left out, and each day gets as many lines as fit with four
  to six weeks on landscape A4 (`monthLines`); the rest appears as “+2 more”.
- **Week and list:** you print the week from the week and day views (both have loaded the week). The list
  prints its first seven days, because it has not loaded more; a week from Monday would need events before its
  first day.
- **Security:** titles and locations come from others (invitations, shared calendars) and are escaped; the
  calendars' colors go into the CSS only as hex code or color name (`safeColor`), and the page has the same
  Content Security Policy as the mail.
- Mail and calendar share the invisible frame (`src/components/print-frame.ts`), and Ctrl+P as well
  (`src/components/use-print-key.ts`).

## Sharing address books and calendars { #adressbucher-und-kalender-teilen }

Address books and calendars are shared via their `shareWith` (draft-ietf-jmap-contacts and
-calendars): the rights per colleague (principal ID, which in Stalwart is also the account ID). Kontext
offers two levels, and a third for calendars:

| Level                  | Address book                       | Calendar                                                                              |
| ---------------------- | ---------------------------------- | ------------------------------------------------------------------------------------- |
| **Availability only**  | –                                  | `mayReadFreeBusy` (see [availability](#verfugbarkeit))                                |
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
properties”; Stalwart puts them in the person's settings, `crates/jmap/src/calendar/set.rs`), and so does
the name of an address book (`crates/jmap/src/addressbook/set.rs`). Kontext still only offers renaming and
the color for your own calendars and address books.

Moving a contact to another address book means
replacing its `addressBookIds` with the new one; that only works within one account and only where you may
write in all the old address books and in the new one (`mayWrite`: “move them to or from this AddressBook”).
Kontext only offers such targets (`src/lib/contact-selection.ts`, `moveTargets`); Stalwart checks the same
(`crates/jmap/src/contact/set.rs`).

With “Edit” you may change an event in someone else's calendar if you or the calendar's owner organizes it.
Accepting and declining are only available in your own calendar.

### Deputy { #vertretung }

*Settings → Deputy* shares all folders of your own mailbox, all your own calendars and address books with a
colleague in one step (`src/lib/deputy.ts` computes, `src/jmap/deputy.ts` sends one `…/set` per kind in a
single request). Only the path `shareWith/<Principal-ID>` is written, so shares with others stay untouched;
before each write the app reloads the objects so that folders created in the meantime are included.

| Level          | Folders (RFC 8621 §2)                                                          | Calendars, address books            |
| -------------- | ------------------------------------------------------------------------------ | ----------------------------------- |
| **View**       | `mayReadItems`, `maySetSeen`, `maySetKeywords` (like “View only”; one ACL)     | “View” as above                     |
| **Edit**       | plus `mayAddItems`, `mayRemoveItems`                                           | “Edit” as above                     |

Creating, renaming, deleting and sharing folders further, and `maySubmit`, stay off: Stalwart only gives
sender addresses (`Identity/get`) to owners of the account anyway (“You are not an owner of
account”), so the deputy replies from their own account. The colleague then sees the account in her session
(`isPersonal: false`); mail shows it under “Mailboxes” because it has folders. Someone who only gets
calendars sees no mailbox; Stalwart then rejects `AddressBook/get` for the account entirely (checked against
0.16.27).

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
  next `Calendar/set` (`inherit_owner_preferences`): if Anna changes the color, sharing or reminder of
  info@'s calendar, which Jonas has hidden, it would be hidden for her too. That is why every change sends
  along your own `isVisible` (`withOwnVisibility`).

### Private events { #private-termine }

“Private” in the editor sets `privacy: "private"` (RFC 8984 §4.4.3), offered only in your own calendars and
those of shared mailboxes: Stalwart only lets the owner set anything other than `public`
(`assert_privacy_allowed` in `crates/jmap/src/calendar_event/privacy.rs`).

- The hiding is done by the server, not the app: whoever sees the event through a share (deputy, colleagues
  with read rights) only gets times, recurrence and `privacy` from `CalendarEvent/get` – no title, location,
  notes, attendees or reminders (`into_private_view` in `crates/groupware/src/calendar/privacy.rs`,
  `crates/jmap/src/calendar_event/get.rs`). Text search does not find private events for them
  (`crates/jmap/src/calendar_event/query.rs`), and they may not change or delete them
  (`assert_privacy_access`); the same applies via CalDAV. So even someone who queries the JMAP API directly
  reads nothing more.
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

## Photos { #fotos }

A picture appears wherever a person appears (`src/components/ui/avatar.tsx`); without a photo it shows the
initials. Two sources:

- **Colleagues' profile photos.** Under *Settings → Profile* everyone picks a photo; the app crops the center
  to a square, rotates it upright according to EXIF and scales it down to 256 px as JPEG
  (`src/features/photos/make-photo.ts`). Stalwart has no picture field for people (neither `x:Account` nor
  JMAP `Principal`, RFC 9670), so it lives with the Kontext server: `photos/<Konto-ID>.jpg` next to the
  database (`server/photos/`), at most 200 KB, JPEG only (checked by the first bytes).

  `GET /api/photos`
  lists the photos with their version (the file's modification time) for everyone signed in; the app loads
  `/api/photos/<id>?v=<Version>`, which the browser may keep permanently. Everyone can change and delete only
  their own. It shows up in chat, in calls, on tasks, in the employee list, when sharing and next to mail from
  colleagues (found via the account ID or the email address, `src/lib/photo.ts`). A new photo reaches
  the open apps [without a reload](architecture-chat.md#geteilte-daten).
- **Photos in contacts.** JSContact keeps them in `media` with `kind: "photo"` (RFC 9553 §2.6.4).
    - Stalwart only accepts `uri` there, no `blobId` (`crates/jmap/src/contact/set.rs`), so the app writes the
      photo into the card as a `data:` URI; via CardDAV it reaches the phone as `PHOTO`.
    - The app only shows photos embedded in the card: a link to a picture elsewhere would tell that server
      when you look at the contact.
    - From an iPhone or Mac (vCard 3.0, `PHOTO;ENCODING=b;TYPE=JPEG`), Stalwart returns the photo without an
      image type as `data:;base64,…` (calcard 0.3.14, `src/vcard/utils.rs`); the app then recognizes JPEG,
      PNG, GIF and WebP by the first bytes, never SVG.
    - Logos and sounds in `media` are kept on save.
    - Stalwart 1.0 only returns a stored photo as a `blobId`; `listContacts` fetches the bytes with `Blob/get`
      (RFC 9404, `data:asBase64`) and puts them back as a `data:` URI (`src/jmap/contacts.ts`). In an address
      book shared by a colleague, Stalwart 1.0.1 rejects `Blob/get` (`accountNotSupportedByMethod`); the
      contacts then appear without those photos.

A mail itself carries no photo: Gmail shows profile pictures from Google's own accounts, not from the mail.
Next to a mail, Kontext shows the photo of the colleague or contact with the sender's address, but only if
the mail may count as theirs (`fromSender`, see
[sender check](architecture-mail.md#prufung-des-absenders)): a forged “chef@firma.de” from outside gets no face.

The mail list
shows the same picture on every row (`src/lib/row-face.ts`): for this it loads
`header:Authentication-Results:asText:all` with every mail (`SUMMARY_PROPERTIES`) and checks like the
reading view. In “Sent” and “Drafts” it is the first recipient; for a conversation shown as one row, its
last sender. `usePictureOf()` runs once for the whole list, not per row, because it loads the address books.
None of this asks an outside server.

### Company logos { #logos }

Without a photo, a sender gets the logo of their company (`src/lib/sender-logo.ts`, `server/logos/`), once
Company admin has turned it on.

- **Off is the default**, also for installations that update: the switch is `senderLogos` in
  `company_setting`, and only `on` counts; never set, unknown or unreadable means off.
- While it is off, the server contacts no website, notes no domain and serves no logo, not even a stored one.
- Turning it on works at once: the open apps hear it over the
  [live connection](architecture-chat.md#geteilte-daten) and ask.
- Turning it off aborts the running round with its open connections (`stop` in `runner.ts`) and empties the
  table.
- Without Company admin (`STALWART_ADMIN_KEY`) nobody could turn it off again, so there are no logos.

**Fetching is independent of reading.** Only the server contacts the company's website, on its own schedule and for all
known domains. Opening, listing or searching mail never triggers a request to the outside; the browser loads logos only
from Kontext. So a logo cannot reveal who looks at which mail when.

- **For whom:** SPF, DKIM and DMARC only prove that a mail comes from a domain, not whose domain it is; a
  lookalike domain passes them too and can serve a copy of the real icon. So a logo needs all of this:
    - the check confirms the sender (`confirmedCheck`; a mail nobody checked, such as a migrated one, is not
      enough)
    - the registered domain belongs to a contact in a shared address book, or the sender lies under a partner
      or trusted domain
    - neither “Lookalike domain” nor “Name mismatch” applies

  The opened mail also knows the reply address and drops the logo next to any warning (`useSenderPicture`);
  the list does not load it. The common mail providers, where anyone gets a mailbox, have none. “Sent” and
  “Drafts” show no logos.

- **Asking:** when it loads, the app sends `POST /api/logos` with all domains it knows from the shared address books and
  the company's lists, never the domain of the mail being read. The answer names the logos the server has, with a
  version; the app loads them from `/api/logos/<domain>?v=<version>`. What is missing, the server fetches afterwards,
  and the [live connection](architecture-chat.md#geteilte-daten) tells the open apps. A domain without a logo gets the same answer as an
  unknown one.
- **What colleagues can find out:** the logos are the same for everyone, so whoever is signed in can ask for a domain
  and see whether the server already has its logo. That would tell that someone in the company knows it. So the app
  leaves out the domains of an address book its owner shares with nobody (`isShared` in
  `src/features/photos/queries.ts`): what shows is only that the domain is in some shared address book or in the
  company's lists, not in which one.
- **Fetching** (`fetch-logo.ts`, `runner.ts`): from the domain's own website, without a service in between: the icon the
  start page names (`icon-links.ts`), else `/apple-touch-icon.png` and `/favicon.ico`. Only registered domains and only
  addresses on the internet (`server/internet-get.ts`, as for [calendars](#kalender-abonnieren)), only port 443, 20
  seconds per domain, including DNS and all redirects. The first time is when a domain becomes known, such as with a new
  contact; the server looks again after 30 days, after 7 where there was no logo. If the website is away, the old logo
  stays.
- **What counts as a logo** (`image.ts`): PNG and ICO by their first bytes, at most 100 KB and 512 px per side according
  to the file's header. No SVG, which can carry scripts and links, and so no BIMI, whose logos are SVG. The answer
  carries `nosniff` and a `sandbox` policy.
- **Storage:** table `domain_logo`, one row per domain for the whole company, at most 3,000; a domain no app has asked
  for in 90 days goes.

## Contact form { #kontaktformular }

The form (`src/lib/contact-form.ts`) shows first name, last name, company with department
(`organizations` with `units`, RFC 9553 §2.2.3), position (`titles` of kind `title`, §2.2.5), all email
addresses (`emails`, §2.3.1), all numbers (`phones`, §2.3.3) with their kind, the first address with street,
postal code, city and country (`addresses`, components `name`, `postcode`, `locality`,
`country`, §2.5.1), the website (the first link that is neither a document nor a contact link of kind `contact`, §2.6.3), the birthday
(`anniversaries` of kind `birth`, §2.8.1, which the [birthday calendar](#geburtstage) reads) and the note.

In JSContact the kind of a number is stored in two fields: mobile and fax as `features` (`mobile`, `fax`),
work and home as `voice` with the context `work` or `private`.

A card from an iPhone, from a vCard or from merging holds more than the form shows.

- So that nothing is lost on save, `formToCard` only writes the properties whose fields have changed (JMAP
  always replaces a property as a whole), and keeps within them what the form does not know: keys of the
  entries, a second address, region, roles, further departments, titles and middle names in the name,
  documents among the links, other anniversaries.
- Only what would be wrong after a change is dropped: `full` of name and address, `countryCode` for a
  different country.
- The form shows older contacts with “77815 Bühl” in one field as postal code and city separately. A birthday
  without a year (vCard `BDAY:--0504`) fits no date field; the form leaves it empty and unchanged, and the
  contact view shows it.
- The same mapping is used by “Save as contact” and by the tools `create_contact` and `update_contact` of the
  [AI agents](agents.md), whose `email` and `phone` stand for the first address and number.

**Fields from other programs** (`src/lib/contact-fields.ts`, for the app and the server): as with
[appointments](#wiederkehrende-termine), wherever Kontext reads a card from Stalwart or from the copy on the
device, a field whose value does not have the type RFC 9553 gives it counts as left out. So does an entry
without the value it stands for, such as a phone number without `number`, and a year with more than four digits.
Fields Kontext does not know stay as they are. Both share their building blocks (`src/lib/shape.ts`).

## Contact groups { #kontaktgruppen }

A group is a JSContact card with `kind: "group"`; its `members` holds the members' `uid`s (RFC 9553).
Stalwart stores it like any contact. Members always come from the same account, because a `uid` is only
unique there.

## vCard import and export { #vcard-import-und-export }

On import, Stalwart reads the file (`ContactCard/parse`, mapping per RFC 9555). The app splits the file into
individual cards and creates them as blobs with `Blob/upload` (RFC 9404) in the same request, 10 per request
(Stalwart's `parseLimitContact`), so that every result belongs to its card; Stalwart 1.2 answers with a list
per blob, older versions with the card itself.

Cards that already exist in the
address book (same `uid`, or same name and same email address) are skipped; before creating, the app shows
how many are new. The export writes vCard 4.0 (RFC 6350) from the fields the app edits, including groups with
`MEMBER`.
