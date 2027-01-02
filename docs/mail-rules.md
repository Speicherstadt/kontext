---
title: "Mail rules, out of office and deputy"
description: >-
  Sort mail on arrival with server rules, switch on an out-of-office reply and give a colleague
  access as your deputy in one step.
---

# Rules and out of office

Rules and the absence reply run on the mail server, so they work when Kontext and your computer are off.

Jump to: [Rules](#rules) · [Out of office](#abwesenheit-und-signaturen) · [Deputy](#deputy)

## Rules { #rules }

A rule says: if sender, recipient, subject or text match, then do something with the mail.

| What a rule can do |
| --- |
| move to a folder |
| flag |
| set a category |
| forward |
| create a task |
| mark as read |

1. Open a mail in your own mailbox and choose “Create rule …” under “More actions”, or choose “New rule” under *Settings → Rules*.
2. Set the conditions under “If” and what happens under “Then”.
3. If you like, tick “Also apply to mail already in the Inbox”: the rule runs once over the newest 1,000 mails there.

   It moves, marks as read, flags and categorises as chosen, but forwards nothing and creates no tasks.
4. Choose “Save rule”.

Rules for info@ are set by the company administration.

Rules run on arrival, even when Kontext is closed. They do not apply to
[fetched mails](mail-addresses.md#limits) from other mailboxes.

![Settings, rules: mails from a law firm to “Steuerberater” (tax advisor), delivery notes to “Lieferanten” (suppliers) and read, newsletters read](screenshots/rules.png)

## Out of office { #abwesenheit-und-signaturen }

1. Open *Settings → Out of office* and tick “Turn on out-of-office reply”.
2. If you like, set a period (“From”, “to”), a subject and a message.
3. Add a “Deputy”, who appears as a separate line in the message.
4. Choose “Save”.

Anyone who writes to you gets this reply once. It works together with your own rules.

- **Templates:** if the company has created some, “Template” fills in name, end date and deputy. You can change it freely.
- **For colleagues,** for example when ill, the company administration enters the absence, with a deputy in the reply ([Company admin](company-employees.md#change)).

## Deputy in one step { #deputy }

1. Open *Settings → Deputy* and choose a colleague.
2. Under “Access” choose “View” or “Edit”, and under “What” tick the mailbox, calendars and contacts.
3. Choose “Share”.

The colleague finds the mailbox under “Mailboxes” (“Mailbox of …”), and calendar and contacts under “Shared with me”.

| Choice | Your deputy can |
| --- | --- |
| View | see mails, events and contacts, and mark mails read or flag them |
| Edit | also file and delete mails, and change events and contacts |

Stalwart does not separate marking from viewing, so “View” includes it.

!!! warning "What a deputy cannot do"

    A deputy cannot send on your behalf or create folders. Folders you create later are not included (share again), except Scheduled.

- **Mailbox shared with “Edit” in Kontext 0.2.4 or earlier?** Share it again with “Edit”, so that mails your deputy moves to you keep their [internal notes and assignment](mail-team.md#notes). Under “What” tick only the mailbox: “Share” sets everything ticked to “Edit”.
- **Live:** changes in what you shared show in their open app within 30 seconds, without reloading.
- **Who has access** shows every colleague who may read or change any of it, including items shared one by one via “Share”.
- **Revoke all** takes all of that away at once. Only when you are busy stays visible, as for everyone.

[How deputies work](architecture-calendar-sharing.md#vertretung)

![Settings, Deputy: Max Becker may edit mailbox, calendar and contacts](screenshots/deputy.png)
