---
title: "Read mail: conversations, attachments, printing"
description: >-
  Read conversations, preview and download attachments, save a mail as a file, print it and use
  keyboard shortcuts like in Gmail.
---

# Read mail

Open a mail in the list to read it. Below: what you can do with it, how conversations look and how to
handle attachments.

Jump to: [Buttons above a mail](#actions) · [Attachments](#anhange-drucken-tastatur) · [Print](#print) · [Keyboard](#keyboard)

## Buttons above a mail { #actions }

These actions are on almost every mail:

| Action | Key |
| --- | --- |
| Archive | `e` |
| Delete | `#` |
| Mark as spam (in Spam: “Not spam”) | `!` |
| Snooze | `w` |
| Flag | `s` |
| Assign (only in shared mailboxes) | |

Everything else is under “More actions” (the three dots): reply, reply all, forward, print, save as .eml,
mark as unread (`U`), move, category, task (`t`), discuss (`b`) and rule.

- **Names or icons:** in a wide reading pane each action shows its name; on the phone or in a narrow pane, only its icon.
- **“Reply” in the bar:** with [“Single email”](app.md#darstellung) it is also on the right, unless the pane is very narrow.
- **Close:** on the PC the ✕ at the far right or `Esc` (while a [link's target](mail-security.md#links) shows, the first `Esc` only hides that); on the phone the arrow on the left.

## Conversations { #conversations }

Every mail of a conversation is a card, the newest on top, quotes collapsed.

- **Open cards:** the newest mail, the one chosen in the list and the unread ones.
- **Older mails** already read are a line with sender, date and preview that opens on a click.
- **Read:** opening a conversation marks the mails on its open cards read.
- **Newest mails:** from two mails on, “Last received” and “Last sent” mark the newest in each direction.
- **Older answers** say so: “In reply to an earlier email: Jonas Weber, Fri 04/12”.
- **While you scroll,** the subject and who takes part stay at the top; on the phone they scroll away.

### Answering from a conversation { #answer-card }

- **Newest mail:** “Reply to …”, “Reply all” and “Forward” sit right below its card.
- **On the phone** “Reply to …” sits at the bottom of the screen.
- **Keys:** `r`, `a` and `f` answer or forward the newest mail.
- **Each card** has its own Reply, Reply all, Forward, the … menu and Collapse; answering leaves your list choice unchanged.
- **On a phone card,** Reply all, Forward and Collapse are in the menu.

The order of the cards and “Single email” are set per device under [Appearance](app.md#darstellung).
If you want, the list also [groups mails into conversations](app.md#darstellung) like Gmail.

## Pictures and company logos { #pictures }

Every row of the list has a sender picture, like in Gmail: the photo of the colleague or contact,
otherwise the initials. In “Sent” it is the first recipient.

- **Verified senders only:** a sender that the [check](mail-security.md#forged) does not verify gets no photo.
- **Source:** photos only come from your own contacts and profiles.
- **Company logo:** without a photo, mail from a company you know shows its logo as a square; people are round.
- **Switched on by the company:** “Sender logos” in the [company administration](company-email-security.md#logos).

??? note "When does a company logo show?"

    - You know a company when its domain belongs to a contact in a shared address book, or is a partner or trusted domain.
    - Shared address books are those of a shared mailbox or a colleague, or your own that you share.
    - The sender must be verified. There is no logo next to “Lookalike domain” or “Name mismatch”.
    - There is none for mail providers such as Gmail or GMX.
    - The opened mail also drops it when the reply address is suspicious, which the list does not know.
    - The logo is the icon of the company's website. Some websites have none that Kontext can read; then the initials stay.
    - The server fetches it on its own schedule, never because you open a mail, so the company does not learn when you read what
      ([how it works](architecture-contacts.md#logos)).

## Wide screens { #wide }

- **Next to the mail** you see who is writing, with company, upcoming events, recent mails and “Call”.
- **Width of the list:** drag the line between list and mail; a double-click brings back the default.
- **With the keyboard,** Tab to the line and use ← and →. The width is kept per device.

## Attachments { #anhange-drucken-tastatur }

- **Preview:** photos and the first PDF page show a preview; a click opens them large.
- **Download all:** with several attachments, the button below them saves them as one ZIP file `<Betreff>.zip`, also on the phone.
- **Same names** get “ (2)”. The ZIP works up to 4 GB, far more than a mail can carry.
- **Documents:** you can also [save attachments to Documents](documents.md).
- **Warnings:** a red line marks [risky attachments](mail-security.md#risky-attachments).

### winmail.dat { #winmail }

Older Outlook versions pack their attachments into a file “winmail.dat”. Kontext unpacks it in the
browser and shows the files as normal attachments, with preview, download and “Save to Documents”.

- **Embedded Outlook items** stay out.
- **It stays packed** if Kontext cannot read it, the mailbox is read-only, or all winmail.dat of the mail hold more than 200 files.

![A mail with winmail.dat: below it Lieferschein-48211.pdf with preview and a text file](screenshots/winmail.png)

## Save a mail as a file { #save }

**Save as .eml** under “More actions” downloads the whole mail as `<Betreff>.eml`, just as it arrived,
with all headers and attachments. Use it for filing or for the tax advisor.
Thunderbird, Outlook and Apple Mail open it.

In Chrome and Edge on Windows and macOS (also as the installed app), you can drag a mail from the list
onto the desktop or into a folder. It lands there as `<Betreff>.eml`, one mail at a time.

On Linux, in Firefox and Safari, from search results or from a folder you may only read, use
“Save as .eml” instead.

## Print { #print }

Print prints only the mail, cleanly on A4, also with Ctrl+P. Images from the internet are included if
they are loaded in the mail.

## Keyboard { #keyboard }

The keyboard shortcuts work like in Gmail. Press `?` to see them all.
