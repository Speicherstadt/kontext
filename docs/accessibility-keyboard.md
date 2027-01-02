---
title: "Use Kontext with the keyboard only"
description: >-
  Skip to content, dialogs, date and time fields, writing mail, focus and shortcuts, and how to do
  without drag and drop.
---

# Keyboard { #keyboard }

Everything can be reached with the keyboard, and the focus is always visible as a frame.

Jump to: [Move around](#move) · [Date and time](#dates) · [Write mail](#write) · [Without a mouse](#no-mouse) · [Shortcuts](#shortcuts)

## Move around { #move }

- **Skip to content** is the first tab stop (visible once focused): past the app bar and sidebar to the mail list, contact list or page content.
- **Dialogs and menus** keep the focus; Escape closes them and the focus returns to what opened them. A new dialog starts in the first field.
- **Small month in the calendar:** one tab stop. Arrow keys go day by day (up and down by a week), Page Up and Page Down by a month, Enter shows the day.

## Date and time fields { #dates }

They take typed values in the app's language: “18.12.2026” in German, “18/12/2026” in English, “14:30”, also short “24.12.” or “930”.

- **Date:** ↓ opens a month: arrow keys, Page Up/Down by a month, Home/End to the ends of the week, Enter picks, Escape goes back.
- **Time:** ↓ opens the quarter hours: ↑/↓, Enter takes it.
- **Phones and tablets** keep the system's pickers, made for the finger.

## Writing a mail { #write }

- **Send:** Ctrl+Enter (Cmd+Enter on a Mac).
- **Enter** in a recipient or subject field does not send: it takes the address you typed, otherwise goes to the next field.
- **Tab** goes from subject to text, past the buttons of attached files, to “Send”, then the other buttons.
- **In a table** Tab goes to the next cell; in a list it moves the item in (Shift+Tab out).
- **Formatting bar:** one tab stop. Shift+Tab from the text leads there, ← and → go from button to button.

## Where the focus goes { #focus }

- **After sending, discarding or closing** a mail: the mail still open, otherwise the mail list; if sending fails, “Send”.
- **After choosing a suggested time** under “Schedule send”: if Kontext asks about external recipients, “Go back” in that question; after going back, “Schedule send” again, or the empty field if Kontext asked about a missing subject or text first.
- **After choosing** how recipients without a key get the mail: “More actions”.
- **After removing** a recipient or attendee with “×”: the same field.
- **Selecting mails or contacts:** the action bar replaces the title. “Select” moves the focus to “Select all”.
- **Clearing the selection** from the bar moves it back to the list: to the row you last selected or opened, otherwise the open one, otherwise the first. Only rows in view count.

## Without a mouse { #no-mouse }

Whatever can be dragged also works without it.

| To move or change | Use |
| --- | --- |
| Mails | “Move to …” (as a file: “Save as .eml”) |
| Folders | “Move”, “Move up”, “Move down” |
| Mailboxes | “Move up”, “Move down” |
| Tasks | their column in the task, or “Status” in their right-click menu |
| Appointments | date and time in the appointment |
| Files | “Attach” |
| Width of the mail list | ← and → on its edge |

## Search and shortcuts { #shortcuts }

- **Search everything:** Ctrl+K (Cmd+K) opens [it](app-start.md#alles-durchsuchen). The focus stays in the field, ↑ and ↓ choose.
- **A screen reader** hears the chosen result, its group and how many there are.
- **Shortcuts** like in Gmail; `?` shows them ([Appearance](app.md#darstellung)). They also work while the focus is in the mail you read; a mail cannot trigger them.

## Enough time { #time }

- **Messages with a button** stay 10 seconds, and as long as the mouse is on them or the focus in them (WCAG 2.2.1).
- **Undo from anywhere:** `z` or Ctrl+Z outside a text field ([Undo](app.md#ruckgangig)).
- **“Undo send”** ends when you have set it to, because the mail then leaves.

## Hints on buttons { #hints }

Buttons with an icon show their name in a small hint in the look of the app (light and dark), not the browser's `title`.

- **When:** after half a second with the mouse, on neighbouring buttons right away, and as soon as a button gets keyboard focus.
- **Closes** with Escape or a click; it doesn't appear when tapping on the phone.
- **Keys** follow the name, for example “Archive” [E] or “Send” [Ctrl] [Enter] (Mac [⌘]). The name is read aloud only once; the hint adds the keys or what follows the name, as with “Fetch now”.
- **Disabled buttons** show no hint; where the reason matters it stands next to them, for example why “Send confidentially” is not possible.

## Questions before an action { #questions }

Kontext asks in its own dialog, in light and dark, never the browser's window, for example before deleting a calendar or leaving a channel.

- **Buttons:** one names the action, such as “Delete calendar”, next to “Cancel”.
- **Focus starts on “Cancel”,** so Enter right after the question does not run the action. A key still held down does nothing until released.
- **Some questions in the settings** appear in place of their button instead.

Afterwards the focus goes:

- **From a menu:** back to its “…” button, or, after a right-click menu, to the row's own control, such as a calendar's checkbox.
- **If that was deleted too** (a chat message, a channel): to the next link or button in the list, or the previous one after the last.
- **Lists of checkboxes only,** such as calendars: to the next or previous checkbox in the same way.
- **Empty list:** to what is nearest, such as the next group of tasks.
