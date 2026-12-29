---
title: "Move from Microsoft 365, Gmail or Outlook"
description: >-
  Fetch each employee's mails, contacts and calendars from Gmail, GMX, Microsoft 365, an Outlook
  PST file or a Google export.
---

# Move to Kontext { #umzug-nach-kontext }

Under *Settings → Company → Migration* the boss fetches an employee's data from the old system. A migration can be repeated safely; duplicates are skipped.

Jump to: [By source](#sources) · [Connect a mailbox](#imap) · [Upload a file](#file) · [Categories](#categories)

## What comes along { #sources }

| From | How | What comes along |
| --- | --- | --- |
| **Gmail, GMX, WEB.DE, Telekom, IONOS, STRATO, your own server** | IMAP with (app) password, synced every 15 minutes until you finish it | mails with folders or labels and keywords |
| **Microsoft 365** | an app in the company's Microsoft account (Graph) | mails with folders and Outlook categories, contacts, events and series |
| **Outlook (PST file)** | upload | mails, contacts, events |
| **Google export** | upload vCard and iCalendar | contacts and calendars |

## Connect a mailbox { #imap }

1. Open *Settings → Company → Migration* and choose “Connect mailbox”.
2. Pick the person and the provider.
    - Gmail, GMX and other IMAP: enter the previous email address and (app) password.
    - Microsoft 365: the first time, enter tenant ID, client ID and secret and choose “Check connection and save”; then pick the “Mailbox in Microsoft 365”.
3. Choose “Connect and import”.

The import then syncs every 15 minutes until you choose “Finish migration”. After that nothing more is fetched and the saved password is deleted.

## Upload a file { #file }

1. Choose “Upload file” and pick the person under “For”.
2. Choose a `.pst`, `.vcf` or `.ics` file.
3. Choose “Upload and import”.

## Categories { #categories }

A mailbox holds up to 30 categories. If the old one brings more, those already in the new mailbox stay, and the migration's entry lists the categories without room; all mails come along. Create one of them later under the same name, once there is room, and it shows on its mails.

## Keep the old address { #old-address }

Whoever wants to keep their old address permanently connects it as a [further mailbox](mail-addresses.md#weitere-postfacher-gmail-gmx-webde-co).

Setup: [Installation → Turn on company admin](installation-company-admin.md#firmenverwaltung-einschalten) and [Migration](installation-company-admin.md#umzug). Technical details: [Architecture → Migration](architecture-migration.md#umzug).
