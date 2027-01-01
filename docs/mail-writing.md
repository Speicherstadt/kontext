---
title: "Write an email: sender, formatting, images"
description: >-
  Write and reply in Kontext: choose the sender address, write as info@, format text, add tables
  and images, and keep drafts safe.
---

# Write a mail

Write new mails and replies with formatted text, attachments and recipient suggestions from the company
and your contacts. Next: [send it](mail-sending.md).

Jump to: [Choose the sender](#sender) · [Write as info@](#as-shared) · [Images](#images) · [Drafts](#drafts)

## The usual way { #steps }

1. Choose “New mail”, or “Reply to …” below a mail.
2. Check the sender under “From”.
3. Fill in recipients, subject and text, and attach files.
4. Press “Send” on the far right of the bar.

A reply comes with the quote, and each sender address has its own [signature](mail-signatures.md).

## Choose the sender { #sender }

Under “From”, your own address is on top. Below are the account's other addresses, marked “Alias”, or
“Group” for shared mailboxes like info@. Addresses at Gmail, GMX & co. are listed under “Other mailboxes”.

With only one address, it is shown without a selection.

### Write as info@ from your own mailbox { #as-shared }

Choose the address of a shared mailbox under “From”, and you write as in that mailbox
([how it works](architecture-mailboxes.md#als-postfach-senden)).

- **Visible to colleagues:** the draft lies in the shared drafts, the sent mail in its Sent folder.
- **Changing later:** a saved draft moves along, and “Undo” then opens the mail in the shared mailbox.
- **Sender name** is “Jonas Weber (Weber Haustechnik)”; the selection says so in advance (“appears as …”).
- **Read-only share:** the mail stays in your own account.

Where sent mails are kept is set per mailbox by the company ([Keep sent mails](company-mailboxes.md#sent)):

| Setting | What happens |
| --- | --- |
| In the shared mailbox and with the sender | a read copy goes into your own Sent folder, also when writing in the shared mailbox |
| Only with the sender | a mail from your own mailbox uses your own drafts and Sent, without the mailbox in the sender name |

With the first setting, “Undo” and “Unsend” take the copy out again.

## The bar below the mail { #bar }

| Where | Buttons |
| --- | --- |
| Left | discard, attach, “Send confidentially”, sign, “More actions” (the three dots) |
| Right | “Save as draft”, then “Send” with “Schedule send” |

- **Under “More actions”:** read receipt, delivery receipt and “Remind me if there's no reply”. The dots are marked when one is on.
- **“Save as draft”** is missing while “Send confidentially” is on.
- **While sending,** the whole bar is locked; if sending fails, it is back at once.

### On the phone { #phone }

While you type, the text is right above the keyboard. Scroll up in the mail to get back to the addresses and the subject.
The formatting bar and the attached files stay; swipe the bar sideways for more.

On the phone and in a narrow window the bar only shows send, schedule send, attach and discard. Send
confidentially, sign and “Save as draft” are under “More actions” too.

The formatting bar is a single row there; swipe it sideways for the rest. “Reply to” appears after a tap on “Cc / Bcc”.

If “Send confidentially” is on but does not work, the reason is shown below the bar.

## Format the text { #format }

The right of the bar offers font size (Small, Normal, Large, Huge), text color, background color and **tables**.
In a table's menu you add or delete rows and columns and switch the header row.

- **Outlook, Gmail and Apple Mail** show it as written.
- **Signatures** have the same bar.
- **Indent and outdent:** in a list the item moves a level; other paragraphs move in steps.

![New mail with a table, blue text and the “Background color” menu](screenshots/compose-formatting.png)

### Paste plain text { #paste }

Text from an AI assistant or a text editor keeps its structure:

- A blank line starts a new paragraph, a single line break stays one.
- Lines starting with `-`, `*`, `•` or `1.` become a list, nested by indentation up to 32 levels.
- Markdown headings, `**bold**` and `[links](https://…)` are read too.
- Lines between ```` ``` ```` stay as they are.

A single line goes into the sentence unchanged. Text copied with its formatting, from a web page or mail, keeps it.

## Insert images { #images }

Use “Insert picture” in the bar, paste from the clipboard (such as a screenshot) or drag into the text. Photos (JPEG), PNG, GIF and WebP work.

- **Size:** drag a corner to make it larger or smaller; the aspect ratio stays.
- **Inline:** Outlook, Gmail and Apple Mail show it in the text, not as an attachment; a draft keeps its images.
- **Other files,** including SVG, go along as attachments.
- **Quoted or forwarded** images stay in the text and go out again as inline images; a forward takes attachments along too.
- **Internet images** only stay in the quote if they were loaded in the mail.

![New mail with a photo in the text, selected with the corners for dragging](screenshots/compose-image.png)

## “Reply to” { #reply-to }

Next to “Cc / Bcc”, “Reply to” shows another address field with the same suggestions. Replies then go there
instead of to the sender, for example a mail from Jonas that the office should answer from info@.

- **All kinds of sending:** also encrypted or signed, and it is kept in the draft.
- **Default:** set it per sender under *Settings → Signature* (“Reply to”, several addresses separated by commas).
- **The default fills** every new mail, reply and forward from that address, also from within the shared mailbox.
- **Changing the sender** gives that sender's default, unless you changed the field yourself.

Kontext also answers a mail with “Reply to” to that address, not to the sender. For an outside address you get
a [warning when reading](mail-security.md#reply-button).

![New mail to Petra Keller with “Reply to” info@weber-haustechnik.test](screenshots/reply-to.png)

??? note "Encrypted or signed mails"

    The “Reply to” field is on the outside of such a mail and in its protected headers.

## Drafts and discarding { #drafts }

!!! warning "Send confidentially keeps no draft"

    Leaving such a mail asks first. Signing out does not ask.

- **Discard** deletes the mail and its draft; it asks first if you wrote something or opened a draft.
- **Opening** a draft on the phone or a tablet shows it from the top without the keyboard; tap the text to go on writing.
- **Leaving** another way, for example for the calendar, saves the draft first; if that fails, the mail stays open and says why.
- **Signing out** saves it too, but goes ahead if that fails. A server that does not answer holds you up ten seconds at most.
- **Only opened** mails, such as an empty reply, leave no draft. Something another app shared does.

## Spell check { #spelling }

The spell checker of your browser or operating system checks text and subject, in the language of the interface
(*Settings → Language*). Misspelled words are underlined, with suggestions on right-click. There is no grammar check.
