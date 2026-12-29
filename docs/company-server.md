---
title: "Backups, server health and activity log"
description: >-
  Check the nightly backup, see delivery problems, bring back deleted mails and see who changed
  what in the company admin and when.
---

# Server, backup and records { #server }

See that your server is fine and who changed what.

Jump to: [Backup](#backup) · [Server health](#health) · [Deleted items](#deleted) · [Activity log](#protokoll)

## Backup { #backup }

Under *Backup* you see where backups go, how the last run went, how full the storage is, the time of the nightly backup, “Back up now” and the log.

The units must be set up on the server ([Installation → Backups](installation.md#5-backups)). Otherwise it says “Control isn’t set up on the server”.

## Server health { #health }

Only with Stalwart Enterprise; with Community the entry is missing. It is under *Settings → Company → Server health* and covers the last 24 hours or 7 days.

- **Mails:** how many arrived, were filed as spam, were sent or were undeliverable, with a small chart per hour or day.
- **Sign-ins and queue:** failed sign-ins and how many addresses Stalwart blocked for them, what waits in the queue, and storage used by the mailboxes.
- **Delivery problems:** mails to outside that did not arrive, with the other server's reply (“550 5.1.1 User unknown”) and whether Stalwart gave up or will retry.

Stalwart must record metrics and deliveries for this ([Installation](installation-enterprise.md#serverzustand)).

## Get deleted mails back { #deleted }

Only with Stalwart Enterprise; with Community neither of the following exists.

- **How long:** under *Backup* you set how many days Stalwart keeps permanently deleted mails. Enter it and choose “Save”. 0 (as at first) keeps nothing; the time applies to what is deleted from then on.
- **Each person** restores their own mails for that long under *Settings → Deleted items* ([Mail](mail-organize.md#restore)).
- **For others:** **Deleted items** on an employee's entry and on every shared mailbox opens the same list. Restore (into the inbox) or delete permanently.
- **Permissions:** the Kontext server needs rights for this, which the [setup command](installation.md#einrichtungsbefehl) grants.

## Activity log { #protokoll }

Under *Settings → Company → Activity log*. Only people who may use Company admin see it.

Every change in Company admin leaves one entry: who made it, when, what it was (“New password issued”, “Mailbox changed”) and for whom. So a company with several admins can answer who gave Anna access to rechnung@, and when.

- **Order and filter:** newest first; filter by person or account (who acted or was affected) and by type.
- **Export as CSV** saves the current selection, all of it and not only what is on the page, ready for Excel.

### What is stored { #stored }

- **Stored:** time, name and address of who acted and of the accounts affected, the kind of change, and for settings what was set (“Switched on”, the number of days).
- **Readable after deletion:** names stay readable after an account is deleted.
- **Not stored:** passwords, codes, keys and tokens, the text of signatures, rules and replies, or who read which mail. A new password only shows as “New password issued”.

### What does not appear { #missing }

- **Refused changes.**
- **What people change for themselves,** such as their own password or deleted items.
- **Exception:** while a second step is [required](company-second-step.md#zweite-stufe-pflicht), adding one and new app passwords for mail programs do appear.
- **Changes outside Kontext,** in Stalwart's own interface or by an identity provider over SCIM.

??? note "Entries marked “Only partly done”"

    A later step failed after the first had taken effect. After such an offboarding the person is locked out, but the mailbox may not have been handed over yet. After a new SCIM token the old one probably still works.

### How long it is kept { #retention }

One year at first. Under the list you can choose 3 months to 10 years and then “Save”. Changing the retention is an entry too.

!!! warning "Old entries are deleted"

    Kontext deletes older entries by itself, right away when you save a shorter time (it asks first). There is no “forever”, because entries name people.

Nobody can change or delete a single entry, not even an admin. Whoever runs the server can reach the database, so the log is no proof against them. The log starts with the update that brought it; earlier changes are not in it.
