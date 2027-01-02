---
title: "Company admin: people, mailboxes and settings"
description: >-
  Run your company in Kontext without IT skills: employees, shared mailboxes, signature, email
  security, backups and the move from your old system.
---

# Company admin

Under *Administration* the boss (or the office manager) runs the company themselves – without
Stalwart's admin interface and without IT skills. It has its own icon above *Settings* at the bottom of the bar on the
left, on a phone its own entry under *More*; only company admins see it.

Jump to: [Add someone](company-employees.md#add) · [Someone leaves](company-employees.md#offboarding) · [Lost phone](company-second-step.md#zweite-stufe-zurucksetzen) · [Move from another system](company-migration.md)

## What you manage

### People and sign-in

- [**Employees**](company-employees.md): add, block and offboard people, set their rules and out of office.
- [**Second step**](company-second-step.md): require a code or passkey, reset it after a lost phone.
- [**Sign-in**](company-sign-in.md): company account (SSO) and sign out after inactivity.

### Company settings

- [**Shared mailboxes and rooms**](company-mailboxes.md): info@ and rechnung@, meeting rooms, company cars.
- [**Texts and logo**](company-texts.md): company signature, legal footer, out-of-office templates, app name and icon.
- [**Email security**](company-email-security.md): “External” hint, phishing reports, spam filter, encryption, Exchange.
- [**Server, backup and records**](company-server.md): backups, server health, deleted mails, activity log.

### Move to Kontext

- [**Migration**](company-migration.md): from Microsoft 365, Gmail, GMX, Outlook (PST) and Google export.

## Calendar, chat and telephony { #kalender-chat-telefonie }

| Setting | What you set |
| --- | --- |
| Calendar availability | turn it on for everyone |
| Team chat | retention period |
| Telephony | phone system (Fritzbox or cloud), who rings, voicemail, opening hours ([Telephony](telephony.md)) |

### Team chat retention { #chat-retention }

!!! warning "A shorter retention deletes for good"

    When you shorten it and choose “Save”, Kontext asks once and then deletes older messages, with their photos and files, at once and for good. After that it does so every hour.

1. Open *Administration → Team chat*.
2. Under “Keep messages” choose the period, from 30 days to 5 years, or “Forever”.
3. Choose “Save”.

Setting up on the server: [Installation → Turn on company admin](installation-company-admin.md#firmenverwaltung-einschalten).
Technical details: [Architecture → Company admin](architecture-company.md#firmenverwaltung).
