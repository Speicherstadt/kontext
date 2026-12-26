---
description: >-
  Accessibility in Kontext: target WCAG 2.2 AA (EN 301 549, BITV 2.0), use with keyboard and
  screen reader, contrast, light and dark, reduced motion, how it is tested and what is still
  open.
---

# Accessibility

Kontext should be usable by everyone, including with a screen reader, with the keyboard only or with
enlarged text. The target is **WCAG 2.2 level AA**, the core of the European standard
EN 301 549 and thus of the BITV 2.0, which applies to public bodies. In public tenders and for
workplaces of employees with disabilities (SGB IX § 164), that is the benchmark.

## What Kontext does for it { #was-kontext-dafur-tut }

- **Screen readers:** Every button without text has a name (“Reply”, “Mark as read”),
  icons next to it are hidden. Messages like “Sent” or errors are read aloud
  (`role="status"` and `role="alert"`). A message with “Undo” also names the key, Ctrl+Z or Cmd+Z; on the
  phone and for other buttons it says that the button is at the end of the page. Lists, select fields and the recipient field carry the
  matching roles; the open mail, the selected day and the selected view are marked as
  current. In the mail list, an unread mail starts with “Unread”, before the sender. The hint below a
  field is read with the field; a wrong entry marks the field as invalid, and its message is read
  aloud. The page is marked up in the selected language (`lang`).
- **Keyboard:** Everything can be reached with the keyboard, and the focus is always visible as a frame.
  The first tab stop is “Skip to content” (visible as soon as it has focus): past the app bar
  and sidebar to the mail list, the contact list or the content of the page. Dialogs and
  menus keep the focus, Escape closes them, and afterwards it is back on whatever opened
  them; a new dialog starts in the first field. The small month in the calendar is a single
  tab stop: the arrow keys go from day to day (up and down by a week), Page Up and
  Page Down by a month, Enter shows the day. Date and time fields take typed values
  in the app's language (“18.12.2026” in German, “18/12/2026” in English, “14:30”, also short “24.12.” or “930”); ↓ on
  the date opens a month to pick from (arrow keys, Page Up/Down by a month, Home/End to the ends
  of the week, Enter picks, Escape goes back to the field) and on the time the quarter hours
  (↑/↓, Enter takes it). On phones and tablets, the system's pickers stay, which are made for the
  finger. Ctrl+Enter (Cmd+Enter on a Mac) sends the mail you are writing. Enter in a recipient or
  the subject field does not send: it takes the address you typed, otherwise it goes on to the next
  field. Tab goes from the subject to the text and from there, past the buttons of attached files, to
  “Send”, then to the other buttons; in a table Tab goes to the next cell, in a list it moves the item
  in (Shift+Tab out). The formatting bar is a single tab stop: Shift+Tab from the text leads there, ←
  and → go from button to button. After sending, discarding or closing a mail, the focus goes on in the
  mail that is still open, otherwise in the mail list; if sending fails, on “Send”. After choosing
  how recipients without a key get the mail, it is on “More actions”. After removing a recipient or
  attendee with its “×”, it is in the same field.
  While mails or contacts are selected, the bar with the actions replaces the title: “Select” moves the focus to “Select all”, and
  clearing the selection from the bar moves it back to the list: to the row you last selected or opened, otherwise to the open one, otherwise to the first. Only rows in view count, so the list does not jump.
  Whatever can be dragged also works without a mouse: mails via “Move to …” (as a file via “Save as .eml”), folders via “Move”, “Move up” and “Move down”, mailboxes via the latter two, tasks via
  their column in the task or “Status” in their right-click menu, appointments via date and time in the appointment, files via “Attach”, the width of the mail list with ← and → on its edge.
  Ctrl+K (Cmd+K) opens the [search over everything](app.md#alles-durchsuchen): the focus stays in the field, ↑ and ↓
  choose, a screen reader hears the chosen result, its group and how many there are.
  On top of that, there are keyboard shortcuts like in Gmail; `?` shows them ([App, phone and account](app.md)).
  They also work while the focus is in the mail you are reading; a mail itself cannot trigger them.
- **Enough time:** A message with a button stays for 10 seconds, and as long as the mouse is on it or the focus
  is in it (WCAG 2.2.1); `z` or Ctrl+Z reaches “Undo” from anywhere outside a text field
  ([Undo](app.md#ruckgangig)). “Undo send” ends when you have set it to, because the mail then leaves.
- **Hints on buttons:** Buttons with an icon show their name in a small hint
  in the look of the app (light and dark), not in the browser's `title`. It appears after half
  a second above the mouse, on neighboring buttons right away after that, and also as soon as the button
  gets focus via the keyboard; Escape or a click closes it, and it doesn't appear when tapping on the
  phone. After the name come the keys of the shortcut, for example “Archive” with
  [E] or “Send” with [Ctrl] [Enter] (on the Mac [⌘]). The name is read aloud only once, as
  the button's name; the hint adds the keys or, as with “Fetch now”, what follows the name. A disabled button
  shows no hint; where the reason matters, it is shown visibly next to it, for example why
  “Send confidentially” is not possible right now (`src/components/ui/tooltip.tsx`).
- **Questions before an action:** Kontext asks in a dialog of its own, in light and dark, never in
  the browser's window, for example before deleting a calendar or leaving a channel. Its button
  names the action, such as “Delete calendar”, next to “Cancel”. The focus starts on “Cancel”, so
  Enter right after the question does not run the action; when the question came from a menu, the
  focus goes back to its “…” button, or, after a right-click menu, to the row's own control, such
  as a calendar's checkbox (`src/components/ui/confirm.tsx`, `src/components/ui/context-menu.tsx`).
  If that was deleted along with, say, a chat message or a channel, the focus goes to the next link or
  button in the list, or to the previous one after the last; in a list of checkboxes only, such as the
  calendars, it goes to the next or previous checkbox in the same way. If the list is empty then, it goes
  to what is nearest to it, such as the next group of tasks (`src/lib/focus.ts`).
  A key still held down from the answer does nothing there until it is released.
  Some questions in the settings appear in place of their button instead.
- **On the phone:** What a long press opens there, for example the actions for a chat message,
  a screen reader or a keyboard reaches through a button of its own, which shows as soon as the
  keyboard focus is on it; when the sheet closes, the focus returns there, unless the choice opened
  something, such as the field for editing. Pinch-to-zoom
  is blocked as in an installed app, including in a mail; larger text comes from the
  font size of the browser or the system, on the desktop from Ctrl and Plus.
- **Contrast:** Text has at least 4.5 : 1 against its background, the border of a checkbox and the
  ring around the chosen color 3 : 1, in light and dark. With forced colors (contrast themes on
  Windows) the system draws the checkboxes; switches and the dots for something new show in system
  colors, and the color pickers of categories and calendars keep their colors. Whatever is
  selected, open or highlighted (menus, lists, filters, navigation, the chosen color) has a frame in
  the system's highlight color; the size and color menus of the editor do not show the current
  choice yet. Disabled controls take the system's color for disabled text (`src/styles.css`,
  `e2e/forced-colors.spec.ts`).
- **Reduced motion:** If “Reduce motion” is on in the system settings, sheets,
  hints and dialogs appear without animation.
- **Light and dark** follow the device or the choice under *Settings → Appearance*.

## How it is tested { #wie-es-gepruft-wird }

On every push, `e2e/accessibility.spec.ts` checks with [axe-core](https://github.com/dequelabs/axe-core)
every page (sign-in, Mail, New mail, Calendar, Contacts, Chat, Tasks, Settings,
Documents) in light and dark, on the desktop and on the phone, against the rules of WCAG 2.2 AA. A
single violation turns the test red. `e2e/keyboard.spec.ts` goes through the paths with the keyboard only:
skip to content, dialogs open and closed, the small month, sending with Ctrl+Enter. In addition, the other end-to-end tests find elements the way a
screen reader finds them (by role and name), and so check the labels along the way.

A machine only finds part of the problems, though. Whether a label is understandable, the
reading order is right and a flow can be done with a screen reader has to be checked by a
human.

## What is still open { #was-noch-offen-ist }

- **Manual testing:** A complete pass with NVDA, VoiceOver and TalkBack is still pending,
  as is a test following the BITV test procedure by an independent body.
- **Mails from outside:** How accessible a received HTML mail is depends on its sender.
- **Zooming on the phone:** Pinch-to-zoom is not possible (see above); a strict reading of WCAG
  1.4.4 requires it.
- **Video calls:** There are no live captions yet.
- **Documents:** Word, Excel and PowerPoint are opened by [Schreibzeug](documents.md); how far its
  editor can be used with a screen reader is described in its own documentation.

## Accessibility statement { #barrierefreiheitserklarung }

Public bodies have to publish an accessibility statement for their applications. If you run
Kontext, you can take this page as a basis: compliance status
“partially compliant” as long as the manual testing is pending, with the open points
above as non-accessible content.
