---
title: "Send later, undo send and read receipts"
description: >-
  Undo a sent mail, schedule it for later, get reminded when nobody replies, request receipts and
  forward mails as attachments.
---

# Send a mail

Press “Send” on the far right of the bar. For a few seconds you can still take it back, unless “Undo send” is off, or the mail goes through Gmail, GMX & co. or as a [confidential link or several encrypted mails](encryption-send.md#several).

You can also let the server send a mail later, but not through Gmail, GMX & co.

Jump to: [Undo send](#undo-send) · [Send later](#schedule) · [No reply?](#reminder) · [Receipts](#receipts)

## Questions before sending { #checks }

| Kontext asks | When | Your choice |
| --- | --- | --- |
| “Forgot the attachment?” | text or subject mentions one, but nothing is attached | “Attach file” or “Send without” |
| “Send without a subject?” or without text | subject or text is empty | “Cancel” takes you to the empty field |
| “Send to external recipients?” | recipients outside the company | “Go back” or “Send anyway” |

### Forgotten attachment { #attachment }

Words such as “Anhang”, “anbei”, “angehängt”, “beigefügt” or “attached” count. Only your own text and
subject count, not the quote, forwarded mail, signature or a subject taken over (“AW: …”).

![“Forgot the attachment?” prompt when sending a mail with “anbei” (enclosed) but no attachment](screenshots/forgotten-attachment.png)

### Empty subject or text { #empty }

The question also comes with Ctrl+Enter and “Schedule send”. Signature and quote do not count as text.
With an attachment, an inserted image or when forwarding, no text is needed.

You can switch it off under *Settings → Appearance*, per device.

## Recipients outside the company { #external }

The [company administration](company-email-security.md#external) can turn on the “External” hint. Internal are the
company's own domains and registered partner domains, each with their subdomains.

- **Reading:** outside mails carry a globe in the list and the “External” label.
- **The hint** “From outside the company” shows when you hover over either, or tap the label; screen readers read it too.
- **Writing:** an outside recipient is tinted and carries the globe (“Outside the company”) in To, Cc, Bcc and Reply to.
- **Suggestions** carry it too, so a wrong pick shows before sending. Appointment attendees get the same.
- **Sending:** Kontext asks once, after “Forgot the attachment?” if that comes first.
- **Invitations:** new attendees from outside raise the same question.

![New mail to Anna Weber and Petra Keller, Petra’s chip with the globe; among the suggestions for “Ma” Max Becker without and two external contacts with the globe](screenshots/external-recipients.png)

![“Send to external recipients?” prompt before a reply to Petra Keller, her chip marked with the globe, the globe also at mails from outside in the list](screenshots/external-hint.png)

## Undo send and send later { #undo-send }

- **Undo send** holds a mail for 5 to 30 seconds, or not at all (“Off”), set under [Appearance](app.md#darstellung).

### Schedule send { #schedule }

Choose “Schedule send”, for example “tomorrow 8 am”. The server sends it, even if your computer is off
([how it works](architecture-mail-send.md#geplant)).

- **Until then** it waits in the **Scheduled** folder with its time; afterwards it is in Sent.
- **“Unsend”** opens it as a draft again.
- **Deleting it** there stops the sending, and “Undo” then leaves it as a draft.
- **On its way** it can no longer be deleted there.
- **Not possible** through Gmail, GMX & co., with a [confidential link or as several encrypted
  mails](encryption-send.md#several): Kontext says so and sends nothing.
- **Not offered** for scheduled mails: archive, move, snooze and spam.

## Remind me if nobody replies { #reminder }

In “New mail”, choose “Remind me if there's no reply” under “More actions”. Pick today, tomorrow, Monday, in a week or a set time.

- **No answer by then:** the sent mail returns to the top of the inbox, unread, with a notification. It stays in Sent too.
- **An answer** in the same conversation cancels it; an out-of-office reply does not.
- **Not for** mails sent through Gmail, GMX & co., nor with a shared mailbox's address through your own account: that answer arrives in the shared mailbox.

[How reminders work](architecture-mail-followup.md#erinnern-ohne-antwort)

## Receipts { #receipts }

Request them under “More actions” in “New mail”.

### Read receipt { #read-receipt }

You answer a requested one with one click, never automatically. The sent mail shows “Read by …”, even if the
recipient's program titles the receipt differently or only refers to the mail in the report.

Kontext files receipts quietly, as read, into the **Archive**. That only happens for receipts that really belong to your
sent mails with a request; everything else stays in the inbox.

### Delivery receipt { #delivery-receipt }

It is the proof that the recipient's mail server accepted the mail, or why not. It says nothing about reading
and depends on their server, not the person.

- **Sent mail** shows “Delivered to … · time”, “Not delivered” or “Delayed”.
- **Report** (DSN, RFC 3461) lies in the inbox: for whom, whether, when and the server's reason for an error.
- **Encrypted and signed mails** go out without this request.

![A delivery report: delivered to Petra Keller, not to p.keller, with the server's reason](screenshots/dsn.png)

What Stalwart does and does not do here is described under [Architecture → Delivery receipt](architecture-mail-followup.md#zustellbestatigung).

## Forward as attachment { #forward-attachment }

Choose it under “More actions” of a mail, or for several selected mails in the bar above the list.

- **Unchanged:** the original goes along whole as `<Betreff>.eml` (`message/rfc822`) with all headers and attachments.
- **Useful** for the tax advisor or IT who check the headers.
- **Several mails** go as several files into one new mail.
- **Encrypted mails** go on encrypted; only someone with the key can read them.

![“Forward as attachment”: new mail with “Fwd: Angebot Wartungsvertrag 2027” and the file “Angebot Wartungsvertrag 2027.eml”](screenshots/forward-eml.png)

## Mandatory company information { #legal }

If the company administration has entered it ([Company admin](company-texts.md#legal-footer)), it appears in gray below your text.
You see it but cannot edit it.

- **Added when sending,** at the very bottom, also below the quote, in the HTML and text part.
- **Drafts** never contain it, so it does not appear twice after opening a draft or after “Undo”.

![New mail, below it in gray the company's mandatory information](screenshots/legal-footer.png)

## Encryption and documents { #more }

- **Send confidentially, PGP and S/MIME:** see [Encryption](encryption.md).
- **Attach from Documents,** and save attachments there: see [Documents](documents.md).
