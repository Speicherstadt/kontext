---
title: "Meeting invitations and free times"
description: >-
  Invite colleagues and customers, see who is free, answer invitations right in the mail and
  send invitations as info@.
---

# Invitations { #einladen }

Invite people to an appointment and answer invitations you get.

Jump to: [Invite](#invite) · [Find a time](#free) · [Answer in the mail](#in-mail)

## Invite people { #invite }

1. Type a name in “Attendees”. Kontext suggests company colleagues first, then contacts and contact groups; you need no address.
2. Check [“Who's free?”](#free) for a time.
3. Save: Kontext sends the invitations.

## Find a free time { #free }

When you invite colleagues, “Who's free?” shows who is busy and suggests the next times when everyone is free,
like Outlook's Scheduling Assistant.

- **Visible to the company:** when colleagues are busy, without titles. You can switch that off per calendar.
- **Outside working hours,** and invitations not yet answered, show as [“Unavailable”](calendar.md#working-hours). Declined ones leave the time free.

[How availability works](architecture-calendar.md#verfugbarkeit)

## Your invitations { #mine }

You can accept, answer “Maybe” or decline. The bell shows what still waits for a reply, and the events of the day.

## Invitations in mail { #in-mail }

When an invitation arrives by mail, from Outlook, Google, Apple or colleagues, you see above the text:

- what, when and where,
- whether it is in the calendar already and what you replied,
- **Accept**, **Maybe**, **Decline** and **Add to calendar**.

The reply goes to the organizer and the event lands in the calendar. If the organizer cancels, “Remove from calendar”
takes it out ([details](architecture-calendar-invitations.md#einladungen-in-der-mail)).

![Invitation from Petra Keller in the mail with Accept, Maybe, Decline and Add to calendar](screenshots/mail-invitation.png)

## What recipients get { #look }

Kontext sends invitations itself, on behalf of the organizer, in the Kontext look.

- **Contents:** time with time zone, location, video meeting, attendees and Yes / No / Maybe buttons.
- **One click** is enough, also for customers without an account. Gmail, Outlook and Apple show their own buttons too.
- **Changes and cancellations** go out the same way.

[How invitations work](architecture-calendar-invitations.md#einladungen)

## Invite as info@ { #as-info }

An event in the calendar of a shared mailbox (info@, rechnung@) invites as the mailbox.

- **Organizer:** info@. The invitation goes out from it and is in its “Sent”.
- **Replies** come back to info@, to everyone who looks after the mailbox, not to the colleague who entered it.
