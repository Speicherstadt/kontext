---
title: "Company signature, legal footer, app name and logo"
description: >-
  One signature for everyone, the legal footer under every mail, out-of-office templates,
  the app's name and icon and your logo in mails from the server.
---

# Texts and logo { #firmenweite-texte }

Set once what everyone in the company uses.

Jump to: [Signature](#company-signature) · [Legal footer](#legal-footer) · [Out-of-office templates](#templates) · [App name and icon](#app-name) · [Logo](#firmenlogo)

## Company signature

For everyone at once, with `[Name]` and `[E-Mail]` per sender and `[Telefon]`, `[Mobil]`, `[Position]`, `[Abteilung]`.

!!! warning "Applying replaces signatures"

    “Save and apply to everyone” puts the default into every sender address. A signature somebody wrote themselves is kept under “More signatures” in their settings.

1. Open *Administration → Company signature* and write the text.
2. Check the preview, which fills the fields with sample details.
3. Choose “Save and apply to everyone”. “Save” alone does not change employees' signatures yet.

- **Phone and position:** each person enters those four once under *Settings → Profile* (“Details for the signature”). Their signature is updated right away.
- **Missing value:** the line is left out, so nobody has “Mobil:” without a number.
- **Logo and HTML:** they work as in [your own signature](mail-signatures.md), and the fields work in the HTML too.
- **Several templates** with “Another template”, each with a name. You choose the default for new mails and for replies and forwards. Save each one, then choose “Apply to everyone”.
- **If applying fails** for somebody, for example because the mailbox is full, their signature stays as it was, and a message says for how many people.

![Details for the signature in the profile: position, department, phone, mobile](screenshots/signature-details.png)

## Legal footer { #legal-footer }

What has to be under every business mail: company with legal form, registered office, register court and commercial register number, managing directors, VAT ID (§ 35a GmbHG, § 37a HGB).

!!! warning "Other mail programs do not add it"

    Whoever sends with another mail program over IMAP and SMTP (for example on the phone) does not get it: Kontext cannot add anything there.

1. Open *Administration → Legal footer*.
2. Enter plain text. Line breaks are kept.
3. Choose “Save”.

Kontext then adds it when sending under every mail of all employees, also from shared mailboxes, encrypted and signed. Unlike the signature, nobody can leave it out or change it. If empty (as at first), nothing is added.

## Out-of-office templates { #templates }

A few texts with a title (“Urlaub” (holiday), “Krank” (sick)) that each person can pick for their out-of-office reply, and the company admin under “Set out of office”. At first there are none.

1. Open *Administration → Out-of-office templates* and choose “Add template”.
2. Enter title and text.
3. Choose “Save”.

Kontext fills in `{Name}`, `{Bis}` and `{Vertretung}`. A line whose value is missing (no end date, no deputy) is left out.

## App name and icon { #app-name }

If you use several Kontext servers on one device, for example one per company, give each its own name and icon color. Then the installed apps, browser tabs, sign-in pages and notifications can be told apart; on a computer, the icon is also at the top of the bar on the left.

1. Open *Administration → App name and icon*.
2. Enter a name, up to 40 characters. On a phone there is room for about 12 below the icon, so put what tells them apart first.
3. Pick the color of the icon and choose “Save”.

- **Visible to everyone:** the sign-in page shows name and icon, so anyone who opens the address sees them.
- **New installations** have them at once, open browser tabs after a reload.
- **Apps already installed** change only once you agree. In Chrome on a computer, open the app's three-dot menu and choose “Review app update”. On Android, Chrome asks by itself after a while, at most once a day. Other browsers may ask in their own way. On iPhone and iPad, delete the app and [add it again](app.md#als-app-installieren).

Without company admin, or as a default for a new server, set them [on the server](installation-modules.md#app-name).

## Company logo { #firmenlogo }

Only with Stalwart Enterprise; with Community the entry is missing. It is under *Administration → Company logo*.

Stalwart sends some mails itself: the **reminder by mail** for an event, and mails about invitations when someone invites from the phone or a calendar program (CalDAV) or replies in the calendar. There the company logo appears instead of Stalwart's.

- **File:** PNG, JPEG, WebP or SVG up to 256 KB.
- **All mail programs** show PNG; Stalwart turns SVG and WebP into PNG for the mails.
- **The mails themselves** follow Stalwart's built-in templates ([how it works](architecture-company-texts.md#firmenlogo)).
