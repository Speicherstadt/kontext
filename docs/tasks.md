---
description: >-
  Tasks and Kanban boards for the team: from mails and chat messages, one board per shared
  mailbox and more for projects, custom columns, recurring tasks, reminders as push notifications, sync with
  Thunderbird, tasks.org and Apple Reminders over CalDAV.
---

# Tasks

In Kontext, tasks belong where the work comes from: with the mail, with the customer, with the
shared mailbox. Every mailbox has its board – your own and one for info@ and
rechnung@ that everyone who works there sees. On top of that come boards for projects (“Baustelle
Hoffmann”, the Hoffmann job site), so that their tasks don't sit among all the others.

![Kanban board of the shared mailbox info@ with Open, In progress, Waiting and Done](screenshots/tasks-board.png)

## Views { #ansichten }

- **My tasks, Today, Upcoming, Done.**
- **List or Kanban:** grouped by due date or as a board with Open, In progress, Waiting,
  Done – drag cards between the columns.
- **Custom columns** per board (“Material bestellt”, material ordered …), up to ten.
- **Priority:** High, Medium or Low, or none (the default). Open cards and rows show it as arrows
  (two up, one up, one down). In the list, within a due-date group, higher priority comes first.
- **Card order** per board, in the dialog of “Columns”: “Own order” (drag cards as you like) or
  “By priority” – High before Medium before Low before none, then by due date. In that mode
  dragging only moves a card to another column. The choice is kept for the board,
  for everyone who sees it.
- **Boards for projects:** “+” next to “Boards” (on the phone the “+” chip) creates a board in a
  mailbox – in your own just for you, in info@ for everyone there. It sits below the mailbox's
  board, has its own columns and can be renamed or deleted with the pencil; the
  tasks of a deleted board move to the mailbox's board. A task moves there through the
  “Board” field.
- **Hide completed:** The switch with the crossed-out eye above the list and board
  hides checked-off tasks; at the end of the list or in the “Done” column,
  “… completed – show” brings them back. The choice applies per device; the “Done” view always shows
  them.
- **Search tasks:** The field above the list searches all tasks you can see – on
  all boards, completed ones too – by title, note, checklist and who they are assigned to; every
  word has to appear, also as a part (“zaun” finds “Zaunpfosten”). A hit opens the
  task. [More](architecture.md#termine-und-aufgaben-suchen)

## Deleting tasks { #aufgaben-loschen }

On the computer, a trash can appears when you hover over a row of the list; in the
open task it is at the top right (on the phone too). The first click asks “Really
delete?”, only the second one deletes. Whoever may write on the board can delete: your own board and
the shared mailboxes you are a member of. A task that a colleague assigned to you on
her own board you can edit, but not delete.

## Right-click on a task { #rechtsklick-auf-eine-aufgabe }

On the computer, a right-click on a task opens its menu, also with the context-menu key or
Shift+F10 – in the list, on a card of the board, on the contact and as a chip in the calendar:

- **Done**, or **Reopen** for a completed one. Done shows a notice with **Undo**, which puts the task back
  into the column it was in, wherever the menu is (the ring in the calendar does the same).
- **Status:** the columns of its board, the current one checked; on the board this moves a card
  without dragging it.
- **Priority:** None, High, Medium or Low.
- **Due:** Today, Tomorrow or Next week (the next Monday), keeping the time; the reminder moves
  along as in the task. With a date set, “No date” takes the date and time away.
- **Delete**, after a question; not on a colleague's board, as above.

Tasks cannot be selected, so the menu always acts on the one task. Shift+right-click shows the
browser's own menu; on the phone a long press opens no menu of its own, and the task offers the same in its
view.

Ticking off a task in the [calendar](calendar-contacts.md#kalender) shows a message with **Undo**, also with `z` or
Ctrl+Z ([more](app.md#ruckgangig)).

## Creating tasks { #aufgaben-anlegen }

- **Quick entry:** a word at the end sets the due date: “Rückruf Hoffmann morgen” or “Call back Hoffmann
  tomorrow” is due tomorrow. German and English words work in either interface language: `heute`, `morgen`,
  `übermorgen`, `today`, `tomorrow`, the weekday names (`montag` … `sonntag`, `monday` … `sunday`) and dates like
  “30.10.”, and the short German weekdays (`mo`, `sa`). Short English weekdays (`mon`, `sat`) are not
  recognized because they would clash with titles such as “Kabel Sat”; neither are phrases of several words (“day
  after tomorrow”), because only the last word counts. A shortcut anywhere in the text sets the priority and is removed
  from the title: `!hoch` or `!high`, `!mittel` or `!medium`, `!niedrig` or `!low`. The day stays the last word:
  “Rohrbruch Keller !hoch heute” is a task “Rohrbruch Keller” with high priority, due today. A word without the `!`
  (“Regal hoch hängen”) stays in the title.
- **From a mail:** “Task” (`t`) takes the subject, links the mail and the contact
  and archives the mail if you want; the mail then shows its task. “Create tasks”
  makes one per selected mail.
- **From a chat message**, linked in both directions.
- **From an appointment:** “Task for the appointment” in the open appointment, on the computer and on the phone – for example
  “Material für die Abnahme bestellen” (order material for the acceptance inspection). The task shows the appointment and opens it with one
  click.
- **By rule:** A mail rule creates a task for every matching mail, even when the
  app is closed.
- **From a missed call:** “Call back”, which checks itself off as soon as someone has spoken with the
  number ([Telephony](telephony.md)).
- **Recurring:** daily, on weekdays, weekly, monthly, yearly.
- **Priority** in the “New task” dialog and in the task.
- **Checklists, notes, assignees, due date, reminder**, linked
  [documents](documents.md). The reminder can already be chosen in the “New task” dialog;
  a different due day takes it along there, just as in the task.

## Everywhere in Kontext { #uberall-im-kontext }

- **On the contact** you see their open tasks – those linked to the card and those for every
  mail with them, including older ones and mails in shared mailboxes like info@ –, **in the calendar** what is due on each day,
  **in the bell** newly assigned tasks and those due today.
- **Reminders and assignments** arrive as notifications on the device, even when Kontext is
  closed.
- **Live:** New or moved tasks of colleagues appear right away.

## In Thunderbird and on the phone { #in-thunderbird-und-am-handy }

Kontext provides the boards, including the project boards, as **CalDAV task lists** – in both
directions, with title, note, due date, done, recurrence, reminder and priority:

- **Thunderbird:** in the calendar “New Calendar …” → “On the Network”, enter the server address from
  *Settings → Tasks in other apps*, check the task lists.
- **Android:** DAVx⁵ with tasks.org or jtx Board, “Login with URL and user name”.
- **iPhone and iPad:** *Settings → Apps → Reminders → Accounts → Add Account →
  Other → Add CalDAV Account*, as the server the full address with `/dav/` (the domain alone leads to
  the calendars in Stalwart).

You sign in with your mail address and password. **With two-step verification**, you create
one password per app under *Settings → Tasks in other apps → App passwords* (for example “Thunderbird Büro”, Thunderbird office)
and enter it there instead of your own. It is shown only when it is
created, applies only to the tasks there, not to signing in to Kontext, and can be
revoked individually; the list shows when each one was last used.

![App passwords in the settings](screenshots/app-passwords.png)

Priority travels as the standard iCalendar value ([details](architecture.md#aufgaben)). An app
saving a task without priority removes it in Kontext too, like the other fields.

Thunderbird, DAVx⁵ and the iPhone only ask for what has changed since the last sync
(`sync-collection`), instead of loading all tasks every time.
[More](architecture.md#aufgaben)
