---
title: "Search, sort, snooze and delete mail"
description: >-
  Find any mail with Gmail-style search, flag and categorise it, snooze it until later, undo
  mistakes and get deleted mail back.
---

# Sort, search and delete { #ordnen-und-finden }

Here you find mails again, mark what still needs doing and clear out the rest.

Jump to: [Search](#search) · [Snooze](#snooze) · [Undo](#undo) · [Trash and spam](#trash)

## Search { #search }

The search works like in Gmail, across all folders and mailboxes, with suggestions as you type. Trash and spam are only searched with `in:`.

| Type | Finds |
| --- | --- |
| `von:` / `from:` | sender |
| `an:` / `to:` | recipient |
| `betreff:` / `subject:` | word in the subject |
| `hat:anhang` / `has:attachment` | mails with attachments |
| `ist:ungelesen` / `is:unread` | unread mails |
| `ist:markiert` / `is:flagged` / `is:starred` | flagged mails |
| `kategorie:` / `category:` / `label:` | a category |
| `in:info@` | a mailbox |
| `in:Archiv` / `in:archive` | a folder, by name or path |
| `nach:` / `after:` / `seit:` | from that day on |
| `vor:` / `before:` | before that day |

- **Dates:** `1.10.2026`, `1.10.` (this year), `2026-10-01`, `heute` / `today` or `gestern` / `yesterday`.
- **Quotes** keep a phrase together, such as `betreff:"neues angebot"`.

The search also finds words that only appear in a PDF, Word or Excel attachment; such results are marked “in attachment”.

## Flag for follow-up { #flag }

“Flag” (`s`, in the toolbar or in the menu of a line) marks a mail with a flag and tints its line orange.

- **Other programs** such as Thunderbird show the flag too.
- **In a shared mailbox** like info@ all members see it.
- **On the phone** you can set [swiping](app.md#am-handy) to flag.

## Categories { #categories }

Categories such as “In progress”, “Waiting for reply” or “Done” label mails.

- **Several per mail** are possible.
- **Your own** categories in addition: up to 30 per mailbox.
- **By rule:** a [rule](mail-rules.md#rules) can set a category.
- **In info@** the whole team sees them, and several people can edit the list at once without undoing each other's changes.

## Snooze { #snooze }

Snooze puts a mail out of the way until later today, tomorrow, Monday, in a week or a set time. Then it
is back at the top of the inbox, unread, even with the app closed.

- **Several at once:** use the alarm clock in the bar above the selection.
- **In “All inboxes”** this works across your own and shared mailboxes.
- **Coming back:** snoozed mails of all inboxes that return also appear at the top there.

![Two selected mails from your own mailbox and info@, above them the snooze menu with tomorrow, Monday and in a week](screenshots/snooze-many.png)

## Sort the list { #sorting }

Use the icon with the two arrows at the top of the list, also on the phone.

- **Order:** newest or oldest first, by sender or subject (A–Z), or largest first.
- **Grouped first:** unread, flagged or mails with a category, in the order of the categories. Within a group the newest are on top.
- **Applies to** all folders, lists such as “All inboxes” and search; the choice stays saved on the device.
- **Own order:** Snoozed and “All snoozed” sort by time of return, Scheduled and “All scheduled” by send time.
- **Conversation view:** the whole conversation counts. A flagged or unread mail puts it on top, shown with its newest mail.
- **Loading more** keeps the order, because the server sorts.

![Inbox with the open “Sort by” menu, “Unread first” selected](screenshots/mail-sort.png)

## Select several mails { #select }

1. On the PC, tick the checkbox left of a row, Ctrl/Shift-click or press `x`.
2. On phone and tablet, choose “Select” or long-press a row, then tap more rows.
3. Choose what to do: archive, delete, snooze, spam, read/unread, flag, create tasks, forward as attachment, category or move.

- **Checkbox:** it replaces the sender picture when the mouse or keyboard focus is there, or mails are selected.
- **Narrow list:** the last actions move under “More actions” (the three dots).
- **Shift-click** selects everything from the mail you last opened or selected.
- **Clear:** `Esc` clears the selection before it closes the open mail.

## Right-click menu { #menu }

Right-click a mail in the list, or use the context-menu key or Shift+F10.

- **Reply, reply all and forward,** except on drafts.
- **Also:** archive, delete, read/unread, flag, spam, snooze, move, category, create a task and forward as attachment.
- **On a selected mail** it acts on the whole selection, then without replying if there are several.
- **Browser menu:** Shift+right-click shows the [browser's own menu](app.md#rechtsklick).
- **On the phone** a long press selects instead. With one mail selected that is not a draft, “More actions” offers reply, reply all and forward.

## Swipe on the phone { #swipe }

Swiping a mail to the left archives it, to the right marks it read or unread. You can change [each direction](app.md#am-handy).

## Undo { #undo }

After archiving, deleting (to the trash), spam and moving, “Undo” appears in the message at the bottom.
This works for one mail, several selected or a swiped one.

!!! warning "Not everything can be brought back"

    Mails deleted for good (from trash or spam) and mails moved to another mailbox cannot be undone.

- **Keys:** `z` or Ctrl+Z do the same while the message is there ([undo everywhere](app.md#ruckgangig)).
- **Partly moved:** if only some mails could be moved, the message says how many stayed, and “Undo” takes back the others.

## Empty spam and trash { #trash }

At the top of the list in Spam and Trash you can empty the folder. Kontext asks first and names the number of mails.

!!! warning "Deleted is deleted"

    Stalwart's Community Edition keeps nothing.

- **Also elsewhere:** a mail that is also in another folder only leaves spam or trash.
- **Shared mailboxes:** only those who are allowed to delete there can empty them.

![Trash with “Empty trash” and the confirmation](screenshots/empty-trash.png)

## Get back mail deleted for good { #restore }

This needs **Stalwart Enterprise**; with the Community Edition the entry does not exist. Stalwart keeps
such mails for as many days as the company administration sets under *Backup*, none at first
([Company admin](company-server.md#deleted)).

1. Open *Settings → Deleted items*, or **Deleted for good** in the trash.
2. Each mail shows subject, sender, deletion date and how long it is still kept.
3. **Restore** puts it back in the inbox a moment later. **Delete for good** removes it from retention.

You see your own mails and those of shared mailboxes you are a member of. The list also shows files,
events, contacts and filter rules, but Stalwart 1.1 only restores mails.
