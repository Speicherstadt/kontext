---
title: "Add, block and offboard employees"
description: >-
  Create accounts with a starting password, reset passwords, block access, offboard people with a
  handover and restore deleted accounts.
---

# Employees and mailboxes { #mitarbeiter-und-postfacher }

Everything about your people is under *Administration → Employees*.

Jump to: [Add](#add) · [Change](#change) · [Rules](#rules) · [Someone leaves](#offboarding) · [Delete](#delete) · [Licence](#edition)

## Add an employee { #add }

1. Open *Administration → Employees* and choose “Add employee”.
2. Enter name and address, pick the shared mailboxes and, if needed, tick “Can use Administration”.
3. Choose “Create”.
4. Kontext shows the starting password only now. Give it to the person, then choose “Done”.

Further addresses like buchhaltung@ can be added to a person as well.

## Passwords and access { #change }

- **Reset password** on the person's entry.
- **Your own password** you change under [*Settings → Password and security*](app-account.md#profil-passwort-und-anmeldung-mit-code). If you no longer know it, another admin resets it for you.
- **Block access:** the person can no longer sign in anywhere, but mail keeps arriving.
- **Lost phone:** [Reset second step](company-second-step.md#zweite-stufe-zurucksetzen) on the person's entry.
- **Out of office for colleagues** (for example during illness): “Set out of office”, with the deputy in the reply.

## Who has a second step { #second-step-list }

The list shows for each person whether a code, a passkey, both or no second step is set up, and above it for how many. Blocked people do not count.

- **Company account:** people who sign in with the [company account](company-sign-in.md#sso) show “Via company account” and are counted separately. Whether it asks for a second step is up to the provider.
- **Set up is not required:** with only a passkey, the password alone still signs in, in Kontext and in mail programs, unless you [require it](company-second-step.md#zweite-stufe-pflicht).

## Rules for employees { #rules }

Use *Rules* on the person's entry, for example “mails from the supplier into the Bestellungen (orders) folder” for a new colleague.

- **The same rules** as under *Settings → Rules* of the person. She sees the ones the boss created there like her own and can change or delete them; the boss sees her own too.
- **“Also apply to mail already in the Inbox”** acts on her inbox.
- **Only those who may open the company admin** can get to other people's rules.

![Rules of Anna Weber in the company admin: mails from the wholesaler as read, emergency service flagged](screenshots/employee-rules.png)

## When someone leaves { #offboarding }

Offboarding blocks access and deletes nothing: emails and mailbox are kept.

1. Open the person's entry and choose “Offboarding”.
2. Choose who takes over the mailbox and where new mails are forwarded, and write the automatic reply.
3. Choose “Offboard” and confirm. The person is blocked and signed out everywhere.

With forwarding, new mails go to that person only and are no longer filed in the old mailbox; what is there stays.

If offboarding reports an error, the person may already be locked out while the mailbox has not been handed over yet. Check the handover and run “Offboard” again.

- **The person's own [calendar links](calendar-sharing.md#link)** stop working with the lock.
- **Links to a shared mailbox's calendar** keep working: [give them a new address](calendar-sharing.md#link).

The colleague who takes over can do everything in the mailbox except send as its address.

??? note "Handed over with Kontext 0.2.4 or earlier"

    Mails moved into such a mailbox lose their [internal notes and assignment](mail-team.md#notes); Kontext asks first. Run “Offboard” again with the same colleague, so that they stay. Enter forwarding and the automatic reply again too, as they replace the earlier ones.

## Delete an account { #delete }

!!! warning "Deleting can be final"

    Without a retention period, the account is gone for good with all mails, calendars, contacts and files. The dialog says how many days it can still be restored.

- **Only with Stalwart Enterprise.** With Stalwart Community there is no deleting, only offboarding, so nothing is lost with one click.
- **How:** “Delete account” on the person's entry.
- **Your own account** cannot be deleted.

### Restore a deleted account { #geloschte-konten }

Only with Stalwart Enterprise ([Installation](installation-enterprise.md#stalwart-enterprise)); with Community the section is missing. With a license Stalwart keeps a deleted account for a while, with mails, calendars and files, and only deletes it for good after that.

You find it under *Employees → Deleted accounts*:

- **Keep for (days):** how long Stalwart keeps deleted accounts (in Stalwart `archiveDeletedAccountsFor` under *Data Retention*). Change it and choose “Save”.
- **At first 0:** even with a license Stalwart then deletes for good right away. A new time applies to accounts deleted after that.
- **The list** shows the accounts still there, with address, when deleted and when gone for good.
- **Also listed:** accounts deleted in Stalwart's interface, if they belong to the company's domains, and shared mailboxes.

**Restore** brings the account back with its mails, calendars, contacts and files. Stalwart only recreates it with name and domain.

- **Kontext adds:** a new password for a person (shown once) and their shared mailboxes, as far as they still exist.
- **The company admin enters again:** the name, further addresses, the right to use *Administration* and a blocked access.
- **Folders** the person had shared, she shares again.

## Stalwart Community or Enterprise { #edition }

Kontext runs with both. Under *Employees* you see which edition the server has; Kontext detects an Enterprise license by itself ([Installation](installation-enterprise.md#stalwart-enterprise)).

With a license you also see how many mailboxes are in use (for example “12 of 25 mailboxes in use”, shared mailboxes count too), until when it is valid and for which domain. It warns from 90 % in use or 30 days before it ends.
