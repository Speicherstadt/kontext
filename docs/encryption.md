---
title: "Encryption for mail, chat and files"
description: >-
  What Kontext protects with TLS, disk encryption, OpenPGP, S/MIME and end-to-end chat, what it
  does not protect, and where to set it up.
---

# What Kontext encrypts

How Kontext protects mail, chat, tasks and files, and where the protection ends.

Jump to: [Not protected](#not-protected) · [Set up your key](encryption-keys.md#creating) · [Send confidentially](encryption-send.md) · [Limits](#grenzen-und-offene-punkte)

Not everything has to be end-to-end encrypted. Kontext runs on your business's own server, and search, rules, notifications with text and tasks from mails need a server that can read the content.

End-to-end encrypted means: only sender and recipient can read it, not the server. It is there where it counts: toward the outside and for selected confidential conversations.

## Not protected { #not-protected }

This is not protected, and not the goal:

!!! warning "Unlocked device, server administrator"

    - **A device in someone else's hands and unlocked.** The longer a key stays unlocked there, the more it can read ([Keeping the key unlocked](encryption-keys.md#entsperrt-lassen)).
    - **The server administrator** can read everything except what is end-to-end encrypted.

## Five building blocks { #reihenfolge }

All five are implemented ([Roadmap](https://github.com/Speicherstadt/kontext/blob/main/ROADMAP.md)).

| Block | What it is | Page |
| --- | --- | --- |
| 1 | baseline protection for everything | below |
| 2 | one key per person | [Your key](encryption-keys.md) |
| 3 | PGP in mail, encrypted storage | [PGP in mail](encryption-mail.md) |
| 4 | “Send confidentially”, S/MIME, link with code | [Send confidentially](encryption-send.md) |
| 5 | confidential conversations in chat | [Confidential chat](encryption-chat.md) |

How they work inside: [Architecture → Encryption](architecture-encryption.md).

## What it protects against { #wovor-geschutzt-wird }

| Threat | Example | Building block |
| --- | --- | --- |
| Eavesdropping in transit | open Wi-Fi, other mail servers along the way | 1 |
| Stolen disk or backup | server theft, backup at the service provider | 1 |
| Confidential data going out | medical findings, tax documents, payslips | 2, 3, 4 |
| Confidential data inside | HR matters that should not lie readable on the server | 5 |

Confidential data going out concerns customers, authorities and tax advisors (GDPR (DSGVO) Art. 32, professional secrecy § 203 StGB).

## Baseline protection { #baustein-1-grundschutz-unsichtbar-fur-alles }

Invisible, for everything.

- **Mail and app travel encrypted:** the app and server only talk over HTTPS. Incoming, Stalwart accepts encrypted connections.
- **Also between mail servers:** Stalwart requires encryption where the recipient promises it (MTA-STS, DANE), and otherwise attempts it (STARTTLS).
- **A stolen disk is unreadable:** the server's disk is encrypted (LUKS or similar) and backups are stored encrypted (e.g. restic), as the [installation](installation.md) describes.
- **What that covers:** Stalwart's mailboxes, Kontext's database (chat, tasks) and the chat's files.
- **Also,** Stalwart encrypts mail and files itself with a server key that isn't stored in its database, and compresses them. The setup command turns this on ([Encrypting storage](installation.md#speicher-verschlusseln)).
- **Visible:** next to “Show details”, a mail shows whether it arrived at your server encrypted. Unencrypted arrival is marked yellow; what originated on the server (invitations, mail between colleagues) shows nothing.
- **Checked:** the company admin (“Email security”) shows per domain MX, SPF, DMARC, MTA-STS with the policy mode, TLS-RPT, DANE (TLSA with DNSSEC) and HTTPS, with what to do.
- **Not visible there:** the encrypted disk; the page links to the instructions.

## Limits and open points { #grenzen-und-offene-punkte }

What Kontext deliberately doesn't protect, or can't do (yet):

- **Search** can't look into the text or attachments of encrypted mails. Sender, recipients and date stay searchable.
- **Subject:** searchable only if just your server encrypted the mail. Mails the sender encrypted say “Confidential message” outside.
- **Rules** run when a mail arrives. Of a mail the sender encrypted they see only what is outside; a mail your server encrypts is still readable to them then.
- **Confidential chat** messages aren't searchable, since the server can't read the text.
- **The server still sees,** in confidential chat: channel names, who is a member, who writes when, who is mentioned, who reacts and how large files are – just not what they say.
- **Trust in colleagues' keys:** your own server delivers their public keys, and Kontext encrypts to what it gets.
- **A changed key** brings a notice, but does not block sending. Confidential chat therefore relies on your server delivering the right keys.
- **Meetings via a link** (with guests without an account) are not end-to-end encrypted; guests have no key.
- **Opened mails only until reload or sign-out:** text and subject of an opened encrypted mail stay only in the tab's memory. After a reload it says “Encrypted” again until you open it.
- **Unlocked keys:** the S/MIME certificate stays unlocked only until reload or sign-out. So does your key, unless [“Keep unlocked”](encryption-keys.md#entsperrt-lassen) keeps it across a reload, never past signing out.
- **The copy for reading without a network** ([installed app](architecture-app.md#ohne-netz)) holds normal mails, appointments and contacts on the device.
- **That copy** is protected by the device's lock and disk encryption, not by a key of Kontext's own (it would have to lie beside it).
- **Encrypted mails:** only the line in the list gets into the copy (sender, date, subject as the server shows it), never content or anything decrypted.
