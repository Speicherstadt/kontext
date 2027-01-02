# Mail: interface details

For developers. This file is read here in the repository; it is not part of the website. It keeps the pixel and
implementation details that the [Mail pages](https://kontext.email/mail.html) leave out, in their former wording.
How the features are built is described under [Reading mail](https://kontext.email/architecture-mail.html),
[Sending mail](https://kontext.email/architecture-mail-send.html) and
[Shared mailboxes](https://kontext.email/architecture-mailboxes.html) and their neighbouring pages.

## Badges in the list

- In a full row the badge keeps the name up to the @ (“info@…”); its tooltip and a screen reader give the whole address. Categories after it shorten to “● Wa…” instead; only in the narrowest list, next to a task or “First contact”, is even that cut off. [More](../architecture-other-mailboxes.md#alle-posteingange)
- In a full row the badge shortens, the part before the @ first, so that a few letters of the preview stay; in the narrowest list, next to “First contact”, the preview still gives way.
- Only the first of a sender's labels keeps its text in the list (“Lookalike domain” or “Name mismatch”, then “Earlier mail in Spam”, then “First contact”); the others show their icon, so that none is cut off.

## Line colors

- marks a mail with a flag and tints its whole line light orange, in a stronger tone while it is open, picked or under the mouse
- Selected mails are tinted blue, the open one more strongly; flagged ones stay orange.

## Dragging folders

- On the desktop you can also drag it: onto the edge of another folder to put it before or after that one (a blue line shows where, indented to the level), onto its middle to put it inside (the folder gets a blue frame).

## Flag

- The flag is the standard IMAP/JMAP one (`$flagged`), so other mail programs such as Thunderbird show it too

## The bar below a new mail

- **Left:** discard, attach, “Send confidentially”, sign and “More actions” (the three dots) with read receipt, delivery receipt and “Remind me if there’s no reply”; the dots are colored and marked as soon as one of them is on. Attach and “Send confidentially” show their short names where there is room.
- **Right:** “Save as draft” (not while “Send confidentially” is on) and on the far right “Send” with “Schedule send”, where your eye lands after writing.
- **On the phone, and in a narrow window**, “New mail” only shows send, schedule send, attach and discard in the bar; send confidentially, sign and “Save as draft” (not while “Send confidentially” is on) are under “More actions”, too. The three dots take the warning color if “Send confidentially” is on but does not work – the reason is then shown below the bar. In between, “Save as draft” shows only its icon. The time of a reminder and how long a confidential link stays are above the bar where they do not fit into it.

## Formatting

- Everything goes out as inline styles, so Outlook, Gmail and Apple Mail show it as written; in the text part there is one line per table row, the cells separated by tabs.
- any other paragraph moves in or out in steps of 40 px, sent as an inline margin as Gmail and Outlook do.

## Attachments

- Kontext packs them in the browser without compressing (PDFs, photos and Office files already are); identical names get “ (2)”. Without ZIP64 this works up to 4 GB, far more than a mail can carry.
- For that Kontext uploads them as blobs to the mailbox (Stalwart clears unused ones away after a while).
