---
title: "Spot phishing and forged senders in your mail"
description: >-
  Kontext warns about forged senders, lookalike domains, risky links and attachments, and helps you
  report or block them. What each warning means.
---

# Security { #sicherheit }

Kontext warns you before you fall for a forged mail. This page says what each warning means and what you can do.

Jump to: [Forged senders](#forged) · [Lookalike domains](#lookalike) · [Links](#links) · [Attachments](#risky-attachments) · [Spam and phishing](#spam)

## Forged senders { #forged }

A warning shows if the sender is not verified, someone outside pretends to be your company, or replies go to another
domain than the sender's, a pattern in invoice fraud.

“Show details” shows SPF, DKIM, DMARC and the spam score ([how the check works](architecture-mail-checks.md#prufung-des-absenders)).

## Lookalike domains { #lookalike }

A domain may only look like your own or a partner's: `weber-haustechnlk.de`, `weberhaustechnik.de`,
`weber-haustechnik-de.com`, or with a Cyrillic “е”. The mail then warns above the text.

For the sender, list and mail also show “Lookalike domain” in red instead of “External”. There is nothing to switch on.
Partner domains from the [company administration](company-email-security.md#external) count even while the “External” hint is off.

![Warning above a mail from weber-haustechnlk.test, “Lookalike domain” in red in the list](screenshots/lookalike-domain.png)

### A false alarm { #false-alarm }

Say a real customer is at `schmitt.de` beside your `schmidt.de`.

The buttons under the warning only appear if it is about the sender's domain and the sender is verified:

- **Company admins** choose **Mark as trusted**. It enters exactly the sender's domain: for a sender at `mail.schmitt.de` that subdomain, not `schmitt.de`.
- **Everyone else** chooses **Report false alarm**, which sends the mail to the [phishing report](#report) address. Without that address the button is missing.

Nobody can hide the warning just for themselves. Another subdomain of a trusted domain is entered separately.

What a trusted domain changes:

- **No red mark,** only “External” while that hint is on, and only while the sender is verified.
- **“Show details”** says that it is marked as trusted.

## A colleague's name, another address { #colleague }

The mail warns and shows “Name mismatch” in red instead of “External” when both are true:

1. The sender's name or address is that of a colleague.
2. The mail comes from outside the company's domains, such as `jw.chef@freemail.example`.

- **Why:** when reading, hover or tap the red label.
- **Name variants count:** “Weber, Jonas”, “Dr. Jonas Weber”, “Jonas Weber (CEO)”, “Jurgen Muller” for “Jürgen Müller”, also other accents or lookalike characters.
- **One-word names** (“Max”) don't count.
- **Notification services** such as `notifications@github.com` with a colleague's name are warned too; there is no exemption.

![Warning above a mail from “Jonas Weber” at a private address, “Name mismatch” in red in the list](screenshots/colleague-name.png)

## Who gets your reply { #reply-button }

Under any of these warnings, the “Reply to …” button names the address the reply really goes to, in red.

- **Which address:** the reply address, if there is one.
- **The button itself** stays neutral, since replying is allowed.
- **“Reply all”** goes there too, with a red warning sign; screen readers hear “Also goes to …”.
- **Without a warning** “Reply to …” names the person by first name.

### Which addresses count as yours { #own-addresses }

| Mailbox | Addresses that are yours |
| --- | --- |
| a shared one, such as info@ | the mailbox's own; “Reply all” keeps your personal address there |
| your own | also those of your [other mailboxes](mail-addresses.md#weitere-postfacher-gmail-gmx-webde-co) |
| shared with you only for reading | none are known |

- **In your own mailbox** info@ is not one of your addresses: a mail from info@ is answered to info@, and “Reply all” keeps info@.
- **Own “Sent”:** you wrote every mail there, also as info@, so the reply goes to the recipients.
- **Read-only share:** “Reply all” keeps your own address, and a reply to a mail you wrote goes to you.

## “First contact” { #first-contact }

The first mail from an address the mailbox never exchanged mail with gets this neutral label beside the sender.
Hovering or, when reading, tapping it says “No mails with this address so far”.

- **Useful:** new customers stand out, and so do fraudsters writing from a new address.
- **Only outside mail** gets it, never colleagues, your own addresses or anyone in an address book.
- **Later mails** from the same address don't get it. Mail in Spam does not count as contact.

[How the check works](architecture-mail-checks.md#erster-kontakt)

## “Earlier mail in Spam” { #earlier-spam }

This neutral label beside a sender says that an older mail from the same address already lies in Spam.

- **No verdict:** the new mail stays where it is. A customer's first inquiry may have landed in Spam by mistake.
- **When reading,** click or tap the label: “Show in Spam” lists the mails from that address there.
- **Only outside mail** gets it, as with “First contact”, and never a mail that lies in Spam itself. If all earlier mail
  is in Spam, both labels appear.

[How the check works](architecture-mail-checks.md#erster-kontakt)

## Spam and phishing { #spam }

- **Mark as spam** (`!`) or “Not spam”: the filter learns from both.
- **Block sender** under “More actions”: only this address, or everyone from its domain including `news.…`, but not `….net`.
- **Blocked mail,** present and future, lands in spam; nothing is deleted.
- **Unblock:** delete the rule “Blocked: …” at the top of the [rules](mail-rules.md#rules).
- **Not offered** for colleagues and your own domains.

### Report as phishing { #report }

“Report as phishing” under “More actions” appears once the company has entered an address
([Company](company-email-security.md#phishing)). The mail goes as an attachment (.eml) to IT and lands in spam.

### AI spam filter verdict { #ai }

This needs **Stalwart Enterprise**, turned on by the company administration.

| Shown after the sender | When |
| --- | --- |
| “AI: Phishing” or “AI: Malware” (red) | the model considers it phishing or malware |
| “AI: Spam” or “AI: Unsolicited sales” (yellow) | spam or unwanted advertising |
| “AI: unsure” | the model was not sure |

Hover for the reasoning. Ordinary mail, confirmations and newsletters get no hint. “Show details” always names the verdict with probability and reasoning.

??? note "Where the verdict comes from"

    Kontext reads the verdict Stalwart writes into the mail, never one sent along by the sender
    ([more](architecture-mail-checks.md#prufung-des-absenders)). In “Only observe” mode it only appears in the details
    ([Installation → AI spam filter](installation-enterprise.md#ki-spamfilter)).

## Links { #links }

Pointing at a web link, or reaching it with the keyboard, shows its target at the bottom with the domain highlighted.
`Esc` hides it, for example when it covers text; after that `Esc` works as usual. It comes back when you point at or tab to the link again, or to another one.

A suspicious link is underlined red and dashed and asks “Open link?” with the reason and real domain. “Cancel” is
preselected. Other links open at once ([how the check works](architecture-mail-checks.md#linkpruefung)).

![“Open link?” over a mail whose link text shows https://www.rheinbank.example, with the reason and the real domain konto-pruefung.example](screenshots/link-warning.png)

!!! warning "The browser menu does not ask"

    Shift+right-click still shows the browser's own menu, and there “Open link in new tab” opens **without asking**.

A link is **suspicious** if it:

- shows a web address on another domain than it leads to,
- leads to an IP address,
- carries a name before the address (`https://bank.de@example.net`),
- uses a domain that could pass for another one, or
- shows text that may be in another order than the one checked.

A link Kontext could not check asks too.

Right-click a web link (or context-menu key, Shift+F10) for Kontext's menu: real domain on top, “Open link”
(a suspicious one asks first) and “Copy link”, which copies the real target, not the text.

- **Finger (phone, tablet):** a long press keeps the system's menu on ordinary links and opens none on suspicious ones; a tap asks.

??? note "Where links are checked"

    - Mails, also encrypted ones once opened.
    - Confidential messages, also on the page the recipient opens without signing in.
    - An event's notes and video meeting link, also on the answer page of an invitation.
    - A contact's website, [chat messages](chat.md#kanale-und-nachrichten) and copies of mails there.

## Risky attachments { #risky-attachments }

Risky attachments in mails from outside carry a red line on their card with the reason. Kontext asks before the download,
with “Cancel” preselected. “Download all” asks once for all.

Nothing is blocked: a supplier's installer still arrives. Mails from colleagues get no warning.

!!! warning "Not checked, and no virus scan"

    ZIP files over 25 MB (except in opened encrypted mails) and other archives (`.rar`, `.7z` …) get no warning. Kontext scans for no viruses; that is set up on the mail server.

| Risky | Examples |
| --- | --- |
| Program file, or disguised extension | `.exe`, `.js`, `.lnk`, `rechnung.pdf.exe` |
| Office with macros | `.docm`, `.xlsm`, `.pptm`, also templates, add-ins, slide shows (`.dotm`, `.xlam`, `.ppsm`) |
| HTML file or disk image | `.iso` |
| Misleading file name | characters that turn the text around |
| Wrong content | PDF, text or generic-type document whose content is something else |
| ZIP file | encrypted, unreadable, holds a risky file or archive, names a file two ways |
| [winmail.dat](mail-reading.md#winmail) left packed | holds such a file or archive, is unreadable or has over 200 files |

??? note "Details of the check"

    - Office types beyond what Stalwart flags count too.
    - A PDF or text file counts if its declared type says otherwise.
    - A document sent with a generic type counts if its first bytes show a program, HTML or something other than its extension.
    - A `winmail.dat` inside a ZIP counts as an archive.
    - Several winmail.dat in one mail count together; in an opened encrypted mail each counts by itself.
    - Encrypted and S/MIME-wrapped mails from outside, also those Stalwart [stores encrypted](encryption-mail.md#auf-dem-server-verschlusselt-ablegen), are checked once opened.

[How the check works](architecture-mail-attachments.md#riskante-anhange)

![Red line “Risky: Program with disguised extension” on the card of Rechnung.pdf.exe](screenshots/risky-attachment.png)

![“Download risky attachment?” prompt for the same file, with “Cancel” as the default](screenshots/risky-attachment-ask.png)

## Images, newsletters and scripts { #privacy }

- **Images from the internet** only load on request.
- **Trusted senders** (including all contacts) load them at once, but only if the mail really comes from them.
- **Unsubscribe** from newsletters with one click on the mail. If that takes the sender's web page, the dialog names its domain first, red if suspicious.
- **Isolated:** mails are shown in a frame without scripts.
