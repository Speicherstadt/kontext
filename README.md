<div align="center">

<h1>Kontext: the self-hosted, open-source alternative to Google Workspace and Microsoft 365</h1>

<a href="https://kontext.email/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/mail-dark.png">
  <img src="docs/screenshots/mail.png" alt="Kontext in the browser: the inbox with categories, a folder per customer and a mail with a PDF preview" width="900">
</picture></a>

**Mail, calendar, chat, documents and phone for your team – on your own server**<br>
No per-user fees. Made in Europe.

![Status: Beta](https://img.shields.io/badge/Status-Beta-orange)
[![CI](https://github.com/Speicherstadt/kontext/actions/workflows/ci.yml/badge.svg)](https://github.com/Speicherstadt/kontext/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Speicherstadt/kontext?logo=github&label=release)](https://github.com/Speicherstadt/kontext/releases/latest)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue)](LICENSE)
[![Docs](https://img.shields.io/badge/Docs-kontext.email-4f46e5?logo=zensical&logoColor=white)](https://kontext.email/)
[![Docker Pulls](https://img.shields.io/docker/pulls/tristanteu/kontext?logo=docker&logoColor=white)](https://hub.docker.com/r/tristanteu/kontext)

[Why?](#why-kontext) •
[Features](#features) •
[Quick start](#quick-start) •
[FAQ](#faq) •
[Documentation](https://kontext.email/) •
[Development](#development)

🖱️ **[Try the demo](https://kontext.email/demo/)**: with sample data, in the browser, nothing to install •
🖼️ **[Picture tour](https://kontext.email/)**

<sub>🇩🇪 Kontext ist die selbst gehostete Open-Source-Alternative zu Google Workspace und Microsoft 365 für kleine Betriebe: Mail, Kalender, Kontakte, Aufgaben, Team-Chat und Telefonie (Fritzbox oder Cloud-Telefonanlage), DSGVO-freundlich und ohne Kosten pro Kopf.</sub>

</div>

> [!WARNING]
> **Beta:** Kontext is still under heavy development. Make a backup before every update
> ([Backups](https://kontext.email/installation.html#5-backups)).

## Why Kontext?

*Kontext* is German for “context”. Google Workspace and Microsoft 365 are convenient, but every user costs money every month, and the
data sits with a US corporation. Kontext feels just the same in the browser and on the phone, but
runs on **your** server.

**Who is it for?** Small businesses that want the comfort of Google Workspace on their own server:
freelancers, the trades, law firms and medical practices, small and medium-sized businesses. And
self-hosters looking for a web interface for the [Stalwart](https://stalw.art) mail server: Kontext
is a JMAP client for mail, calendar and contacts on Stalwart, see
[Architecture](https://kontext.email/architecture.html).

- **Your data stays with you**: mails, appointments, contacts, chat and calls live on your
  server, in Europe or in your own office. No US provider in between, no trackers.
- **No per-head costs**: ten employees cost the same as one; you pay for the server.
- **Everything about a customer in one place**: their latest mails, next appointments, open tasks and
  calls – a small CRM without an extra tool.
- **One app instead of five**: mail, calendar, tasks, team chat with video calls, the company phone
  and documents, with one sign-in.
- **Open, no lock-in**: open source (AGPL) and standard protocols, so Outlook, Thunderbird,
  iPhone and Android keep working and you can take everything with you at any time.

## Features

In brief per area; the details are on the linked page of the [documentation](https://kontext.email/ueberblick.html).

| Area | What Kontext does |
|---|---|
| 🏠 [Start](https://kontext.email/app.html#startseite) | One page with what is waiting for you: appointments, new mails, tasks, assigned mails, missed calls and chats, in the order you choose |
| ✉️ [Mail](https://kontext.email/mail.html) | Shared mailboxes like info@, assigning mails, internal notes, who is replying right now, reminders of mails open for too long, lists over all mailboxes (“All inboxes”, “All assigned to me”, “All flagged”, “All snoozed”, “All scheduled”, “All sent”), deputies, rules and categories, a reminder when a sent mail gets no reply, search inside attachments, warnings about risky attachments, masked addresses |
| 📅 [Calendar](https://kontext.email/calendar-contacts.html) | Team calendars, answering invitations with one click, “Who's free?”, booking rooms and equipment, a video meeting per appointment |
| 👥 [Contacts](https://kontext.email/calendar-contacts.html#kontakte) | The customer at a glance: latest mails, next appointments, open tasks and calls |
| ✅ [Tasks](https://kontext.email/tasks.html) | List or Kanban board per mailbox, with priorities, from a mail, chat, appointment or missed call |
| 💬 [Team chat & video](https://kontext.email/chat.html) | Channels and direct messages, text formatting, mails as cards, video calls and screen sharing on your own server |
| 📞 [Telephony (CTI)](https://kontext.email/telephony.html) | Your existing phone system (a cloud phone system over SIP, or a router with a built-in phone system like the Fritzbox); calls ring with the caller's contact, click to call, call notes and recent calls on the contact |
| 🔐 [Encryption](https://kontext.email/encryption.html) | OpenPGP and S/MIME, sending confidentially to anyone, encrypted storage and backups |
| 📄 [Documents](https://kontext.email/documents.html) | Word, Excel, PowerPoint and PDF in the browser with [Schreibzeug](https://github.com/Speicherstadt/schreibzeug) |
| 🤖 [AI agents (MCP)](https://kontext.email/agents.html) | Claude and other agents look things up with your permissions and write drafts |
| 🏢 [Company admin](https://kontext.email/company.html) | Employees, mailboxes, rooms and equipment and permissions without IT skills, company signature, a log of who changed what, migration from Microsoft 365 and Gmail |
| 📱 [On every device](https://kontext.email/app.html) | An app without an app store, push notifications, passkeys, light and dark, the version under “About Kontext” |

Across all areas: [one search](https://kontext.email/app.html#alles-durchsuchen) (Ctrl+K) for mails, contacts, appointments, tasks and settings.

Also: [accessibility](https://kontext.email/accessibility.html), everything by keyboard and checked against WCAG 2.2 AA on every push.

## Screenshots

<table>
  <tr>
    <td width="50%"><a href="docs/screenshots/shared-mailbox.png?raw=true"><img src="docs/screenshots/shared-mailbox.png" alt="Shared mailbox info@ in Kontext: a customer inquiry about a heat pump with the category In progress"></a><br><sub><b>Shared mailbox</b>: info@ for the whole team</sub></td>
    <td width="50%"><a href="docs/screenshots/contacts.png?raw=true"><img src="docs/screenshots/contacts.png" alt="Contact Markus Hoffmann with next appointments and latest mails, like a small CRM"></a><br><sub><b>Contacts</b>: the customer at a glance</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="docs/screenshots/calendar.png?raw=true"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/calendar-dark.png"><img src="docs/screenshots/calendar.png" alt="Team calendar in week view with a site meeting, a maintenance appointment and the month overview"></picture></a><br><sub><b>Calendar</b>: week, month, availability</sub></td>
    <td width="50%"><a href="docs/screenshots/tasks-board.png?raw=true"><img src="docs/screenshots/tasks-board.png" alt="Kanban board of the shared mailbox info@ with Open, In progress, Waiting and Done"></a><br><sub><b>Tasks</b>: a Kanban board per mailbox</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="docs/screenshots/chat.png?raw=true"><img src="docs/screenshots/chat.png" alt="Team chat channel with a site report, a shared customer mail as a card and a task created from a message"></a><br><sub><b>Team chat</b>: mails as cards, tasks from messages</sub></td>
    <td width="50%"><a href="docs/screenshots/phone-call.png?raw=true"><img src="docs/screenshots/phone-call.png" alt="CTI in Kontext: a call rings in the browser with the caller's contact, company, number and latest mail"></a><br><sub><b>Telephony</b>: the caller with their latest mail</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <a href="docs/screenshots/phone-mail.png?raw=true"><img src="docs/screenshots/phone-mail.png" alt="Kontext on the phone: inbox with tab bar" width="200"></a>
      <a href="docs/screenshots/phone-read.png?raw=true"><img src="docs/screenshots/phone-read.png" alt="Reading a mail on the phone" width="200"></a>
      <a href="docs/screenshots/phone-calendar.png?raw=true"><img src="docs/screenshots/phone-calendar.png" alt="Calendar day view on the phone" width="200"></a>
      <a href="docs/screenshots/phone-chat.png?raw=true"><img src="docs/screenshots/phone-chat.png" alt="Team chat on the phone with speech bubbles, a file and a mail card" width="200"></a>
      <br><sub><b>On the phone</b>: inbox, reading a mail, calendar and team chat</sub>
    </td>
  </tr>
</table>

## Kontext and the alternatives

| | What it is | What Kontext does differently |
| --- | --- | --- |
| [Google Workspace](https://workspace.google.com), [Microsoft 365](https://www.microsoft.com/microsoft-365) | Mail, calendar and office as a subscription per user | your own server, no per-head costs, chat and phone included |
| [Nextcloud](https://nextcloud.com) | self-hosted files, with mail and calendar as apps | built around mail and the customer, with shared mailboxes and the company phone |
| [Roundcube](https://roundcube.net), [SOGo](https://www.sogo.nu) | proven webmail clients for IMAP | customer view, tasks, chat and phone in one app |
| [Zimbra](https://www.zimbra.com), [Open-Xchange](https://www.open-xchange.com) | groupware for providers and larger companies | built for one server per company |
| [3CX](https://www.3cx.com), [Placetel](https://www.placetel.de) | phone systems with CTI apps | keeps using your phone system and your numbers |

## Quick start

Docker Compose downloads Kontext, the Stalwart 1.3 mail server and Caddy for HTTPS and starts them.
You need a server (amd64 or arm64) with Docker or Podman, your own domain and open ports for mail
and web (25, 80, 443, 465, 587, 993). For ten users a VPS with 2 vCPUs and 4 GB RAM is enough.

No server or no IT of your own? Kontext is available [hosted](https://kontext.email/hosted.html)
or through an IT service provider from the [partner program](https://speicherstadt.org/partner/).

- **Docker Compose:** clone the repository to `/opt/kontext`, copy `deploy/.env.example` to `deploy/.env`
  and fill it in (domain, version, backup target, replace every `change-me`), then
  `docker compose -f deploy/compose.yaml up -d`. The commands are under
  [Starting](https://kontext.email/installation.html#2-starten).
- **Podman Quadlets:** the files are in `deploy/quadlet/`; the steps on a fresh server are under
  [Setting up a VPS](https://kontext.email/vps.html).
- **By an agent:** give Claude Code or another coding agent this repository and SSH access to your
  server and say: “Set up Kontext on my server, following the
  [installation guide](https://kontext.email/installation.html).”

Then set up Stalwart (domain, DKIM, the boss's account) and register Kontext there with one command.
These steps, DNS, telephony, backups and updates are in the
[installation guide](https://kontext.email/installation.html).

## FAQ

<details>
<summary><b>What does it cost?</b></summary>

The software is free (AGPL). You need a server, a VPS from about €5 a month (e.g. at IONOS or
Hetzner) or a machine of your own, and someone who sets it up and keeps it up to date.
</details>

<details>
<summary><b>Stalwart Community or Enterprise?</b></summary>

Kontext runs fully on the free Community edition of Stalwart. An Enterprise license adds a few
things, such as restoring deleted mails and signing in with the company account (SSO), see
[Stalwart Enterprise](https://kontext.email/installation.html#stalwart-enterprise).
</details>

<details>
<summary><b>Does Kontext work with my phone system (CTI)?</b></summary>

Yes, if it can register a SIP device over UDP. A small phone box in the office registers with your
phone system as an IP phone: with a cloud phone system (tested with easybell) or with a router that
has a phone system built in, like the Fritzbox common in Germany. Calls then ring in Kontext with the caller's contact and
latest mail; your numbers and desk phones stay. See [Telephony](https://kontext.email/telephony.html).
</details>

<details>
<summary><b>Does it run on my own PC or NAS?</b></summary>

Yes, anywhere Docker or Podman runs. To receive mail from the internet, though, the machine needs
port 25 reachable from outside, a fixed IP address and a reverse DNS entry; home internet
connections usually block port 25. A small VPS is therefore easier.
</details>

<details>
<summary><b>Does Kontext help with the GDPR?</b></summary>

Yes, with what software can contribute: the data stays on your server, without trackers and
without third parties. The GDPR itself is up to your company, though, for example the data
processing agreement with your hosting provider and the record of processing activities.
</details>

<details>
<summary><b>Do iPhone, Android, Outlook and Thunderbird keep working?</b></summary>

Yes. Stalwart speaks IMAP, SMTP, CalDAV and CardDAV; any mail program and phone can connect
directly. Kontext is the interface in the browser on top.
</details>

<details>
<summary><b>Can I move from Gmail, Microsoft 365 or Outlook?</b></summary>

Yes: IMAP mailboxes, Microsoft 365, Outlook as a PST file, and contacts and calendars from the
Google export. You can also keep using an existing Gmail address. See
[Company admin and migration](https://kontext.email/company.html).
</details>

<details>
<summary><b>Can I use Claude or other AI agents with my mails?</b></summary>

Yes, through MCP: Claude and other agents look things up with your permissions, write drafts and
invite colleagues to appointments; they never send anything outside and never delete anything. See
[AI agents](https://kontext.email/agents.html).
</details>

<details>
<summary><b>Which languages?</b></summary>

German and English, switchable per device. More European languages are planned. The documentation
is in English.
</details>

<details>
<summary><b>Is it secure?</b></summary>

We check automatically, and so can you: the code is open. There is no independent audit yet.

- **Checked automatically:** with Cloudflare's [Security Audit Skill](https://github.com/cloudflare/security-audit-skill) and
  `/security-review` from Claude Code. Feel free to run your own agent over this repository.
- **Hardened:** the browser holds only an httpOnly cookie, the Stalwart tokens are stored encrypted
  on the server; Stalwart's storage is encrypted, backups go encrypted and immutable
  (Object Lock) to S3 storage; a mail loads images from the internet only on request, and a link
  that hides its target asks before it opens; AI agents never send anything outside and delete
  nothing.
- **Kept up to date:** Renovate brings dependency updates as pull requests through CI; known vulnerabilities
  (Dependabot alerts and the OSV database) it fixes outside the schedule, see
  [SECURITY.md](SECURITY.md#keeping-dependencies-up-to-date).
- **Open to everyone:** anyone can read the code and report vulnerabilities, please confidentially as described in
  [SECURITY.md](SECURITY.md).
</details>

<details>
<summary><b>Is Kontext developed with AI?</b></summary>

Yes, to a large extent with coding agents, but not unchecked: every change comes with tests
(unit tests and Playwright on desktop and phone), and CI runs them against a real Stalwart. How it
is built and tested is described under [Development](https://kontext.email/development.html).
</details>

## Documentation

Everything in detail, with search: **[kontext.email](https://kontext.email/)**; the start page is the picture
tour, made for forwarding to customers. For the current state, see the [changelog](CHANGELOG.md) and the
[roadmap](ROADMAP.md).

## Development

[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Bun](https://img.shields.io/badge/Bun-000000?logo=bun&logoColor=white)](https://bun.sh)
[![Hono](https://img.shields.io/badge/Hono-e36002?logo=hono&logoColor=white)](https://hono.dev)
[![React](https://img.shields.io/badge/React-149eca?logo=react&logoColor=white)](https://react.dev)
[![TanStack](https://img.shields.io/badge/TanStack-Router%20%7C%20Query-ff4154?logo=reactquery&logoColor=white)](https://tanstack.com)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-06b6d4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Vite](https://img.shields.io/badge/Vite-646cff?logo=vite&logoColor=white)](https://vite.dev)
[![SQLite](https://img.shields.io/badge/SQLite-Drizzle-003b57?logo=sqlite&logoColor=white)](https://orm.drizzle.team)
[![JMAP](https://img.shields.io/badge/JMAP-mail%20%7C%20calendar%20%7C%20contacts-0f766e)](https://jmap.io)

Requires [Bun](https://bun.sh) 1.4 and Linux or macOS (Windows via WSL).

```bash
git clone https://github.com/Speicherstadt/kontext && cd kontext
bun install
bun run dev   # Stalwart with test data, server and app: http://localhost:5173
```

Sign in as `jonas@weber-haustechnik.test` / `kaffee-werkbank-kontext` (the boss, who also sees
Company admin); `anna@`, `sandra@` and `max@` have the same password. Structure, tests and
releases: [Development](https://kontext.email/development.html).

## Contributing

Bugs and ideas are welcome as issues, with the [bug report form](https://github.com/Speicherstadt/kontext/issues/new?template=bug_report.yml).
Please report security vulnerabilities confidentially, see [SECURITY.md](SECURITY.md). What has to pass
before a pull request is in [CONTRIBUTING.md](CONTRIBUTING.md).

Kontext is a German project: issues and pull requests are in German; issues in English are welcome
too ([Writing issues](https://kontext.email/mitwirken.html#issues-schreiben)).

---

<div align="center">

⭐ **Like Kontext?** A [star on GitHub](https://github.com/Speicherstadt/kontext) helps others find it.

[Report a bug](https://github.com/Speicherstadt/kontext/issues/new?template=bug_report.yml) &nbsp;·&nbsp; [Suggest an idea](https://github.com/Speicherstadt/kontext/issues/new?template=feature_request.yml)

More open-source apps for your own server, for example for accounting, office documents and a document archive: **[speicherstadt.org](https://speicherstadt.org)**

<sub>License: <a href="LICENSE">AGPL-3.0</a> · © Tristan Teufel and contributors · Mirror: <a href="https://git.speicherstadt.org/speicherstadt/kontext">git.speicherstadt.org</a><br>
Anyone who distributes a modified version or runs it for others must offer its source code under the AGPL.<br>
For IT service providers and hosting companies: <a href="https://speicherstadt.org/partner/">partner program</a>.<br>
Kontext is not legal advice: data protection and retention obligations are up to the company; the software helps with them.<br>
Kontext is not affiliated with Stalwart Labs, AVM (FRITZ!Box), Snom, Google, Microsoft, Anthropic or the makers of the other products named here; the names are trademarks of their owners.</sub>

</div>
