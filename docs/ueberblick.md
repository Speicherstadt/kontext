---
title: "Mail, calendar, chat and phone in one app: all features"
description: >-
  All features of Kontext: shared mailboxes, team calendar, contacts, tasks, chat, telephony
  and documents – self-hosted and open source.
---

# Kontext – mail, calendar, chat and telephony on your own server

Kontext is **mail, calendar and contacts that belong to you** – like Google Workspace or
Microsoft 365, just on your own server: shared mailboxes like info@, a calendar for the team,
contacts that show the mails, appointments and tasks for every customer, plus team chat with video calls and
the company phone, on your cloud phone system or the Fritzbox in the office. For freelancers, trades, law firms, medical practices and
medium-sized companies.

Every installation has its own mail server, [Stalwart](https://stalw.art); Kontext is the
interface in the browser and on the phone (installable as an app) and talks to Stalwart over JMAP.
The data stays on your own server – GDPR (DSGVO), nothing is lost when someone leaves, no per-user
fees. Thunderbird, Outlook, iPhone and Android keep connecting over IMAP, SMTP, CalDAV and
CardDAV.

A tour in pictures, made to forward to customers and colleagues, is the
[start page](index.md).

![Kontext in the browser: inbox with the shared mailboxes info@ and rechnung@, categories and an open mail](screenshots/mail.png)

## What's inside { #was-drin-ist }

| | |
| --- | --- |
| [**Mail**](mail.md) | shared mailboxes, all inboxes in one list, categories and rules for the team, search like in Gmail, follow-up, send later, snippets, fetch Gmail and GMX and send as that address, warning about forged senders |
| [**Calendar and contacts**](calendar-contacts.md) | day, week, month, recurring events, invitations, colleagues' availability like in Outlook, video meeting on the appointment; customer view with latest mails and appointments, groups, vCard, shared address books |
| [**Tasks**](tasks.md) | list and Kanban board per mailbox and project, from mails, chat and rules, recurring, reminders as push notifications, CalDAV for Thunderbird and phone |
| [**Team chat and video calls**](chat.md) | channels per shared mailbox, direct messages, threads, mails as cards, calls, video calls and screen sharing over LiveKit |
| [**Telephony (CTI)**](telephony.md) | Calls from your phone system (cloud phone system over SIP or Fritzbox) ring in Kontext with the contact, latest mail and next appointment; softphone in the browser, voicemail as mail, opening hours, call transfer, Snom desk phones, fax as PDF |
| [**Documents**](documents.md) | Word, Excel, PowerPoint and PDF in the browser (Schreibzeug), one folder per shared mailbox, save attachments there and attach files from there |
| [**Encryption**](encryption.md) | OpenPGP and S/MIME in the browser, “Send confidentially” to any recipient, end-to-end encrypted chat |
| [**AI agents (MCP)**](agents.md) | Claude & co. look up customers, mails, appointments and tasks, create drafts and invite colleagues to appointments – never send outside or delete |
| [**Company admin and migration**](company.md) | employees, shared mailboxes with permissions, out of office with a deputy, leaving employees, migration from Microsoft 365, Gmail, Outlook (PST) |
| [**App, phone and account**](app.md) | [start page](app.md#startseite), installable on PC, Android and iPhone, notifications even when the app is closed, phone views with a tab bar of your choice, light and dark, sign-in with a code |
| [**Accessibility**](accessibility.md) | target WCAG 2.2 AA (EN 301 549, BITV 2.0): screen readers, keyboard, contrast, reduced motion; every page checked automatically with axe |

## Mail, task by task { #mail }

| I want to … | Page |
| --- | --- |
| read mails and attachments, print | [Read mail](mail-reading.md) |
| search, sort, snooze, delete | [Sort, search and delete](mail-organize.md) |
| arrange folders, import mail files | [Folders](mail-folders.md) |
| write a mail | [Write a mail](mail-writing.md) |
| send later, request receipts | [Send a mail](mail-sending.md) |
| work through info@ as a team | [Shared mailboxes](mail-team.md) |
| set rules, out of office, a deputy | [Rules and out of office](mail-rules.md) |
| set up signatures and snippets | [Signatures and snippets](mail-signatures.md) |
| use aliases, Gmail, GMX, masked addresses | [Other addresses](mail-addresses.md) |
| understand a warning | [Security](mail-security.md) |

## Running it { #betrieb }

One server per company: a small VPS (for example at IONOS or Hetzner, from about €5 a month) or
a machine in your own building, with Docker or Podman. Kontext, Stalwart and Caddy start with one
Docker Compose file; calls (LiveKit), telephony and documents are added when you
need them. Backups go encrypted with Restic to S3 with Object Lock.
→ [Installation](installation.md)

## What's next { #wie-es-weitergeht }

What comes next and which points are still open is in the
[roadmap](https://github.com/Speicherstadt/kontext/blob/main/ROADMAP.md); what changed in each version
is in the [changelog](https://github.com/Speicherstadt/kontext/blob/main/CHANGELOG.md).
