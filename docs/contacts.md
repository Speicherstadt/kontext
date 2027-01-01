---
title: "Shared contacts with mails and appointments"
description: >-
  See each customer with recent mails and events, import contacts from Excel or vCard, merge
  duplicates, use groups and share address books.
---

# Contacts { #kontakt-ansehen }

A contact shows everything about a customer in one place.

Jump to: [Create](#create) · [Import](#import) · [Merge duplicates](#merge) · [Several at once](#several)

## The customer at a glance { #glance }

- **Latest mails** with them, also from info@.
- **Next events.**
- **Open tasks** linked to them or to a mail with them, from any mailbox; right-click for the [task's menu](tasks.md#rechtsklick-auf-eine-aufgabe).
- **Linked documents,** recent calls and “Call” through [telephony](telephony.md#was-man-damit-tut).

![Contact Markus Hoffmann with upcoming events and recent mails](screenshots/contacts.png)

## Create and edit { #create }

“Save as contact” right next to a mail also creates one. A contact holds:

- several numbers with type (Mobile, Work, Home, Fax) and several mail addresses (“+ Number”, “+ Email”)
- position and department
- website, checked [as in a mail](mail-security.md#links)
- birthday, shown in the calendar under “Birthdays”
- postal code and country as separate fields

Whatever else a contact from the phone or a vCard has is kept when you edit ([details](architecture-contacts.md#kontaktformular)).

## Photos, groups and others { #more }

- **Photos** show in the list, next to their mails and when they call, and through CardDAV on the phone.
- **Your own photo** for chat, calls and tasks is set under *Settings → Profile* ([details](architecture-contacts.md#fotos)).
- **Groups** like “Lieferanten” (suppliers) can receive a mail.

### “Other contacts” { #other }

As in Google: anyone who wrote to you or whom you wrote to, but who is in no address book, appears here, with
“Add to contacts” and “Write mail”.

- **Source:** the last 500 mails of each mailbox, without spam and trash.
- **Left out:** newsletters (`List-Id`, `List-Unsubscribe`), senders like `noreply@`, colleagues and your own addresses.
- **Nothing is stored:** whoever becomes a contact disappears from the list.

## Import and export { #import }

vCard import and export work. A CSV import takes a customer list from Excel or an export from Outlook or Google,
under *Address books*.

1. Choose the file: UTF-8, UTF-16 or Windows-1252, separated by “;” or “,”.
2. Kontext maps columns by heading (first name, company, email, mobile, postal code …) and shows the first rows.
3. Change any mapping or set it to “don't import”.
4. Choose “Import”, shown with the number of new contacts.

- **Google export:** the type of a number (Mobile, Fax …) comes from its label.
- **Duplicates** are detected during import.

## Merge and correct { #merge }

Kontext suggests merging contacts with the same mail address, phone number or name; the count is next to the entry.
`07223 4711` and `+49 7223 4711` count as the same number.

!!! warning "Merging leaves one contact"

    The most complete contact remains. It gets all addresses, numbers, notes, links and address books of the others, and groups point to it.

- **Limits:** only within one account and only where you may write.
- **Spelling:** for names in all caps or all lowercase (“MAX MUSTERMANN”) Kontext offers the usual spelling.
- **“Ignore”** is remembered by the browser until you sign out.

## Share and move { #share }

- **Share address books** with colleagues, read or edit, or everything at once with the [deputy](mail-rules.md#deputy).
- **Rename** your own address books under *Address books* with the pencil.
- **“Move to …”** puts a contact, or several selected ones, into another address book of the same account, for example “My contacts” to “Lieferanten”.
- **Offered** only are books you may write to, and only if you may take the contact out of its current one.

[How sharing works](architecture-calendar-sharing.md#adressbucher-und-kalender-teilen)

## Several contacts at once { #several }

1. Tick the checkbox in front of a contact, or on phone and tablet choose “Select” or long-press.
2. Tap or tick more. Shift selects all from the last one opened or selected, Ctrl/⌘ adds single ones.
3. Choose “Add to group”, “Move to …”, “Export as vCard” or “Delete” above the list.

- **Clear:** `Esc`.
- **While a contact or group is being edited,** nothing can be selected.
- **Export:** one file `Kontakte.vcf`; a single contact gets its own name.
- **Delete** asks first, with the count. It is greyed out if a contact is from a read-only shared address book.
- **Groups** are offered only if all selected contacts are in the group's account and you may change it.

??? note "Why groups stay within one account"

    A group names its members by the `uid` of the card, which only applies within one account (RFC 9553).

![Three contacts selected, above them group, vCard and delete](screenshots/contacts-bulk.png)

## Right-click a contact { #menu }

Right-click a contact in the list, or use the context-menu key or Shift+F10. Shift+right-click shows the [browser's own menu](app.md#rechtsklick).

- **From the contact's pane:** write a mail, call and edit.
- **From the bar:** add to group, move, export as vCard and delete.
- **On a selected contact** it acts on the whole selection; with several, only the bar's actions.
- **No menu** for groups, or for lines while a contact or group is being edited.
- **On the phone** a long press selects instead.
