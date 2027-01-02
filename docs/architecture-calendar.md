---
title: "Availability, recurring events, reminders"
description: >-
  How the Kontext calendar works: availability and working hours, recurring events, time zones,
  reminders, holidays and birthdays.
---

# Calendar

Finding free times, recurring events and reminders, holidays, birthdays and printing.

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
(crates/jmap/src/principal/availability/events.rs). Calendars with `includeInAvailability: "none"` do not count.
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

### Sharing, suggestions and working hours { #arbeitszeiten }

- **Sharing:** the level “Availability only” (`mayReadFreeBusy`) per colleague, plus “All colleagues” for
  everyone at once and “Include in availability” (`includeInAvailability`) per calendar.
- **Suggestions** (`src/lib/availability.ts`): on the half hour, Mon–Fri 7 am–6 pm, in the length of the
  event; tentative events count as busy. When changing an event, its old time is left out for those who
  already received it; someone who is only just being added has a real other event at the same time.
- **Working hours** (`src/jmap/calendar-settings.ts`, `src/lib/working-hours.ts`): each person maintains
  their working hours in Stalwart's singleton `x:CalendarSettings.workingHours` (days, several time blocks
  per day as a `List` object, times as `HH:MM`, time zone). Stalwart reports times outside them in
  `Principal/getAvailability` as `busyStatus: "unavailable"`, and an invitation the person has not answered yet
  the same way, without saying which it is. It leaves out a declined one (since 1.4.0,
  `is_declined_or_delegated` in `crates/groupware/src/calendar/availability.rs`), so that time is free.

  Kontext shows both, times outside working hours and unanswered invitations, hatched as “Unavailable”, suggests no events there and derives the visible hour range of day and week views from them. If the
  default role lacks the permissions `sysCalendarSettingsGet` / `sysCalendarSettingsUpdate` (servers before
  1.2), the card shows a hint about `STALWART_UPDATE_ROLE_PERMISSIONS=true`.

### Rooms and view { #raeume }

- **Rooms and equipment** (`server/company/resources.ts`, `src/features/calendar/resource-field.tsx`):
  Stalwart 1.2 keeps them as `x:Account` with `@type: "Resource"` (`kind: "room" | "equipment"`,
  `booking: Automatic | Manual`, `Duration` in JMAP as milliseconds). `Principal/get` returns rooms as
  `type: "location"` and equipment as `type: "resource"` (`crates/jmap/src/principal/get.rs`);
  `Principal/getAvailability` works directly for them (`principal/availability/mod.rs`). In the event they are
  entered per RFC 8984 §4.4.6 with `kind: "location"` or `"resource"`; Stalwart answers invitations
  automatically via iTIP, and managers (`delegateIds`) see the resource's calendar in their JMAP session.
- **View:** on the desktop one row per attendee with bars across the day, the chosen time framed; on the
  phone the status per attendee and a schedule with time running downward.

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

Each event has at most one reminder, stored as a JSCalendar alert (RFC 8984 §4.5.2, in iCalendar a `VALARM`): an
offset before the start (`OffsetTrigger`, `relativeTo: "start"`) and `action` “display” (notification) or
“email” (mail). The form offers only one. Stalwart triggers several, but skips those due within an hour
(inclusive) after the last one it triggered (`minTriggerInterval` in `x:CalendarAlarm`; `build_next` in
`crates/services/src/task_manager/tasks/alarm.rs`).

The choices range
from “At the start” to “1 week before”; for all-day events from “On the day” to “1 week before”, each at
9 am (`src/lib/reminders.ts`). Reminders from other programs that the form cannot represent (several, after
the end, at a fixed time) are shown as “Own” and left unchanged on save. New events with a time remind
15 minutes before by notification, as Kontext used to do for every event; events without a reminder do not
remind.

Stalwart triggers both, even when Kontext is closed (`crates/services/src/task_manager/tasks/alarm.rs`):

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

All-day events have no time zone; Stalwart computes their reminder in the calendar's `timeZone`, which Kontext
does not set, otherwise in UTC (`time_zone` in `crates/groupware/src/calendar/alarm/alerts.rs`), so email and
push arrive at 10 am (11 am in summer time) instead of 9 am. Reminders for events in calendars of shared
mailboxes go to everyone who sees the mailbox.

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
