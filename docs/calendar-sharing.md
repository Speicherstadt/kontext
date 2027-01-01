---
title: "Share, subscribe and import calendars"
description: >-
  Show and share calendars, add public holidays, subscribe to iCal addresses, import and export
  .ics files and set a default reminder per calendar.
---

# Manage calendars { #kalender-verwalten }

Most of this happens under *Manage calendars* or in the calendar sidebar.

Jump to: [Share](#share) · [Holidays](#holidays) · [Subscribe](#subscribe) · [Import](#import) · [Export](#export)

## Show and hide { #show }

The checkmark in the sidebar shows or hides a calendar, also a colleague's. It applies on all your devices;
for the others the calendar stays as it is.

### Right-click a calendar { #menu }

Right-click it in the sidebar, or use the context-menu key or Shift+F10 on its checkmark. Shift+right-click shows the [browser's own menu](app.md#rechtsklick).

| Menu entry | Offered for |
| --- | --- |
| *Show* | every calendar, *Tasks due* and *Birthdays* |
| *Name and color* | your own calendars and those a colleague shared with you |
| *Share* | your own calendars |
| *Delete calendar* | your own, not the default calendar |
| *Reminder* | calendars you may edit |
| *Export as .ics* | every calendar |
| *Go to tasks* | *Tasks due* |
| *Go to contacts* | *Birthdays* |

Narrow windows and the phone have no sidebar; there the calendars are in *Manage calendars*, with the same
actions except the last two.

## Name and color { #color }

In *Manage calendars*, the pencil next to a calendar opens its name and color, with seven to choose from
([details](architecture-calendar-sharing.md#adressbucher-und-kalender-teilen)).

- **A colleague's calendar,** even a read-only one: the change is only for you. From then on you keep both, name and color, even
  if you changed only one and the colleague changes theirs later. Hiding the calendar does the same.
- **Calendars of shared mailboxes** have no pencil: other members could see the change.

## Default reminder per calendar { #reminder-default }

The bell next to a calendar sets the reminder new events get, separately for events with a time and all-day ones.
Example: “Baustellen” (construction sites), one day before by mail.

- **New events** take it into the form, where you can still change it.
- **Without a setting:** a notification 15 minutes before, none for all-day events.
- **Only for you.** In a shared calendar, as long as you set none, the owner's applies.

![Reminder for “Mein Kalender” (My calendar): 30 minutes before, all-day one day before by mail](screenshots/calendar-default-reminder.png)

??? note "Where the setting is stored"

    In Stalwart on the calendar (`defaultAlertsWithTime`, `defaultAlertsWithoutTime`).

## Share with colleagues { #share }

Share a calendar as availability only, read or edit. To share all calendars with mailbox and contacts at once,
use [Deputy](mail-rules.md#deputy).

## Public holidays { #holidays }

Under *Manage calendars*, choose the federal state. Kontext creates “Feiertage &lt;state>” with the statutory holidays
for this and next year.

- **Free:** they are all-day and block nobody's availability.
- **Phone:** through CalDAV they are on the phone too.
- **New year:** click again and what is missing is added.

[How holidays work](architecture-calendar.md#feiertage)

## Subscribe by address { #subscribe }

Under *Manage calendars*, add a calendar by its iCal address (`webcal://`), for example school holidays, garbage collection or a supplier's events.

- **Own calendar,** also through CalDAV on the phone.
- **Updates** every six hours, or at the push of a button.
- **Availability:** it does not count.
- **End:** “End subscription” deletes it again.

[How subscriptions work](architecture-calendar-sharing.md#kalender-abonnieren)

![Manage calendars with a subscribed calendar and the address of a second one](screenshots/calendar-subscriptions.png)

## Import from a file { #import }

1. Open *Manage calendars → Import from a file*.
2. Choose an `.ics` file, for example an export from Google, Outlook or Apple or a supplier's events.
3. Choose the calendar: your own, a shared one you may edit, or one of info@ & Co.
4. Check the preview and click “Import”.

- **Preview:** each event with date and time, series as “Series”, and how many are new or already there (same UID).
- **Only new ones** are entered. Series keep their changed events, and attendees get no message.
- **No connection:** unlike a subscription, importing a newer file again only adds what is new.

[How import works](architecture-calendar-sharing.md#termine-aus-einer-datei)

![Manage calendars with the preview of an .ics file: four new events, one already there](screenshots/calendar-ics-import.png)

## Export as .ics { #export }

Under *Manage calendars*, the down arrow next to a calendar, your own or shared, saves all its events as `<Kalender>.ics`.

- **Contents:** past and upcoming events, series with changed and skipped dates, attendees with their replies.
- **Status:** a cancelled or tentative event stays so (`STATUS`).
- **Reminders** are left out.
- **Import** it into Google, Outlook, Apple or another Kontext.
