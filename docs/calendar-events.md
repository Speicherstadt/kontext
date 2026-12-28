---
title: "Events: series, rooms, video and reminders"
description: >-
  Edit recurring events, book rooms, add a video meeting and documents, set reminders, keep
  an appointment private and duplicate it.
---

# Events { #im-termin }

What you can set on an appointment.

Jump to: [Series](#series) · [Location](#location) · [Video meeting](#video) · [Reminder](#reminder)

## Recurring events { #series }

When you change or delete an event of a series, choose:

- **“This event only”**
- **“This and all following”**: the series ends before that event and a new one with your changes starts there, like in Google and Outlook.
- **“All events in the series”**

[How series work](architecture-calendar.md#wiederkehrende-termine)

![Editing an event of a series with “This and all following”](screenshots/series-following.png)

## Move or duplicate { #duplicate }

If you change the date or time of the start, the end moves with it. The duration stays, as in Google and Apple.

“Duplicate” opens the editor with a copy, for example for the second appointment at the site.

- **Copied:** title, location, video meeting, attendees, notes, reminder, “Show as”, calendar, documents and duration.
- **Date:** at first that of the original.
- **Invitations:** a new event is saved, so attendees get one as with any new event.
- **From a series** only the one event is copied, without recurrence; you can choose it again. The copy is independent.
- **Read-only events,** such as an invitation, can be copied too; the copy lands in your own calendar.

![Event “Baubesprechung Hoffmann” as a copy in the editor](screenshots/event-duplicate.png)

## Location { #location }

From three letters on, “Location” suggests addresses and businesses from OpenStreetMap, for example
“Bäckerei Müller, Hauptstraße 5, 79098 Freiburg”. Free text like “Besprechungsraum 2” (meeting room 2) still works.

!!! warning "What you type goes to a location service"

    The Kontext server, not your browser, sends it to Photon (komoot). The suggestions can be switched off with `PLACES_URL=`.

- **Open in maps:** the link on the event opens Apple Maps (iPhone, iPad, Mac) or Google Maps (otherwise).
- **On the phone** the maps app opens, and navigation is one tap away. Kontext itself shows no map.

[How locations work](architecture-calendar-invitations.md#orte-im-termin)

## Video meeting { #video }

One click creates a link. Customers join in the browser without an account as soon as someone from the company is there.

“Join” shows where it leads and asks first if the link is suspicious, as in a mail
([Where a link leads](mail-security.md#links)). See also [Team chat and video calls](chat.md#videocalls-und-besprechungen).

## Notes { #notes }

Web addresses in the notes are links. HTML notes, such as a Teams invitation from Outlook, appear formatted with “Join the meeting” as a link.

- **Scripts and internet pictures** stay out, as in a mail.
- **Editing:** notes you leave untouched stay formatted. If you change them, they are saved as text and links stay as addresses.
- **Answer page** of an invitation shows them the same way.
- **Long notes** are folded; “Show more” opens them, and so does tabbing to a link in them.

[How notes work](architecture-calendar-invitations.md#notizen-eines-termins)

## Documents and tasks { #documents }

- **Attach a file** from [Documents](documents.md). Invited colleagues may open it if you may share the file; invitees from outside cannot.
- **Shared mailbox files** are shared as the mailbox.
- **“Task for the appointment”** creates a [task](tasks.md) linked to it, and from the task one click leads back.

## Rooms and equipment { #rooms }

If the company admin has set up rooms or equipment, the event shows “Room or equipment”.

- **Availability** shows right away when the room is free.
- **Answer:** Stalwart accepts automatically, or declines a double booking. The reply shows on the event like a person's.
- **Managers** see their rooms' calendars in the calendar list.

## Reminder { #reminder }

Each event can have a reminder from “At the start” to “1 week before”. All-day events remind in the morning, on the day or days before.

| Kind | How it reaches you |
| --- | --- |
| Notification | a push from the Kontext server, where notifications are on |
| Mail | sent by Stalwart |

Both arrive even when Kontext is closed ([details](architecture-calendar.md#erinnerungen-an-termine)).
A default per calendar is set under [Manage calendars](calendar-sharing.md#reminder-default).

![New event with a reminder one day before by mail](screenshots/event-reminder.png)

## Private events { #private }

Tick “Private” in the editor, in your own calendars and those of shared mailboxes.

- **Through a share,** also as a deputy, people see only “Private” with the time.
- **Hidden:** title, location, notes and attendees. They cannot change the event.
- **Shared mailboxes:** their members see everything in the mailbox's calendar and can change it.
- **Server side:** Stalwart itself already leaves out the details.
- **Lock:** private events carry a small lock ([details](architecture-calendar-sharing.md#private-termine)).
