---
title: "Calendar views: day, week, month and print"
description: >-
  Switch between day, week and month, drag events with the mouse, set working hours, search
  appointments, undo a deletion and print the week.
---

# Calendar { #ansichten }

See your appointments, move them around and print them.

Jump to: [Views](#views) · [Drag with the mouse](#drag) · [Working hours](#working-hours) · [Print](#print)

## Views { #views }

There are day, week, work week, month and list. The work week shows Monday to Friday.

- **Remembered:** the chosen view is in the address and stays when you page through or reload.
- **Selected day:** filled in the small month, above its column in the weeks and in its cell in the month. “New event” starts on it, and creating an event in the day or week selects its day. Today has a light blue background, or a solid blue one while it is selected; in the week bar on the phone only its number is blue.
- **Small month:** the tinted days are the ones the view next to it shows; in the month view none are.
- **On the phone** there is no work week: it shows one day with the week bar above it, besides month and list.
- **“New event”** is at the top of the sidebar. On the phone and in a window too narrow for the sidebar, it is the “+” at the bottom right.

## Drag with the mouse { #drag }

This works in the day, week and work week view.

- **Create:** drag across free time, in quarter hours and within one day.
- **Move:** drag the event, also to another day; its end stops at midnight.
- **Change the length:** drag its lower edge.
- **Beyond the visible hours:** drag towards the top or bottom edge and the grid scrolls along, faster the closer
  you get; the mouse wheel works while you drag, too.
- **Cancel:** press Escape while you drag. Switching to another window cancels as well.
- **Touch and pen** scroll instead.

## Working hours { #working-hours }

Set your weekdays, also several time blocks per day, and your time zone under *Settings → Appearance → Working hours*.
They are stored in your account on the server.

- **Colleagues** see the times outside them as “Unavailable”, and likewise an invitation you have not answered. One you declined leaves the time free.
- **“Who's free?”** suggests no events there.
- **Your view:** day and week show the saved working hours, or 7 am to 6 pm if none are set.

## Search events { #search }

Use “Search events” at the top, on the phone behind the magnifying glass.

- **Finds** title, location, description and attendees (“Hoffmann”), past and upcoming.
- **Where:** in the calendars shown, with upcoming ones at the top.
- **Series** appear once. A hit opens the event on its day.

[How the search works](architecture-rules-search.md#termine-und-aufgaben-suchen)

## Right-click an appointment { #menu }

In day, week, month or list, right-click an appointment, or use the context-menu key or Shift+F10. Shift+right-click shows the [browser's own menu](app.md#rechtsklick).

- **Actions:** open, edit, duplicate, answer an invitation, task for the appointment and delete.
- **Same conditions** as on the event itself; the answer you gave has a checkmark.
- **A colleague's private event** only offers “Open”; birthdays have no menu.
- **On the phone** a long press opens no menu.

## Delete and undo { #undo }

Deleting an appointment asks no question; a notice offers **Undo** instead.

!!! warning "Closing the tab keeps the appointment"

    Until the notice is gone the appointment is only hidden. If you close or reload the tab then, the browser asks first;
    if you leave anyway, the appointment stays and no cancellation goes out.

- **Keys:** `z` or Ctrl+Z also undo ([undo everywhere](app.md#ruckgangig)).
- **Also for** one date, “this and all following” or a whole series.
- **While the notice shows,** nothing is deleted and no cancellation goes to the attendees.
- **Signing out** in this tab deletes right away.

In a series, “Delete” leads to these choices:

- “Delete this event only”
- “Delete this and all following” (not on the first date)
- “Delete series”

## Print the calendar { #print }

Use the printer at the top, Ctrl+P or `p`. The open view prints on A4 landscape, for example for the pinboard in the workshop.

| View | What prints |
| --- | --- |
| Week and day | the week in seven columns with time and location, all-day events first |
| Month | the month grid with time and title; extra entries as “+2 more” |
| List | the next seven days from its first |

- **Calendars:** those currently shown, with their colors as a legend at the top and the printing time at the bottom.
- **Tasks** are not printed.
- **Only this sheet** goes to the printer, not the app, and it loads nothing from outside.

![The printed week: seven columns with events, time and location](screenshots/calendar-print.png)

[How printing works](architecture-calendar.md#kalender-drucken)

## Tasks and birthdays in the calendar { #im-kalender }

### Tasks { #tasks }

Your own open tasks show on the day they are due.

- **Week and day:** tasks with a time are at that time in the grid.
- **All day:** tasks without a time and overdue ones (on today) sit with the all-day events.
- **Right-click** opens the task's menu ([Right-click on a task](tasks.md#rechtsklick-auf-eine-aufgabe)).

### Birthdays { #birthdays }

Birthdays from the contacts, from all address books you can see, appear as all-day events.

- **Age:** shown if the year of birth is known (“Petra Keller (52)”), otherwise only the name.
- **Open:** a click opens the contact.
- **29 February** appears on 28 February in other years.
- **Hide:** untick “Birthdays” under *My calendars* (per device).
- **Always current,** but not editable and not on the phone through CalDAV.

[How birthdays work](architecture-calendar.md#geburtstage)

![The month with four birthdays from the contacts, “Geburtstage” (Birthdays) under My calendars](screenshots/birthdays.png)
