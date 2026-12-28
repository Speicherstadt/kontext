---
title: "Team tasks and Kanban boards from mails"
description: >-
  Tasks per mailbox and project: from mails and chats, as list or Kanban board, with reminders,
  recurrence and sync to Thunderbird and phones.
---

# Tasks

In Kontext, tasks belong where the work comes from: with the mail, the customer, the shared mailbox.

Jump to: [Create a task](#aufgaben-anlegen) · [Boards](#boards) · [Delete](#aufgaben-loschen) · [Thunderbird and phone](#in-thunderbird-und-am-handy)

Every mailbox has its board: your own, and one for info@ and rechnung@ that everyone who works there sees. Boards for
projects such as “Baustelle Hoffmann” (the Hoffmann job site) keep their tasks apart.

![Kanban board of the shared mailbox info@ with Open, In progress, Waiting and Done](screenshots/tasks-board.png)

## Creating tasks { #aufgaben-anlegen }

The “New task” dialog takes title, due date, reminder, assignee, board and priority. A reminder picked there moves along with a different due day, just as in the task.

In the open task you also find checklists, notes, linked [documents](documents.md) and **Repeat**: daily, on weekdays, weekly, monthly or yearly.

### Tasks from mails, chats and more { #from }

- **From a mail:** “Task” (`t`) takes the subject, links mail and contact, and archives the mail if you want. The mail shows its task.
- **Several mails:** “Create tasks” makes one per selected mail.
- **From a chat message,** linked in both directions.
- **From an appointment:** “Task for the appointment” in the open appointment, on computer and phone; one click leads back.
- **By rule:** a mail rule creates a task for every match, even when the app is closed.
- **From a missed call:** “Call back” ticks itself off once someone has spoken with the number ([Telephony](telephony.md)).

An appointment task could be “Material für die Abnahme bestellen” (order material for the acceptance inspection).

### Quick entry { #quick }

In the field above the list and under “+” of a board column, words in the title set due date and priority. The “New task” dialog does not read them.

- **Due date:** only the last word counts. “Call back Hoffmann tomorrow” or “Rückruf Hoffmann morgen” is due tomorrow.
- **Date words,** in either language: `heute`, `morgen`, `übermorgen`, `today`, `tomorrow`.
- **Also:** weekdays (`montag` … `sonntag`, `monday` … `sunday`), short German ones (`mo`, `sa`) and dates like “30.10.”.
- **Priority** anywhere: `!hoch` or `!high`, `!mittel` or `!medium`, `!niedrig` or `!low`; the shortcut leaves the title.
- **Without `!`,** a word stays: “Regal hoch hängen”.
- **Not recognized:** short English weekdays (`mon`, `sat`) and phrases like “day after tomorrow”.

Example: “Rohrbruch Keller !hoch heute” becomes “Rohrbruch Keller”, high priority, due today.

## Views { #ansichten }

- **My tasks, Today, Upcoming, Done.** Completed tasks stay visible and searchable for 30 days.
- **List or Kanban:** grouped by due date, or a board with Open, In progress, Waiting, Done; drag cards between columns.
- **Custom columns** per board (“Material bestellt”, material ordered …), up to ten.

### Priority and order { #priority }

- **Priority:** High, Medium, Low or none (default), shown on open cards and rows as arrows (two up, one up, one down).
- **In the list,** higher priority comes first within a due-date group.
- **Card order** per board, in the dialog of “Columns”: “Own order” (drag as you like) or “By priority”.
- **By priority:** High, Medium, Low, none, then by due date; dragging only moves a card to another column.
- **For everyone:** the choice applies to all who see the board.

### Boards for projects { #boards }

“+” next to “Boards” (on the phone the “+” chip) creates a board in a mailbox: in your own just for you, in info@ for everyone there.

- **Where:** below the mailbox's board, with its own columns.
- **Rename or delete** with the pencil; a deleted board's tasks move to the mailbox's board.
- **Move a task** there through the “Board” field.

### Hide completed and search { #search }

- **Hide completed:** the switch with the crossed-out eye above list and board; per device.
- **Show again:** “… completed – show” at the end of the list or in “Done”. The “Done” view always shows them.
- **Search:** the field above the list finds title, note, checklist and assignee, on all boards you see, completed ones too.
- **All words** must appear, also as parts (“zaun” finds “Zaunpfosten”). A hit opens the task ([details](architecture-rules-search.md#termine-und-aufgaben-suchen)).

## Deleting tasks { #aufgaben-loschen }

The first click on the trash can asks “Really delete?”, only the second deletes.

- **Where:** on the computer on hovering a list row; in the open task at the top right, on the phone too.
- **Who:** whoever may write on the board: your own and shared mailboxes you are a member of.
- **A colleague's board:** a task assigned to you there you can edit, but not delete.

## Right-click on a task { #rechtsklick-auf-eine-aufgabe }

On the computer, right-click a task, or use the context-menu key or Shift+F10. This works in the list, on a board card, on the contact and on calendar chips.
Shift+right-click shows the [browser's own menu](app.md#rechtsklick).

| Entry | What it does |
| --- | --- |
| Done / Reopen | completes or reopens the task |
| Status | the board's columns, current one checked |
| Priority | None, High, Medium, Low |
| Due | Today, Tomorrow, Next week, No date |
| Delete | asks first; not on a colleague's board |

- **Undo Done:** a notice offers **Undo**, also with `z` or Ctrl+Z ([more](app.md#ruckgangig)). The task returns to its column, also after the ring in the calendar.
- **Status** on a board moves a card without dragging.
- **Due** keeps the time, and the reminder moves along. “Next week” is the next Monday.
- **No date** is offered when a date is set; it takes date and time away.
- **One task at a time:** tasks cannot be selected.
- **On the phone** a long press opens no menu; the task offers the same in its view.

## Everywhere in Kontext { #uberall-im-kontext }

- **On the contact:** open tasks linked to the card or to any mail with them, older and shared-mailbox mails included.
- **In the calendar:** what is due each day.
- **In the bell:** newly assigned tasks and those due today.
- **Notifications:** reminders and assignments arrive on the device, even when Kontext is closed.
- **Live:** colleagues' new or moved tasks appear right away.

## In Thunderbird and on the phone { #in-thunderbird-und-am-handy }

Kontext provides the boards, project boards included, as **CalDAV task lists**, in both directions: title, note, due date,
done, recurrence, reminder and priority.

| Program | How to connect |
| --- | --- |
| Thunderbird | calendar “New Calendar …” → “On the Network”, server address from *Settings → Tasks in other apps*, check the lists |
| Android | DAVx⁵ with tasks.org or jtx Board, “Login with URL and user name” |
| iPhone and iPad | *Settings → Apps → Reminders → Accounts → Add Account → Other → Add CalDAV Account* |

On iPhone and iPad, enter the full server address with `/dav/`: the domain alone leads to the calendars in Stalwart.

Sign in with your mail address and password.

!!! warning "With two-step verification"

    Create one password per app under *Settings → Tasks in other apps → App passwords* and enter it instead of your own.

- **Name it** like “Thunderbird Büro” (Thunderbird office). It is shown only when created.
- **Limited:** it applies only to tasks there, not to signing in to Kontext.
- **Revoke** each one individually; the list shows when it was last used.

![App passwords in the settings](screenshots/app-passwords.png)

Priority travels as the standard iCalendar value. An app that saves a task without priority removes it in Kontext too, like other fields.
Thunderbird, DAVx⁵ and the iPhone only load what changed since the last sync ([details](architecture-modules.md#aufgaben)).
