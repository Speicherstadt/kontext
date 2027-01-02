---
title: "Mail folders: organise, import and export"
description: >-
  Create, move and reorder folders, fold the sidebar, import .eml and .mbox files from other
  programs and export a folder.
---

# Folders

Your folders live in the sidebar. Here you create and arrange them, and bring mail files in or out.

Jump to: [On the phone](#phone) · [New folder](#new) · [Import mail files](#import-eml) · [Export a folder](#export)

## The sidebar { #sidebar }

Every mailbox is built the same, your own included:

1. **Heading** with its address (yours, with several addresses, with your name), the unread inbox mails and “+” for a new folder.
2. **Standard folders.** After the inbox comes **Flagged**: flagged mails from all folders except Spam and Trash, with their number.
3. **A thin line,** then the mailbox's own folders, the inbox's subfolders first.

- **“+”** appears only where you may create a folder.
- **“…”** to change the order of mailboxes appears once there are two other mailboxes.
- **In other mailboxes** Flagged, Drafts, Snoozed, Spam and Trash only show while they hold mails or are open.
- **[Scheduled](mail-sending.md#schedule)** does so in your own mailbox, too.

### Folders on the phone { #phone }

On the phone the folders are a screen of their own. The button at the top left of the mail list opens it, and the same
button closes it again.

- **Filter folders:** type part of a name to find a folder in any mailbox, folded ones too, along with the folders over all mailboxes (such as “All inboxes”), “Sent confidentially” and the categories of the open mailbox.
- **Mailbox or parent folder:** its name after the folder tells folders with the same name apart, and you can type it too, such as “inbox info”. Folders of your own mailbox show no mailbox.
- **Back to all folders:** the ✕ in the field.

### Fold mailboxes and folders { #fold }

Every mailbox and “Mailboxes” fold at their heading, as in Outlook or Thunderbird. The heading only folds,
it does not open the inbox. A folder with subfolders folds with the arrow in place of its icon.

- **At the start** your mailbox and “Mailboxes” are unfolded, each mailbox in it folded; folders with subfolders are unfolded.
- **Remembered:** your choice is kept on each device until you sign out.
- **Hidden open folder:** its heading or parent folder is marked.
- **Drag a mail** onto a folded heading and hold it half a second to unfold it.

## Create and move folders { #new }

- **Create:** “+” at a mailbox's heading (on the desktop when hovering) creates a folder there.
- **Read-only mailboxes** have no “+”.
- **A mailbox handed over to you** offers only folders that take subfolders, never the top level.
- **Move a mail** by menu or by dragging, also between info@ and your own folders.
- **Another mailbox:** the message at the bottom names it (“Moved to ‘Done’ in info@…”).

## Rename, move or delete a folder { #manage }

Choose “…” next to a folder: on the desktop when hovering, on touch screens always (on the phone in the
folder screen, on a tablet in the sidebar). On the desktop, a right-click (or the context-menu key, Shift+F10) opens the same menu; Shift+right-click shows the [browser's own](app.md#rechtsklick).

!!! warning "Deleting a folder"

    The mails in it go to the trash. Subfolders are deleted too, after a confirmation.

- **Rename,** **Move** under another of your folders or to the top, and **Delete**.
- **No Move** in a mailbox handed over to you or shared with you as a deputy.
- **Mark all as read** works for every folder with unread mails, including the inbox, on all mails, not only loaded ones.
- **Standard folders** (Inbox, Sent, Drafts, Archive, Spam, Trash) cannot be renamed, moved or deleted.
- **Shared mailboxes:** the menu only shows what your permissions allow.

## Change the order { #order }

Use **Move up** and **Move down** in the same menu to move a folder among its neighbours. On the desktop you
can also drag it: onto the edge of a folder to put it before or after, onto its middle to put it inside.

- **Back to the top level:** dragging also does this, except where **Move** is not offered.
- **Standard folders** keep their place, and subfolders of the inbox stay ahead of the others.
- **Shared mailboxes:** the order changes for everyone and needs the permission to rename folders.
- **New folders** go to the end once you have set an order; before that they are sorted by name.
- **Mailboxes** under “Mailboxes” reorder the same way; that order is yours alone and applies on all your devices.

[How folder order works](architecture-mailboxes.md#seitenleiste-und-ordnerreihenfolge)

## Import single mails (.eml) { #import-eml }

This imports mails saved as a file, from Thunderbird, Apple Mail or Kontext's “Forward as attachment”.

1. Open the folder.
2. Use the button to the right of “All / Unread”, several files at once are fine.
3. Or drag the files onto the list or onto a folder in the sidebar.

- **Read:** imported mails count as read.
- **Date:** the date of the mail, otherwise the time of the last receiving server.
- **Result:** Kontext says how many arrived and which files did not, with the reason.
- **Not possible** into Drafts, Flagged, Snoozed and Scheduled; into shared mailboxes only with the permission to add mails.
- **Outlook `.msg`** is not supported: it is a separate binary format that Stalwart does not read as mail. Whole Outlook mailboxes come via the [migration](architecture-migration.md#umzug) (as .pst) or “Connect mailbox”.

## Import a whole folder (.mbox) { #import-mbox }

!!! warning "Gmail labels do not become folders"

    Everything lands in the chosen folder, including spam and trash. To migrate Gmail with folders, use “Connect mailbox”.

Use the same button, or drag the file into the open folder.

| From | How to get the file |
| --- | --- |
| Thunderbird | the folder without extension in the profile, renamed to `.mbox`, or via ImportExportTools |
| Apple Mail | “Export Mailbox” |
| Google Takeout | all mails in one file, including spam and trash |

- **Kept:** every mail keeps its date.
- **Read, flagged, answered** come along if the program wrote them into the file; otherwise the mail counts as read.
- **Deleted in Thunderbird** but not yet compacted stays out.
- **Large files,** even several GB, work: keep the tab open. Every 500 mails Kontext says how far it got.

![Folder “Altablage 2024” with three imported mails; at the bottom the message “3 mails imported” and “Not imported: Rechnung Dezember.msg (Outlook format .msg is not supported)”](screenshots/eml-import.png)

??? note "Which markers Kontext reads"

    Gmail's labels “Unread” and “Starred”, Thunderbird's `X-Mozilla-Status`, and `Status` and `X-Status`.

## Export a folder { #export }

“…” next to a folder with mails → **Export as .mbox** saves all its mails as one file `<Ordner>.mbox`, oldest first.

- **Not included:** subfolders.
- **Opens in** Thunderbird (ImportExportTools), Apple Mail and Kontext's own import.
- **Size:** folders up to about 1 GB are no problem. For larger ones or a whole mailbox, use a mail program via IMAP.
- **Browser:** mails load one by one and are assembled before saving. Chrome and Edge move large files to disk, Firefox and Safari keep more in memory.

??? note "Format of the file"

    mboxrd (RFC 4155). Read, flagged and answered are written as `Status` and `X-Status`. They replace old markers of a mail
    taken over from an .mbox (`X-Gmail-Labels`, `X-Mozilla-Status`).
