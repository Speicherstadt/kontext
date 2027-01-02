---
title: "Shared mailboxes: work through info@ as a team"
description: >-
  Assign mails in info@ and rechnung@, leave internal notes, see who is replying and get
  reminded of mails that stay open too long.
---

# Shared mailboxes { #im-team }

Mailboxes such as info@ or rechnung@ are read and answered by several people. Here you hand out
mails, keep notes and see what is still open.

Jump to: [Assign a mail](#assign) · [Who is replying?](#who-is-here) · [All inboxes](#all-inboxes) · [Overdue mails](#overdue)

## Where you find them { #find }

Shared mailboxes appear in every member's sidebar under “Mailboxes”, below your own mailbox. They go by
their full address everywhere: in lists, tasks, chat, calendar and contacts
([how it works](architecture-mailboxes.md#gemeinsame-postfacher)).

- **Permissions per person:** no access, read only, or read and send.
- **Replies** go out as info@, with the name of the person who replied.
- **Who replied:** the list shows who has already replied (“Jonas · 14:02”).
- **Names:** the categories in the sidebar and the storage bar of a shared mailbox name the mailbox they belong to.

To write as info@ from your own mailbox, see [Write a mail](mail-writing.md#as-shared).

## Assign a mail { #assign }

1. Open the mail in info@ and choose “Assign”.
2. Pick a person: “Assign to me”, a colleague from the mailbox, or nobody.
3. When the work is finished, tick it off as “Done”.

Everyone in the mailbox sees the assignment on the mail and in the list, behind the sender (“Anna”, then
“Done”). Your own open mails stand out as a filled teal badge.

- **Filters:** “Assigned to me” and “Open” show what is still waiting for you or for the team.
- **No marks there:** under “Assigned to me” no row is marked, as all are yours.
- **Archiving** a mail assigned to you ticks it off as “Done”, and “Undo” takes back both.
- **Making a task** from it and archiving it along the way keeps it open, since the work is not done yet.

[More about assigning](architecture-team-mail.md#mails-zuweisen)

## Mails that stay open too long { #overdue }

The company can set per shared mailbox after how many working days an open mail is overdue
([Remind of open mails](company-mailboxes.md#open), [details](architecture-team-mail.md#offene-mails)).

- **Mark:** a small hourglass in the list and “Open for more than 2 working days” above the mail.
- **Clearing it:** “Done” or a reply takes the mark away, also for the earlier mails of the same conversation.
- **Reminder:** the assigned person gets one notification; without an assignment, every member does.
- **Grouped:** several reminders at once, for example right after switching it on, come as one.
- **No reminder** if you switched off notifications for the mailbox or are signed out everywhere.
- **Left out:** newsletters and automatic mails; only mails in the inbox count.
- **Longest waiting:** choose “Open” and sort by “Oldest first”.

??? note "How the working days are counted"

    - Weekends do not count.
    - What arrives after midnight or on a weekend counts from the next working morning at eight.
    - Public holidays are not known.

## Internal notes { #notes }

“Internal note” above a mail keeps something for the team at the mail itself, for example “goodwill
until Friday, agreed on the phone”.

!!! warning "Moving a mail takes its notes along"

    If you move a mail to another mailbox, its notes and its assignment go with it, and whoever reads that mailbox
    can read them.

- **Older shares:** a colleague's mailbox shared or handed over to you with Kontext 0.2.4 or earlier cannot take notes and
  assignments. Kontext then says what would be lost and moves the mail only if you choose “Move anyway”.
- **To keep them,** have the mailbox [shared with “Edit” again](mail-rules.md#deputy), or
  [handed over again](company-employees.md#offboarding).

- **Visible:** every member sees a note with name and time.
- **Changing:** you change and delete only your own notes.
- **Two windows:** if you changed the same note elsewhere meanwhile, Kontext shows that text and asks before overwriting it.
- **Conversations** show the notes of all their mails, and a small note sign in the list says that there is one.
- **Length:** plain text of up to 2,000 characters.
- **Search** does not find mails by their notes.

A note stays inside. It is not part of a reply, a forwarded or printed mail, a mail saved as a file or an
exported mailbox, and AI agents do not get it ([details](architecture-team-mail.md#interne-notizen)).

## Who is at this mail? { #who-is-here }

While a colleague has a mail of a shared mailbox open, it says above the mail “Anna Weber is reading
this too”. While they write a reply, it says “Anna Weber is replying”.

- **In the list** the mail carries a small eye or pen, with the name on hover.
- **Replying anyway:** if you reply all the same, Kontext asks once.
- **It goes away** when the mail is closed, the reply sent or discarded, or the app is in the background.
- **A started reply** still counts while the app is in the background.
- **Delay:** after a lost connection or a laptop put to sleep it takes up to two minutes.
- **Privacy:** only people who can open the mailbox see it, and nothing about it is stored.
- **Not in your own mailbox**, nor in one released to a deputy.

[How it works](architecture-calls.md#wer-ist-an-der-mail)

## All inboxes in one list { #all-inboxes }

“All inboxes” shows your own mailbox and the shared ones together. The same lists exist over all mailboxes:

| List | What it shows |
| --- | --- |
| All assigned to me | your open mails from info@, rechnung@ and the like, with their number |
| All flagged | flagged mails, with their number |
| All snoozed | what comes back first is on top |
| All scheduled | what goes out next is on top |
| All sent | also what went out from info@; no unread count |

- **All scheduled** only appears while a mail waits in one of the other mailboxes.
- **Mailbox name:** each row from another mailbox than your own names it.
- **Answering:** a mail opened there is read and answered in its own mailbox.

[How the combined lists work](architecture-other-mailboxes.md#alle-posteingange)

## Categories, tasks and chat { #categories }

- **Categories** such as “In progress”, “Waiting for reply” or “Done” make a small task list the whole team sees.
- **Discuss instead of forwarding:** “Discuss” (`b`) brings a mail as a card into the [team chat](chat.md).
- **Task** (`t`) turns a mail into a [task](tasks.md).
- **Snippets** are standard replies, your own and shared ones for info@ ([how to use them](mail-signatures.md#snippets)).

More about categories under [Sort, search and delete](mail-organize.md#categories).
