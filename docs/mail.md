---
description: >-
  Webmail for your own mail server (Stalwart, JMAP): shared mailboxes like info@, all
  inboxes in one list, categories, rules, Gmail-style search, snooze, schedule
  send, snippets, fetching Gmail and GMX, protection against forged senders.
---

# Mail

Kontext is the mail program in the browser and on the phone for your own mail server
[Stalwart](https://stalw.art) – built for teams with shared mailboxes. Mail arrives via
JMAP push without reloading; Thunderbird, Outlook and the mail app on the phone still connect via
IMAP and SMTP.

![Inbox with folders, shared mailboxes info@ and rechnung@, categories and an open mail with PDF preview](screenshots/mail.png)

## In the team { #im-team }

- **Shared mailboxes** (info@, rechnung@) appear in every member's sidebar,
  with the full address – that is what they are called everywhere, also in the lists, in tasks,
  in chat, in the calendar and in contacts. They are listed under “Mailboxes”, below your own
  mailbox, which stays at the top. Every mailbox, your own included, is built the same: a
  heading with its address (your own, with several addresses, with your name), the unread
  mails in its inbox and “+” for a new folder where you may create one (the others, once there
  are two, also “…” to change their order); below it the standard folders (after the inbox **Flagged**: the flagged
  mails from all its folders except Spam and Trash, with their number), a thin line and
  the mailbox's own folders, the inbox's subfolders first. In
  the other mailboxes, Flagged, Drafts, Snoozed, Spam and Trash only show while they hold
  mails or are open; [Scheduled](architecture-mail.md#geplant) does so in your own mailbox, too.
  Replies go out as info@, with the name of the person who replied; the list
  shows who has already replied (“Jonas · 14:02”). Permissions per person: no access, read only,
  read and send. The categories in the sidebar name the mailbox they belong to, and so does the
  storage bar of a shared mailbox. [More](architecture-mailboxes.md#gemeinsame-postfacher)
- **Folding the sidebar:** every mailbox and “Mailboxes” fold in and out at their heading, as in
  Outlook or Thunderbird; the heading only folds, it does not open the inbox. A mail dragged
  onto a folded heading and held there for half a second unfolds it, so you can drop it into a
  folder inside. A folder with subfolders folds with the arrow in place of its icon; it starts
  unfolded. Your mailbox and “Mailboxes” start unfolded, each mailbox in it folded in; the sidebar
  remembers your choice on each device until you sign out. While the open folder is in a folded-in
  part, its heading (or parent folder) is marked.
- **Assigning mails:** In info@, “Assign” gives a mail to a person (“Assign to me”, a
  colleague from the mailbox, nobody) and ticks it off as “Done”. Everyone in the mailbox sees it on the mail and
  in the list, there behind the sender (“Anna”, then “Done”). Your own open ones stand
  out as a filled teal badge. The filters “Assigned to me” and “Open” show what is
  still waiting for you or for the team; under “Assigned to me” no row is marked, as all are yours.
  Archiving a mail assigned to you ticks it off as “Done”; “Undo” takes back both. If you make a task
  from it and archive it along the way, it stays open, since the work is not done yet.
  [More](architecture-mailboxes.md#mails-zuweisen)
- **Mails open for too long:** the company can set per shared mailbox after how many working days an open mail is
  overdue ([Remind of open mails](company.md#mitarbeiter-und-postfacher)). Such a mail then carries a small hourglass in the
  list and “Open for more than 2 working days” above the mail. “Done” or a reply takes it away, also for the earlier mails
  of the same conversation. The person it is assigned to gets one notification, without an assignment every
  member; several at once, for example right after switching it on, come as one. Weekends do not count, and what arrives
  after midnight or on a weekend counts from the next working morning at eight; public holidays are not known. Newsletters and
  automatic mails are left out, and only mails in the inbox count. To see what has waited longest, choose “Open” and
  sort by “Oldest first”. Whoever switched off notifications for the mailbox, or is signed out everywhere, is not
  reminded. [More](architecture-mailboxes.md#offene-mails)
- **Internal notes:** in a shared mailbox, “Internal note” above a mail keeps something for the team at the mail
  itself (“goodwill until Friday, agreed on the phone”). Every member sees it with name and time; you change and
  delete only your own. If you changed the same note in another window meanwhile, Kontext shows that text and asks
  before it overwrites it. A conversation shows the notes of all its mails, and in the list a small note sign says that
  there is one. A note is plain text of up to 2,000 characters and stays inside: it is not part of a reply, a
  forwarded or printed mail, a mail saved as a file or an exported mailbox, and AI agents do not get it. The
  search does not find mails by their notes. If you move a mail to another mailbox, its notes go with it, and
  the members there can read them. [More](architecture-mailboxes.md#interne-notizen)
- **Who is at this mail right now:** while a colleague has a mail of a shared mailbox open, it says above the
  mail “Anna Weber is reading this too”, and “Anna Weber is replying” while they write a reply; in the list
  the mail carries a small eye or pen, with the name on hover. If you reply all the same, Kontext asks once.
  It goes away when the mail is closed, the reply sent or discarded, or the app is in the background
  (a reply that has been started still counts); after a lost connection or a laptop put to sleep it takes up to
  two minutes. Only people who can open the mailbox see it, and nothing about it is stored. In your own mailbox and in one released
  to a deputy it does not exist. [More](architecture-chat.md#wer-ist-an-der-mail)
- **All inboxes** in one list: your own mailbox and the shared ones together. Next to it, the
  same over all mailboxes: **All assigned to me** (your open mails from info@, rechnung@ and the
  like, with their number), **All flagged** (with their number), **All snoozed** (what comes
  back first on top), **All scheduled** (what goes out next on top;
  only while a mail waits in one of the other mailboxes) and **All sent** (also what went
  out from info@; no unread count). Each
  row from another mailbox than your own names it; a mail opened there is read and answered in
  its own mailbox. In a full row the badge keeps the name up to the @ (“info@…”); its tooltip
  and a screen reader give the whole address. Categories after it shorten to “● Wa…” instead;
  only in the narrowest list, next to a task or “First contact”, is even that cut off.
  [More](architecture-mailboxes.md#alle-posteingange)
- **Several addresses** (aliases in Stalwart, for example in a second domain of the company):
  - Your own mailbox is named after the person instead of the main address; the tooltip in the
    sidebar shows all addresses.
  - A mail to an additional address carries it as a badge in the list, also in “All inboxes”
    and in search. The mail view always shows, next to the recipients, which address the mail went to.
    Plus addresses (`jonas+shop@`) count toward the address before the plus; for Bcc and distribution lists
    `Delivered-To` applies. In a full row the badge shortens, the part before the @ first, so
    that a few letters of the preview stay; in the narrowest list, next to “First
    contact”, the preview still gives way.
  - The same badge shows on mails fetched from one of your
    [other mailboxes](#weitere-postfacher-gmail-gmx-webde-co), with its address, also while its
    sign-in fails. The name in the sidebar stays as it is.
  - Replies and forwards go out from this address.
  - This also applies to shared mailboxes with an alias. [More](architecture-mailboxes.md#eigene-adressen)
- **Categories** like “In progress”, “Waiting for reply”, “Done” – several per mail, your own
  in addition (up to 30 per mailbox), set by rule. In info@ the whole team sees them: a small task
  list. Several people can edit the list at the same time without undoing each other's changes.
- **Discuss instead of forwarding:** “Discuss” (`b`) brings a mail as a card into the
  [team chat](chat.md); “Task” (`t`) turns it into a [task](tasks.md).
- **Snippets** for standard replies, your own and shared ones for info@. When inserted,
  `{Name}` becomes the recipient's name (`{Vorname}` their first name), `{Datum}` today's
  date and `{Absender}` your own name. Any other word in curly braces is a
  field of its own, for example `{Auftragsnummer}`: Kontext asks in a small window for all
  fields of the snippet and fills in the answers; a field left empty stays as
  `{Feld}` in the text so that it is not forgotten.

  ![“Fill in the snippet” window with the fields Auftragsnummer (order number) and Termin (appointment) over a new mail](screenshots/snippet-fields.png)

## Organizing and finding { #ordnen-und-finden }

- **Search like in Gmail** across all folders and mailboxes, with operators like `von:`, `an:`,
  `betreff:`, `hat:anhang`, `ist:ungelesen`, `kategorie:`, `in:info@`, `nach:`/`vor:` (also
  in English: `from:`, `has:attachment` …) and suggestions as you type. It also finds words
  that only appear in a PDF, Word or Excel attachment; such results are marked “in attachment”.
- **Flagging for follow-up:** “Flag” (`s`, in the toolbar or in the menu of a line) marks a
  mail with a flag and tints its whole line light orange, in a stronger tone while it is open, picked
  or under the mouse; [swiping on the phone](app.md#am-handy) can do it too, if you set it so.
  The flag is the standard IMAP/JMAP one (`$flagged`), so other mail programs
  such as Thunderbird show it too; in a shared mailbox like info@ all members see it.
- **Rules** (“if sender, recipient, subject or text … then move to folder, flag, set
  category, forward, create task”) run on the server on arrival, even when Kontext is
  closed; created from a mail, optionally also applied to existing mails.

  ![Settings, rules: mails from a law firm to “Steuerberater” (tax advisor), delivery notes to “Lieferanten” (suppliers) and read, newsletters read](screenshots/rules.png)
- **Sorting the mail list:** the icon with the two arrows at the top of the list (also on the phone) –
  newest or oldest first, unread, flagged or mails with a category first (in the
  order of the categories), by sender or subject (A–Z), or largest first. Within
  a group, the newest are at the top. The choice applies to all folders, the lists over all
  mailboxes such as “All inboxes”, and search and stays saved on the device. In conversation view the whole
  conversation counts: if one of its mails is flagged or unread, it is at the top, shown with
  its newest mail. Snoozed and “All snoozed” (by the time of return) and Scheduled and “All
  scheduled” (by send time) keep their own order. Sorting happens on the server (JMAP `Email/query`, RFC 8621), also
  when loading more.

  ![Inbox with the open “Sort by” menu, “Unread first” selected](screenshots/mail-sort.png)

- **Folders and subfolders**, move by menu or by dragging, also between info@ and your
  own folders. When a mail goes into another mailbox, the message at the bottom names it
  (“Moved to ‘Done’ in info@…”). “+” at a mailbox's heading (on desktop when hovering it) creates a folder there
  where your permissions allow it: a mailbox you may only read has no “+”, and in one handed over to
  you the dialog offers only the folders that take subfolders, never the top level.
- **Managing folders:** “…” next to a folder in the sidebar (with a mouse when hovering,
  on a touch screen always: on the phone in the folder screen, on a tablet in the sidebar)
  offers **Rename**, **Move** (under another of your own folders or all the way to the top, except in a mailbox that was handed over to you or
  shared with you as a deputy) and **Delete**. When deleting, the mails in it go to the
  trash; the subfolders are deleted too after a confirmation. **Mark all as
  read** is available for every folder with unread mails, including the inbox, and applies
  to all mails in the folder, not just the loaded ones. The standard folders (Inbox, Sent,
  Drafts, Archive, Spam, Trash) cannot be renamed, moved or deleted; in
  shared mailboxes the menu only shows what your own permissions allow. On the desktop, a
  right-click on the folder (or the context-menu key, Shift+F10) opens the same menu;
  Shift+right-click shows the browser's own menu.
- **Changing the order:** **Move up** and **Move down** in the same menu change a folder's place
  among the folders next to it. On the desktop you can also drag it: onto the edge of another folder to put
  it before or after that one (a blue line shows where, indented to the level), onto its middle to
  put it inside (the folder gets a blue frame). This also brings a subfolder back to the top level, with
  the same exception as **Move**. The standard
  folders keep their place, and subfolders of the inbox stay ahead of the others. The order is stored with
  the folder, so in a shared mailbox such as info@ it changes for everyone, and it takes the permission to
  rename the folders. A folder you create in Kontext goes to the end once you have set an order; before that, folders are
  sorted by name. The **mailboxes** under “Mailboxes” are reordered the same way, with “…” at
  their heading, a right-click or by dragging. That order is yours alone and applies on all your devices.
- **Importing .eml files:** individual mails saved as a file (from Thunderbird,
  Apple Mail or Kontext's “Forward as attachment”), brought into the open folder with the button to the right of “All / Unread”
  – also several at once – or dragged onto the list or onto a folder in
  the sidebar. They arrive as read; the arrival time is the date of the mail, otherwise
  the time of the last receiving server. Afterwards Kontext says how many arrived and which
  files did not, with the reason. Not supported is Outlook's `.msg` (a separate binary format that
  Stalwart does not read as mail); whole Outlook mailboxes come via the
  [migration](architecture-company.md#umzug) (as .pst) or “Connect mailbox”. Nothing is imported into Drafts, Flagged,
  Snoozed and Scheduled, and into shared mailboxes only with the permission to add
  mails.
- **Importing .mbox files:** a whole folder as one file – from Thunderbird (the folder
  without extension in the profile, renamed to `.mbox`, or via ImportExportTools), from Apple Mail
  (“Export Mailbox”) or Google Takeout (all mails including spam and trash in
  one file) – works via the same button or by dragging into the open folder. Every mail
  keeps its date; read, flagged and answered come along where the program wrote them into the file
  (Gmail's labels “Unread” and “Starred”, Thunderbird's `X-Mozilla-Status`, `Status`
  and `X-Status`), otherwise the mail counts as read. Mails deleted in Thunderbird but not yet
  compacted stay out. The browser reads the file piece by piece, even several GB;
  the tab has to stay open for that, and every 500 mails Kontext says how far it has got. Gmail's labels
  do not become folders; everything lands in the chosen folder, including spam and trash; if you want to
  migrate a Gmail mailbox with folders, use “Connect mailbox”.

  ![Folder “Altablage 2024” with three imported mails; at the bottom the message “3 mails imported” and “Not imported: Rechnung Dezember.msg (Outlook format .msg is not supported)”](screenshots/eml-import.png)
- **Exporting a folder as .mbox:** “…” next to a folder with mails → **Export as .mbox**
  saves all mails of the folder (without subfolders), oldest first, as one file
  `<Ordner>.mbox` (mboxrd, RFC 4155), which Thunderbird (ImportExportTools), Apple Mail and Kontext's
  own import read. Read, flagged and answered are written into it as `Status` and `X-Status`,
  in place of the markers that a mail taken over from an .mbox still carries from the old file
  (`X-Gmail-Labels`, `X-Mozilla-Status`).
  The browser loads the mails one by one and assembles the file before saving: Chrome and
  Edge move large files out to disk, Firefox and Safari keep more in
  memory. Folders up to about 1 GB are no problem; for larger ones or a whole mailbox,
  a mail program via IMAP is the way.
- **Sender picture** on every row of the list, like in Gmail: the photo of the colleague or
  contact, otherwise the initials; in “Sent”, the first recipient. A sender that the
  [check](#sicherheit) does not verify gets no photo. Photos only come from your own
  contacts and profiles.
- **Company logo**, once the [company administration](company.md#mitarbeiter-und-postfacher) has turned on “Sender
  logos”: without a photo, mail from a company you know shows its logo, as a square; people are round. You know a
  company when its domain belongs to a contact in a shared address book (one of a shared mailbox or a colleague, or your
  own that you share), or is a partner or trusted domain. The sender must be verified, and there is no logo
  next to “Lookalike domain” or “Name mismatch”, nor for mail providers such as Gmail or GMX. The opened mail also drops
  it when the reply address is suspicious, which the list does not know. The logo is the icon of the company's website;
  some websites have none that Kontext can read, then the initials stay. The server fetches it on its own schedule,
  never because you open a mail, so the company does not learn when you read what
  ([how it works](architecture-calendar.md#logos)).
- **The bar above a mail:** the actions for almost every mail, all the same: “Archive”
  (`e`), “Delete” (`#`), “Mark as spam” (`!`, in spam “Not spam”), “Snooze” (`w`),
  “Flag” (`s`) and in shared mailboxes “Assign”. Everything else
  is under “More actions” (the three dots): reply, reply all, forward, print, save as
  .eml, mark as unread (`U`), move, category, task (`t`), discuss
  (`b`) and rule. If the reading pane is wide enough, each action shows its name; where space
  is tight, on the phone or in the narrower reading pane, all show only their icon.
  With [“Single email”](app.md#darstellung), “Reply” is also on the right in the bar, unless the
  reading pane is very narrow.
  On the PC, the ✕ at the far right or `Esc` closes the mail; on the phone, the arrow on the left does.
- **Several mails at once** (checkbox on the left of every row, Ctrl/Shift-click, `x`; on phone
  and tablet “Select” or a long press, then a tap on the row): archive, delete, snooze, spam, read/unread,
  flag, create tasks, forward as attachment, category, move. The checkbox sits in place of the
  picture and appears as soon as the mouse is over the picture, the
  keyboard focus is there or mails are selected. The actions stay on one line; in a narrow list the
  last ones are under “More actions” (the three dots). Shift-click selects everything from the mail
  you last opened or selected. Selected mails are tinted blue, the
  open one more strongly; flagged ones stay orange. `Esc` clears the selection before it closes the
  open mail.
- **Width of the list:** drag the line between the list and the open mail; a double-click brings
  back the default. With the keyboard, Tab to the line and use ← and →. The width is kept per device.
- **Right-click on a mail** in the list opens its menu, also with the context-menu key or
  Shift+F10: reply, reply all and forward (not on drafts); archive, delete, read/unread, flag,
  spam, snooze; move, category, create a task and forward as attachment. On a selected mail it
  acts on the whole selection (with several, without replying). Shift+right-click shows the
  browser's own menu. On the phone a long press selects instead; with one mail selected (not a
  draft), “More actions” (the three dots) in the bar above offers reply, reply all and forward.
- **Swiping on the phone:** swiping a mail to the left archives it, to the right marks it read/unread;
  configurable per direction ([On the phone](app.md#am-handy)).
- **Undo:** After archiving, deleting (to the trash), spam and moving – whether one
  mail, several selected or swiped – “Undo” appears in the message at the bottom; `z` or
  Ctrl+Z do the same while the message is there ([how it works everywhere](app.md#ruckgangig)). The mails
  return to their folder. If only some of the mails could be moved, the message says how many stayed, and “Undo”
  takes back the others. Mails deleted for good (from trash or spam) and mails moved to another
  mailbox cannot be brought back.
- **Emptying spam and trash:** at the top of the list of these two folders, after a confirmation with
  the number of mails. Deleted is then deleted – Stalwart's Community Edition keeps nothing.
  A mail that is also in another folder only leaves spam or trash. In
  shared mailboxes only for those who are allowed to delete there.

  ![Trash with “Empty trash” and the confirmation](screenshots/empty-trash.png)

- **Restoring mail deleted for good** (only with Stalwart Enterprise): Stalwart keeps
  mails deleted for good for as many days as the company administration sets under *Backup*
  (none at first). Under *Settings → Deleted items*, or in the trash
  via **Deleted for good**, they are listed with subject, sender, deletion date and how long they
  will still be kept; likewise for shared mailboxes you are a member of.
  **Restore** puts the mail back in the inbox a moment later,
  **Delete for good** removes it from retention. The list shows other kinds (files, events,
  contacts, filter rules), but Stalwart 1.1 only restores mails. With
  the Community Edition the entry does not exist.

- **Conversations while reading:** every mail of the conversation as a card, the newest on top,
  quotes collapsed. The newest mail, the one chosen in the list and the unread ones are open; older
  mails already read are a line with sender, date and preview that opens on a click. Opening a
  conversation marks the mails on its open cards read. From two mails on, “Last received” and
  “Last sent” mark the newest mail in each direction, and a mail that answers an older one than
  the mail before it says so (“In reply to an earlier email: Jonas Weber,
  Fri 04/12”). Answering from a card leaves the mail chosen in the list. The subject and who
  takes part stay at the top while you scroll (on the phone they scroll away with the text); “Reply to …”, “Reply all” and “Forward” for the
  newest mail sit right below its card (on the phone “Reply to …” sits at the bottom of the
  screen); the keys `r`, `a` and `f` answer or forward it too. Each
  card has its own Reply, Reply all, Forward, the … menu and Collapse (on the phone Reply all,
  Forward and Collapse are in that menu). The order and “Single email” are set per device under
  [Appearance](app.md#darstellung). The list is grouped like Gmail if you want.
- **Snooze:** a mail out of the way until tomorrow, Monday or a set time – then it is
  back at the top of the inbox, unread, even with the app closed. Also for several
  selected mails at once (the alarm clock in the bar above the selection), in “All
  inboxes” across your own and shared mailboxes; there the snoozed mails of all inboxes
  that come back also appear at the top.

  ![Two selected mails from your own mailbox and info@, above them the snooze menu with tomorrow, Monday and in a week](screenshots/snooze-many.png)


## Writing { #schreiben }

- **Formatted text**, replies with quote, attachments, recipient suggestions from the company and contacts,
  signature per sender address.
- **Sender (“From”):** Your own address is at the top, below it other addresses of the account,
  marked as “Alias” or – for shared mailboxes like info@ – as “Group”; your own
  mailboxes at Gmail, GMX & co. are listed separately under “Other mailboxes”. In the shared
  mailbox the selection shows under which name the mail arrives (“appears as “Jonas Weber
  (Weber Haustechnik)””). If there is only one address, it is shown without a selection.
- **As info@ from your own mailbox:** If you choose the address of a shared
  mailbox in your own mailbox, you write as in that mailbox: the draft is in its drafts, the
  sent mail in its Sent folder (visible to colleagues), and the sender name is
  “Jonas Weber (Weber Haustechnik)” – the selection says so in advance (“appears as …”). An
  already saved draft moves along when you change the sender. “Undo” then opens the
  mail in the shared mailbox. If the mailbox is only shared for reading, the mail stays
  in your own account as before. The company administration sets per mailbox where sent mails
  are kept ([Keep sent mails](company.md)): with *In the shared mailbox and with the sender*
  a read copy goes into your own Sent folder – also when writing in the shared
  mailbox itself; “Undo” and “Unsend” take it out again. With *Only with the
  sender* the mail from your own mailbox goes through your own account (your own drafts and
  Sent, sender name without the mailbox). [More](architecture-mailboxes.md#gemeinsame-postfacher)
- **The bar below the mail:** on the left, discard, attach, “Send confidentially”, sign and “More
  actions” (the three dots) with read receipt, delivery receipt and “Remind me if there’s no reply”;
  the dots are colored and marked as soon as one of them is on. Attach and “Send confidentially” show their
  short names where there is room. On the right “Save as draft” (not while “Send confidentially” is
  on) and on the far right “Send” with “Schedule send”, where your eye lands after writing. Discard
  deletes the mail and its draft; it asks first if you wrote something or opened a draft. Leaving the mail in any
  other way, for example for the calendar, saves the draft first; if that fails, the mail stays open and says why.
  Signing out also saves it first, but goes ahead if that fails, and a server that does not answer holds you up for
  ten seconds at most. A mail you only opened, such as a reply without a word of yours, leaves no draft;
  something another app shared does. “Send confidentially” keeps no draft, so leaving such a mail asks first; signing
  out does not ask. While the
  mail is being sent, the whole bar is locked; if sending fails, it is back at once.
- **Spell check:** The spell checker of the browser or the operating system checks text and subject,
  in the language of the interface (*Settings → Language*); misspelled
  words are underlined, suggestions come via right-click. There is no grammar
  check.
- **More formatting** on the right of the bar: font size (Small, Normal, Large, Huge),
  text color, background color and **tables** – insert, then in the menu add or delete rows and columns,
  header row on/off. Everything goes out as inline styles, so
  Outlook, Gmail and Apple Mail show it as written; in the text part there is one line per table row,
  the cells separated by tabs. The signatures have the same bar.

  ![New mail with a table, blue text and the “Background color” menu](screenshots/compose-formatting.png)
- **Indent and outdent:** in a list the item moves a level in or out; any other paragraph moves
  in or out in steps of 40 px, sent as an inline margin as Gmail and Outlook do.
- **Pasting plain text** (such as an answer copied from an AI assistant or a text editor): a blank
  line starts a new paragraph, a single line break stays one. Lines starting with `-`, `*`, `•` or
  `1.` become a real list, nested by their indentation up to 32 levels; Markdown headings,
  `**bold**` and `[links](https://…)` are read too; lines between ```` ``` ```` stay as they
  are. A single line goes into the sentence where it lands unchanged, and text copied together
  with its formatting (from a web page or a mail) keeps that formatting.
- **Images in the text:** via “Insert picture” in the bar, by pasting from the clipboard
  (such as a screenshot) or by dragging into the text; photos (JPEG), PNG, GIF and WebP. By
  the corners you can drag an image larger or smaller; the aspect ratio stays. It goes
  out as an inline image (`cid:`, together with the HTML in `multipart/related`), so
  Outlook, Gmail and Apple Mail show it in the text instead of as an attachment; a draft keeps its images.
  Other files, including SVG, still go along as attachments. Images in the quoted or
  forwarded original stay in the text and go out again as inline images; a
  forward also takes the attachments along. Images from the internet only stay in the quote if they
  were loaded in the mail.

  ![New mail with a photo in the text, selected with the corners for dragging](screenshots/compose-image.png)
- **“Reply to”** (Reply-To): next to “Cc / Bcc”, “Reply to” shows another address field,
  with the same suggestions. Replies to the mail then go to these addresses instead of the
  sender – for example a mail from Jonas that the office should answer from info@. The field
  applies to every kind of sending, also encrypted or signed (there it is on the outside and in the
  protected headers), and is kept in the draft. A default per sender address is
  under *Settings → Signature* (“Reply to”, several addresses separated by commas); it fills the field
  for every new mail, reply and forward from this address (also from within the shared
  mailbox), and if you change the sender,
  you get that sender's default – unless you changed the field yourself.

  Conversely, Kontext replies to a mail with “Reply to” to that address, not to the
  sender (for an outside address with the warning when reading, see below).

  ![New mail to Petra Keller with “Reply to” info@weber-haustechnik.test](screenshots/reply-to.png)
- **“Forgot the attachment?”** If your own text or the subject contains “Anhang”, “anbei”, “angehängt”,
  “beigefügt”, “attached” …, but nothing is attached, Kontext asks before sending: “Attach
  file” or “Send without”. Only your own text counts: not the quote, not the
  forwarded mail, not the signature and not a subject taken over (“AW: …”).

  ![“Forgot the attachment?” prompt when sending a mail with “anbei” (enclosed) but no attachment](screenshots/forgotten-attachment.png)

- **No subject or no text?** Kontext asks before sending (“Send without a subject?”), also with
  Ctrl+Enter and “Schedule send”; “Cancel” takes you to the empty field. The signature and the quote do not count as
  text; with an attachment, an inserted image or when forwarding, no text is needed. You can switch the
  question off under Settings → Appearance, per device.
- **Forward as attachment:** in the “More actions” menu of a mail, or for several selected
  mails in the bar above the list. The original goes along whole and unchanged as a file
  `<Betreff>.eml` (`message/rfc822`) – with all headers and attachments, for example for the
  tax advisor or IT who want to check the headers. Several mails go as several
  files into one new mail. Kontext uses the raw version that Stalwart has of every mail
  (JMAP `blobId`); nothing is downloaded and uploaded again. An encrypted mail goes
  on as it came: encrypted; only someone with the key can read it.

  ![“Forward as attachment”: new mail with “Fwd: Angebot Wartungsvertrag 2027” and the file “Angebot Wartungsvertrag 2027.eml”](screenshots/forward-eml.png)

- **“External” hint** (turned on by the
  [company administration](company.md#mitarbeiter-und-postfacher)): mails from outside the company
  carry the globe in the list, so that more of the text stays visible (“External · From outside the
  company” on hover and for screen readers), and the “External” label when reading. While writing, a recipient outside is
  tinted in the color of that label and carries the globe (“Outside the company”), as a chip in To,
  Cc, Bcc and Reply to, and among the suggestions; so a wrongly picked suggestion shows before
  sending. The same goes for the attendees of an appointment. If a mail goes to recipients outside,
  Kontext still asks once before sending – “Send to external recipients?” with these addresses, “Go
  back” or “Send anyway”. If “Forgot the attachment?” comes first, this question follows after it.
  The same applies to calendar invitations that new attendees from outside receive. Internal are the
  company's own domains and the registered partner domains, each with their subdomains.

  ![New mail to Anna Weber and Petra Keller, Petra’s chip with the globe; among the suggestions for “Ma” Max Becker without and two external contacts with the globe](screenshots/external-recipients.png)

  ![“Send to external recipients?” prompt before a reply to Petra Keller, her chip marked with the globe, the globe also at mails from outside in the list](screenshots/external-hint.png)

- **Mandatory company information:** If the company administration has entered it ([Company admin](company.md)),
  it appears in gray below the text while writing – visible, but not editable. Kontext only appends
  it when sending, at the very bottom (also below the quote), in the HTML and text part; drafts
  never contain it, so it does not appear twice after opening a draft or after “Undo”
  either.

  ![New mail, below it in gray the company's mandatory information](screenshots/legal-footer.png)

- **Undo send** (5 to 30 seconds) and **schedule send** (“tomorrow 8 am”) – the server
  sends, even if the computer is off. Until then a scheduled mail waits in the **Scheduled** folder
  with its time, and afterwards it is in Sent. “Unsend” opens it as a draft again; deleting it there
  stops the sending, and “Undo” then leaves it as a draft. Once it is on its way, it can no longer be
  deleted there. Archive, move, snooze and spam are not offered for it.
  [More](architecture-mail.md#geplant)
- **Remind me if there’s no reply** (under “More actions” in “New mail”): pick a time with the same
  choices as for snoozing (tomorrow, Monday, in a week or a set time). If nobody has answered by
  then, the sent mail is back at the top of the inbox, unread, and you get a notification; it
  stays in Sent as well. An answer in the same conversation cancels the reminder; an out-of-office reply
  does not. Not for mails sent through another mailbox (Gmail, GMX, …), nor with a shared
  mailbox's address that goes out through your own account: the answer then arrives in the shared
  mailbox. [More](architecture-mail.md#wiedervorlage)
- Request a **read receipt**; you answer a requested one with one click, never automatically.
  The sent mail shows “Read by …”, even if the recipient's program titles the
  receipt differently or only refers to the mail in the report. Kontext files the receipts themselves
  quietly: as read into the **Archive** instead of filling the inbox – but only
  those that really belong to one of your own sent mails with the request; everything else
  stays in the inbox.
- Request a **delivery receipt** (under “More actions” in “New mail”): the receiving
  servers send a delivery report (DSN, RFC 3461) – the proof that the mail was accepted,
  or why not. Unlike the read receipt it does not depend on the recipient
  but on their mail server; it says nothing about reading. The sent mail then shows
  “Delivered to … · time” (or “Not delivered”, “Delayed”); the report itself is in the
  inbox and shows at the top whom it concerns, whether delivered, when and – in case of an error – the
  server's reason. Encrypted and signed mails go out without this request.

  ![A delivery report: delivered to Petra Keller, not to p.keller, with the server's reason](screenshots/dsn.png)

  What Stalwart does and does not do here is described under
  [Architecture → Delivery receipt](architecture-mail.md#zustellbestatigung).
- **Send confidentially** and **PGP/S/MIME**: see [Encryption](encryption.md).
- **Attach from Documents**, **save** attachments **to Documents**: see [Documents](documents.md).
- **On the phone, and in a narrow window**, “New mail” only shows send, schedule send, attach and
  discard in the bar; send confidentially, sign and “Save as draft” (not while “Send confidentially”
  is on) are under “More actions”, too. The
  three dots take the warning color if “Send confidentially” is on but does not work – the reason is
  then shown below the bar. In between, “Save as draft” shows only its icon. The time of a reminder and
  how long a confidential link stays are above the bar where they do not fit into it.

## Out of office and signatures { #abwesenheit-und-signaturen }

- **Out-of-office reply** under *Settings → Out of office*: “Turn on out-of-office reply”,
  optionally with a period (“From”, “to”), subject and message. Anyone who writes to you gets this
  reply once. It comes from the mail server, so also when Kontext and the computer are off, and
  it works together with your own [rules](#ordnen-und-finden). A “Deputy” appears as a separate
  line in the message; if the company administration has created out-of-office templates, “Template” fills
  the message with name, end date and deputy – after that it can be changed freely.
- **For colleagues** (for example in case of illness), the company administration enters the out of office, with a
  deputy in the reply ([Company admin](company.md)).
- **Deputy in one step** under *Settings → Deputy*: choose a colleague,
  tick “View” or “Edit”, mailbox, calendar and contacts, “Share”. She finds
  the mailbox under “Mailboxes” (“Mailbox of …”), calendar and contacts under “Shared with
  me”. “View” shows mails, events and contacts and lets her mark mails as read and
  flag them (Stalwart does not separate that); “Edit” also files mails, deletes them and changes
  events and contacts. The deputy cannot send on your behalf or create folders; folders created
  later are not included (simply share again), except Scheduled.
  What arrives or changes in what you shared shows in her open app within 30 seconds, without reloading.
  “Who has access” shows every colleague who may read or change any of it, including what was shared individually
  via “Share”. “Revoke all” takes all of that away from her at once; only that she,
  like everyone, sees when you are busy remains. [More](architecture-calendar.md#vertretung)

  ![Settings, Deputy: Max Becker may edit mailbox, calendar and contacts](screenshots/deputy.png)

- **Signature** under *Settings → Signature*: for every address you send from (your own,
  info@ …), sender name, the default for “Reply to” and a signature with formatting. A new mail gets the signature of the
  sender address, a reply gets it above the quote. In a shared mailbox, your signature for its address applies
  too, unless the mailbox has one of its own.
    - **Changing the sender:** if you choose another address under “From”, its signature takes the place of the
      previous one, also in a draft you open again; the rest of the text stays. If you changed the signature in this mail
      by hand, Kontext asks before it replaces it. One you deleted does not come back.
    - **Several signatures:** under “More signatures” you create, edit, duplicate and delete further ones, each with a
      name, for example a short one or one in English. For every address you then choose the default for
      new mails and the one for replies and forwarded mails, “None” included. With a single signature nothing
      changes: it applies to both. While writing, “Choose signature” in the bar swaps only the signature; your text
      and the quote stay. A draft keeps your choice, and so does the mail when you change the sender. If you changed
      the signature in this mail by hand, Kontext asks before it replaces it. Deleting a signature that is a default
      leaves that address without one. All of them together may take 5 MB. They are in your mailbox, in the file
      `kontext-signatures.json`; please do not delete it. Other mail programs see only the default for new mails.
    - **Logo and pictures:** “Insert picture” in the bar, or paste or drop one. It appears at most 240
      pixels wide at first, and Kontext shrinks a large photo to match. Click a picture and choose “Edit picture” for its
      alternative text, width and link. Pictures go out inside the mail, so the recipient sees
      them without loading anything from the internet. Only a picture that came with a web address
      in pasted HTML stays on the internet.
      A signature holds about 98 KB including its pictures; Kontext tells you when it is too large.
    - **HTML:** “Editor / HTML” above the field switches to the source, for a finished signature from
      another mail program: paste its HTML, or copy the signature itself (from Word, from a mail) and
      paste that, or use “Load HTML file” (classic Outlook for Windows keeps its own as `.htm`).
      Copied from a mail open in Kontext, it brings the pictures embedded in that mail along; one from the
      internet stays a link if the mail showed it, otherwise it leaves a placeholder. Layout tables, fonts and
      spacing stay as they are; scripts and forms are removed. The preview shows the result.
      Switching back to the editor asks first if something would be lost.
    - **Missing pictures:** a picture that did not come along with the HTML leaves a placeholder in its
      place, in the preview and in the editor. Click it for “Paste from clipboard” or “Choose file …”, or
      drop a file there; the picture takes the width the signature gives it. Ctrl+V works too once the
      menu is closed again (Esc). In the preview a click replaces any other picture the same way. In the
      HTML source, Ctrl+V or “Insert picture” puts a new one where the cursor is.
    - While you write a mail, a signature from HTML is one closed block that “Remove signature” takes out as a
      whole; one written in the editor can still be changed in the mail. Text copied from another mail never counts as
      your signature.
- **Company signature:** If the company administration creates one and applies it for everyone, it replaces
  the signatures of all employees. One they wrote themselves is not lost: it is kept under “More signatures”. If the
  company has several templates, they are in the menu “Choose signature” too.

## Security { #sicherheit }

- **Warning about forged senders:** if the sender is not verified, someone from
  outside pretends to be your own company, or replies go to a different domain than the sender's (a
  pattern in invoice fraud); “Show details” shows SPF, DKIM, DMARC and the spam score.
  [More](architecture-mail.md#prufung-des-absenders)
- **Lookalike domains:** if the sender or the reply address uses a domain that only looks like your own or a partner's
  (`weber-haustechnlk.de`, `weberhaustechnik.de`, `weber-haustechnik-de.com`, or with a Cyrillic “е”), the mail
  warns above the text; for the sender, the list and the mail also show “Lookalike domain” in red instead of
  “External”. There is nothing to switch on: the partner domains from the
  [company administration](company.md#mitarbeiter-und-postfacher) count even while the hint “External” is off.
  A false alarm (a real customer at `schmitt.de` beside your `schmidt.de`): if the warning is about the sender's
  domain and the sender is verified, company
  admins choose **Mark as trusted** under the warning (it enters exactly the sender's domain, `mail.schmitt.de`
  rather than `schmitt.de`; another subdomain is entered on its own if needed), everyone else **Report false alarm**, which sends the mail to the address for **Report as
  phishing** (below; without one, the button is missing). Nobody can hide the warning just for themselves. A trusted
  domain then gets no red mark, only “External” while that hint is on, and only while its sender is verified;
  “Show details” says it is marked as trusted. [More](architecture-mail.md#prufung-des-absenders)

  ![Warning above a mail from weber-haustechnlk.test, “Lookalike domain” in red in the list](screenshots/lookalike-domain.png)
- **Colleague's name from a foreign address:** if the sender's name is that of a colleague (“Jonas Weber”, also
  “Weber, Jonas”, “Dr. Jonas Weber”, “Jonas Weber (CEO)”, “Jurgen Muller” for “Jürgen Müller”, or with other accents
  or lookalike characters) or their address, but the mail comes
  from an address outside the company's own domains (`jw.chef@freemail.example`), the mail warns above the text and
  the list and the mail show “Name mismatch” in red instead of “External”. Names of only one word (“Max”) don't count.
  Notification services that send with a colleague's name from their own address (“Jonas Weber” via
  `notifications@github.com`) get the warning too; there is no setting to exempt them.
  [More](architecture-mail.md#prufung-des-absenders)

  ![Warning above a mail from “Jonas Weber” at a private address, “Name mismatch” in red in the list](screenshots/colleague-name.png)
- **Reply button under a warning:** under any of these warnings, the “Reply to …” button below the mail names
  the address the reply really goes to (the reply address, if there is one) instead of a name, the address in
  red; the button itself stays neutral, since replying is allowed. “Reply all” goes there too and carries a red
  warning sign; screen readers hear “Also goes to …”. Without a warning “Reply to …” names whom the reply goes
  to by first name.
- **Which addresses are yours:** those of the mailbox the mail lies in, in your own mailbox also those
  of your [other mailboxes](#weitere-postfacher-gmail-gmx-webde-co). There a mail from
  info@ is answered to info@, and “Reply all” keeps info@ there, as it keeps your own address in info@.
  In your own “Sent” you wrote every mail yourself, also as info@: the reply goes to the recipients.
  In a mailbox only shared with you for reading none are known: “Reply all” keeps your own address, and a
  reply to a mail you wrote there goes to you.
- **“First contact”:** the first mail from an address the mailbox has never exchanged mail with
  carries this neutral label beside the sender, in the list and when reading; hovering says “No
  mails with this address so far”. New customers stand out, and so do fraudsters writing from a
  new address. Only mail from outside gets it, never one from colleagues, your own addresses or
  anyone in an address book, and later mails from the same address don't. Mail in Spam does not
  count as having had mail with someone.
  [More](architecture-mail.md#prufung-des-absenders)
- **Mark as spam** (`!`) and “Not spam” – the filter learns from both.
- **Verdict of the AI spam filter** (only with Stalwart Enterprise, turned on by the company
  administration): If the language model considers a mail phishing or malware, the
  sender is followed in red by “AI: Phishing” or “AI: Malware”, for spam and unwanted advertising in
  yellow, and “AI: unsure” if the model was not sure; the reasoning shows when
  hovering. Ordinary mail, confirmations and newsletters get no hint. “Show
  details” always names the verdict, with probability and reasoning. For this Kontext reads the
  header `X-Spam-AI` that Stalwart writes into the mail – only Stalwart's own, none sent along by the sender ([more](architecture-mail.md#prufung-des-absenders)); in “Only
  observe” mode it only appears in the details
  ([Installation → AI spam filter](installation.md#ki-spamfilter)).
- **Report as phishing** in the “More actions” menu, as soon as the company administration has entered an address
  for it ([Company](company.md#mitarbeiter-und-postfacher)): the mail goes as an
  attachment (.eml) to IT or the IT service provider and lands in spam.
- **Block sender** in the “More actions” menu: only this address or everyone from its
  domain (including subdomains like `news.…`, but not `….net`). The mail and all future ones from there land in spam (nothing is deleted). That is
  a rule “Blocked: …” at the very top of the [rules](#ordnen-und-finden); deleting it there
  lifts the block. Colleagues and your own domains are not offered.
- **Where a link leads:** pointing at a web link or reaching it with the keyboard shows its target at
  the bottom, the domain highlighted. Where that line would cover the link, it moves to the mail's
  right edge or, if there is no room there, shortens to the space before the link, also while the
  mail scrolls. A link that wraps counts only with its parts at the line's height, so the line can
  also sit between them. If there is no room beside all of them, the line keeps clear of the line of
  link text under the pointer and may cover the others. With too little room even there, as beside a
  wide button, it sits right above the link and covers the text there instead, or, where the link wraps
  over many lines, above the one under the pointer. Only a tall part, such as a large
  picture, stays partly covered. Pictures, buttons and larger text in a link count at their full
  height, hidden content does not. A link reached with Tab scrolls so that it stays above the line. A
  link whose text is a web address on another
  domain (`news.firma.de` and `shop.firma.de` count as one, as do `www.firma.co.uk` and
  `login.firma.co.uk`, determined from the Public Suffix List's ICANN and private sections plus
  `sharepoint.com`, so `bank.github.io` and `evil.github.io`, `firma.waw.pl` and `evil.waw.pl`, or
  `firma.de.com` and `evil.de.com` are two domains; a tenant's OneDrive `firma-my.sharepoint.com`
  counts as `firma.sharepoint.com`; a text that is only an open ending like `github.io` or
  `sch.uk` shows no owner and matches no site under it; sites on one host like `sites.google.com`
  and `accounts.google.com` still count as one), that leads
  to an IP address, carries a name before the address
  (`https://bank.de@example.net`) or whose domain could pass for another one (mixed scripts,
  characters Unicode does not allow in identifiers, or letters that all look Latin, after UTS #39
  and Chromium; shown as `xn--…`) is underlined red and dashed and asks “Open link?” with the
  reason and the real domain; “Cancel” is the default. Other links open at once. An `xn--` label
  is decoded only if it is a valid one: the result has characters outside ASCII and encodes to the
  same label again (RFC 5891, section 5.3), does not begin with a combining mark (section 4.2.3.2)
  and has the middle dot only between two l (RFC 5892, appendix A.3). Any other `xn--` label, one
  longer than the 63 characters a label may have and a domain longer than 253 characters (RFC 1035)
  are not decoded and count as such a domain. A link also asks if its text may be shown in another
  order than the one it is checked in (UAX #9). That is so if something reverses its letters: a
  character for that anywhere in the mail, also in its CSS, or `bdo` or `unicode-bidi` on the link,
  in it or around it. It is also so if text can run from right to left there and the link's web
  address has inside it a character for the writing direction, a tab, a right-to-left sign that is no
  letter or an element set apart from the text (`bdi`, `dir`, `inline-block`). Such characters around
  a whole address, in a sentence, in the name of a file and around a phone number do not count. The
  mail is shown as it is; a click checks again, with the styles that hold then.
  Characters that show nothing (Unicode's `Default_Ignorable_Code_Point`, the blank braille
  pattern) do not count. Every link is checked on its own; one Kontext could
  not check is marked and asks as well. In a browser that cannot tell which text is visible (no
  `checkVisibility`, such as Safari before 17.4), a link counts with all its text. Links in an
  encrypted mail once it is opened (PGP and S/MIME), in a message sent confidentially, also on the
  page its recipient opens without signing in, in an event's notes, on a contact's website, in [chat messages](chat.md#kanale-und-nachrichten)
  and copies of mails there, and those to an event's video meeting, also on the answer page of an
  invitation, are checked the same way. The address of your own Kontext counts as neither an IP
  address nor a domain that could pass for another one.
  The mail itself, its source and a forward stay unchanged. The allowed characters
  (`src/lib/identifier-status.ts`) are generated by `dev/identifier-status.ts` from Unicode's
  `IdentifierStatus.txt`.

  ![“Open link?” over a mail whose link text shows https://www.rheinbank.example, with the reason and the real domain konto-pruefung.example](screenshots/link-warning.png)

  A right-click on a web link (or the context-menu key, Shift+F10, on a focused one) opens
  Kontext's menu instead of the browser's, the same for every web link: the real domain on top,
  “Open link” (a suspicious one asks first, as above) and “Copy link”, which copies the real
  target, not the text. Shift+right-click still shows the browser's own menu, as everywhere in
  Kontext, and there “Open link in new tab” opens without asking. A long press with a finger (phone,
  tablet) keeps the system's menu on an ordinary link and opens none on a suspicious one; a tap asks
  as above. Links without a web target (`mailto:` and the like) keep the browser's menu: they are
  never suspicious.
- **Risky attachments** in mails from outside carry a red line on their card with the reason: a program
  file (`.exe`, `.js`, `.lnk` …), Office with macros (`.docm`, `.xlsm`, `.pptm`, and, beyond what Stalwart flags, templates, add-ins and slide shows such as `.dotm`, `.xlam` or `.ppsm`), an HTML file, a disk
  image (`.iso`), a program with a disguised extension (`rechnung.pdf.exe`), a misleading file name
  (characters that turn the text around), a PDF or text file whose declared type says otherwise, a
  document (`.pdf`, `.docx`, `.txt` …) sent as `application/octet-stream` or a similar generic type
  whose first bytes show a program, HTML or something other than its extension, or a ZIP file that
  is encrypted, holds such a file or another archive (also a `winmail.dat`), names a file differently in its directory and in the file's own header, or cannot be read, or a [winmail.dat](#anhange-drucken-tastatur) that stays packed and holds such a file or an archive, cannot be read or has more than 200 files (several in one mail count together). ZIP files over 25 MB and
  other archives (`.rar`, `.7z` …) are not opened and get no warning. Before the
  download Kontext asks once, with “Cancel” as the default; “Download all” asks once for all of
  them. Nothing is blocked: an installer from a supplier still arrives. Mails from colleagues get no
  warning. Encrypted and S/MIME-wrapped mails from outside, also those Stalwart
  [stores encrypted](encryption.md#auf-dem-server-verschlusselt-ablegen), are checked the same way
  once opened; there a ZIP file of any size is looked into, as it is already in the browser, and each winmail.dat
  counts by itself.
  Kontext scans for no viruses; that is set up on the mail server. What Stalwart checks:
  [Architecture → Attachments](architecture-mail.md#riskante-anhange).

  ![Red line “Risky: Program with disguised extension” on the card of Rechnung.pdf.exe](screenshots/risky-attachment.png)
  ![“Download risky attachment?” prompt for the same file, with “Cancel” as the default](screenshots/risky-attachment-ask.png)
- **Images from the internet** only load on request, or immediately for senders you trust
  (including all contacts) – but only if the mail really comes from them.
- **Unsubscribe from newsletters** with one click right on the mail. If that takes the sender's web
  page, the dialog names the page's domain before it opens, in red if it is suspicious.
- Mails are displayed in an isolated frame without scripts.

## Masked addresses { #maskierte-adressen }

Under *Settings → Masked addresses* each person creates their own
addresses for websites, shops and newsletters, for example `baumarkt.k3x9…@firma.de`. Mails to them
arrive in your own inbox; the shop never learns your real address. If spam comes, you turn
the address off (mails to it are then rejected) or delete it.

- **Creating:** what for (required), optionally the website, the beginning of the address (letters, digits
  and `_`; if empty, the mail server chooses at random) and how long it is valid (unlimited, 1 day, 1 week,
  30 days, 1 year). The mail server makes the rest of the address.
- **List:** address, what for, website, created, expires; a button copies the address, a
  toggle accepts or rejects mails, “Delete” removes it for good.
- Each person may have 5 addresses; Stalwart allows more in the email settings
  (`maxMaskedAddresses`).
- This works with every edition of Stalwart from 1.1.1; an older Stalwart without an Enterprise license
  rejects them, and the page says so. [More](architecture-company.md#firmenverwaltung)

## Other mailboxes: Gmail, GMX, WEB.DE & co. { #weitere-postfacher-gmail-gmx-webde-co }

Under *Settings → Other mailboxes* each person connects their other addresses: new mail
comes into Kontext every two minutes, from the inbox or, with “Also fetch the other folders”
(chosen when connecting), from every folder there (Sent, your own folders and labels; not Drafts,
Spam or Trash). Waiting for a mail there, such as a confirmation code? The icon with the
circling arrows at the top of the mail list fetches all of them right away, except one whose
sign-in failed. It shows in your inbox, in “All inboxes” and in the folder an account fetches
into; its tooltip names the last fetch and any problem with it.
Sending happens as this address through the provider's server (so that SPF and DMARC are
right), replies go out from the address the mail was sent to.
[More](architecture-mailboxes.md#weitere-postfacher)

## Attachments, printing, keyboard { #anhange-drucken-tastatur }

- **Preview** of photos and the first PDF page; a click opens them large.
- **Download all:** If a mail has several attachments, the button below them downloads all of them in one
  ZIP file `<Betreff>.zip`, also on the phone. Kontext packs them in the browser without
  compressing (PDFs, photos and Office files already are); identical names get “ (2)”.
  Without ZIP64 this works up to 4 GB, far more than a mail can carry.
- **Save as .eml** in the “More actions” menu downloads the whole mail as a file
  `<Betreff>.eml`, just as it arrived: with all headers and attachments, for example for
  filing or for the tax advisor. Thunderbird, Outlook and Apple Mail open it.
- **Dragging a mail out as a file:** in Chrome and Edge on Windows and macOS (also as the
  installed app), drag a mail from the list onto the desktop or into a folder of the file
  manager, and it lands there as `<Betreff>.eml`, one mail at a time. Everywhere else – on Linux,
  in Firefox and Safari, from the search results or from a folder you may only read – “Save as
  .eml” does the same.
- **winmail.dat:** Older Outlook versions pack their attachments into a file “winmail.dat”
  (TNEF). Kontext unpacks it in the browser and shows the files in it as normal attachments, with
  preview, download and “Save to Documents”. For that Kontext uploads them as blobs to the mailbox
  (Stalwart clears unused ones away after a while). Embedded Outlook items stay
  out. If that does not work (a file Kontext cannot read, more than 200 files in all winmail.dat of the mail together, a read-only
  mailbox), the winmail.dat itself stays.

  ![A mail with winmail.dat: below it Lieferschein-48211.pdf with preview and a text file](screenshots/winmail.png)
- **Print** only the mail, cleanly on A4 (also with Ctrl+P); images from the internet are included
  if they are loaded in the mail.
- **Keyboard shortcuts like in Gmail**; `?` shows them all.
- **Next to the mail** (on wide screens): who is writing, with company, upcoming events,
  recent mails and “Call”.
