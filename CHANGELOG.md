# Changelog

What changed in each release of Kontext, newest first. The images are `tristanteu/kontext` and
`tristanteu/kontext-box` with the same version; how to update is in the
[installation guide](https://kontext.email/installation.html#6-updates).
Steps that an update needs beyond raising the version are marked **Upgrade**.
Versions without an entry are left out.

## Unreleased

- Dialogs: “Save”, “Cancel” and the other actions stay at the bottom while the content scrolls, e.g. in a new
  appointment. What is wrong with a form is shown next to them, so you see it without scrolling.
- Calendar: in an open appointment, “Edit” is on the right and “Delete” on the left, as in the other dialogs. In a
  series, “Delete” opens a menu with the choices, as in the right-click menu (#907).
- iPhone: a field you tap in a dialog or form, such as the attendees of an appointment, stays visible above the
  keyboard. Before, it could end up hidden below it.
- Calendar: while you drag in the day and week view, the hours scroll along at the top and bottom edge, and the preview
  follows the mouse wheel. The pointer for dragging stays on the whole page until you let go (#690).
- Caddy's log leaves out the secret part of addresses: links to calendars and video meetings, answers to
  invitations and the token for joining a call. **Upgrade** Reload Caddy.
- Short texts beside “Assigned to me”, “My key” and the like no longer address you: “No open mails” instead of “No open
  mails for you”, “since the last visit” instead of “since your last visit”. In the bell, “New for you” is now
  “Newly assigned”.
- Start page on the PC: one wide tile per area below the other, as on the phone, with more in each line, such as the
  start of a mail or who else is in an event. Tiles no longer change places when the window's width changes, and from
  the second visit on they stay put while something still loads.
- Start page: the tiles stay when nothing is waiting, each with a short sentence. What is due today, or
  “All done” and your next appointment, has its own line under the date. On a PC, buttons for a new mail, the search and
  the shortcuts follow below the tiles when all is done.
- Folders on the phone: they open inside the frame of the mail list, so the top line with its small “New mail” button and
  the tab bar stay where they are. New: “Filter folders” finds folders of all mailboxes by name.
- On the phone, an opened mail, contact, task, chat or setting now slides over the list, and back out again when you go
  back; the folders slide in beside the mail list. On the PC the content comes in with a short movement, as do dialogs
  and menus. Nothing moves with “Reduce motion” switched on in the system; older browsers change views at once.
- Controls react up to their drawn edge, most noticeably with the mouse: the day/week/month switch in the calendar and
  the other switches like it, task rows in lists and in the calendar's list, shared mailboxes in the administration,
  and the attendees and resources of an appointment.
- Confidential conversations: voice messages now play and show their length and waveform, and on iPhone and iPad
  “Download” on a photo opens the share menu. Before, the server's content security policy blocked both. If your own
  proxy sets a policy of its own, add `media-src 'self' blob:` to it.
- Documents: when you choose a file or folder (in an appointment, task, contact, chat or mail), the path above the list
  names the open folder once, not twice.
- Backup: when a backup fails, `kontext-backup.service` now fails too, so `systemctl --failed`, `OnFailure=` and a
  monitoring of the units notice it. Before, only Administration showed it (#838).
- Mail on the phone: while you write, you see your text above the keyboard again. Addresses and subject scroll away
  with it, “Send” and the attached files stay, and the formatting bar is one row that scrolls sideways. Before, a
  reply could leave no room for the text at all (#849).
- Calendar on a tablet held upright or in a narrow window: “New event” is now the “+” at the bottom right, as on the
  phone. Before, no button was visible there (#689).
- Calendar with the keyboard: on the phone and in a narrow window, an event you reach with Tab is no longer partly hidden
  behind the “+” (#893).
- **Upgrade** Stalwart 1.4.0: make a backup, then raise `STALWART_VERSION=1.4.0` in `deploy/.env` (Quadlet:
  `Image=…/stalwart:v1.4.0`) with this release, not before (installation guide, "Stalwart 1.4.0"). Only the links
  below need `STALWART_UPDATE_ROLE_PERMISSIONS=true`; once it was used, there is no way back to 1.3.2 without the backup.
- Installed app: reading offline also works on a server without `STALWART_ADMIN_KEY`. Before, opening the app without
  a network showed the sign-in page there (#843).
- Calendar: “Link for people outside” lets someone without an account, such as a tax advisor or a club, subscribe to a
  calendar of yours or of a shared mailbox. It shows busy times only or details too, never attendees, and can expire,
  get a new address or be deleted; the administration can turn all links off (#871). **Upgrade** It needs Stalwart
  1.4.0; servers set up earlier also need new rights in the default roles, and every server a reload of Caddy
  (installation guide, "Links for people outside").
- Calendar: with Stalwart 1.4.0, saving an appointment keeps the organizer's own “tentative” or “declined”, and
  importing a file counts an appointment that is already there as skipped, not as failed.
- Calendar: “Today” and its key T bring the small month in the sidebar back to today, too. Before, it stayed on the
  month you had paged to if today was already selected.
- Team chat by keyboard: after editing a message or “Turn into task”, the focus is back on the message's
  “Message actions” button instead of at the top of the page. On the phone, a thread opens with the focus on
  “Back to conversation”. In every area, closing a dialog opened from a “…” menu returns the focus to the menu's
  button (#780, #674).
- Calendar: the day you picked is now filled in the small month, in the week and in the month; before, it was nowhere
  to be seen. Today has a light blue background. In the small month a tint shows the days of the day, week or list
  view next to it. Creating an event in the week selects its day, so “New event” goes on there. The focus stays in the
  small month when you pick a day in another month, screen readers hear “Selected” and “Today”, and the days are
  taller on tablets.
- Calendar: in the contrast themes of Windows, the dots of events stay visible in the list, in the search and in the
  month on the phone. Without them, a day with events looked like an empty one.
- Team chat on the phone: with several files attached to a message being written, “Send” stays on the screen.
  Before, the files pushed the conversation wider than the window (#779).
- Mail on the phone: a draft opens at the top and without the keyboard, and the address, its label and “Cc / Bcc” stand
  in one line again. “Reply to” comes with “Cc / Bcc”. On every screen, a reply reopened from Drafts goes on above the
  quote, not behind it.
- Send confidentially with links: if a link fails after the first mail or link went out, the others still go out,
  their codes are shown, and Kontext names who got none. Before, those codes were lost and sending again reached
  people twice. A refused link no longer stays behind in Drafts, and a click beside the codes no longer closes them.
- Mail sidebar: the numbers next to the folders line up on the right, with and without “…”. Long folder names are
  shortened, so their number and “…” stay visible.
- Tasks: the symbols in front of boards with long names no longer shrink.
- Updates: an open app now notices a new version within about ten minutes instead of an hour, and shortly after the
  server restarted. It also looks when you switch back to its window.
- Updates: if a new version could not be installed, for example because the server was restarting, an open app still
  announces it once a later attempt works. Before, the notice could stay away until the app was reloaded.
- Signatures: “Light / Dark” above the preview of an HTML signature shows whether its logo and colors still work in a
  mail read in the dark theme. The signature itself does not change (#744).
- S/MIME: node-forge 1.7.0 (was 1.5.0). Opening an encrypted mail no longer tells from the error whether its key was
  padded correctly, which could have helped to decrypt other mails (GHSA-wvxr-g9gj-rrpp). Malformed certificates are
  refused more strictly.
- In the app, company admin is now called **Administration** and has its own icon in the bar on the left, on a phone its
  own entry under “More”. Before, it stood below your personal settings. Old links and bookmarks lead to the new place.
- Settings: the group names in the overview are larger and darker, and screen readers can jump from one to the next.
- Moving a mail into a colleague's mailbox that is shared with you with “Edit” or was handed over to you keeps its
  internal notes and assignment again, which Stalwart 1.4.0 otherwise drops. This applies to mailboxes shared from now
  on. For older ones, Kontext asks before anything is lost. To keep both, share the mailbox again with “Edit” (tick
  only the mailbox), or run “Offboard” again and enter forwarding and the automatic reply again too, as they replace
  the earlier ones (#870).
- Offboarding: a colleague who could already read the mailbox now gets full access as well when taking it over. Before,
  they kept the rights they had.
- On tablets and other touch screens, the icons in the bar on the left are larger and easier to hit. In a low window,
  such as a phone held sideways, they keep that size and the bar scrolls.
- On phones and tablets, tapping an open selection box again closes it, for example the calendar of a new appointment.
  Before, it opened again at once.
- Calendar: give a calendar a colleague shared with you your own name and color, even a read-only one; only you see it.
  Right-click “Tasks due” or “Birthdays” in the sidebar to go to the tasks or the contacts (#542).
- Dialogs and the phone window: the buttons no longer sit close to the lower edge; there is as much space below them as
  beside them (#885).

## 0.2.4 – 2026-12-29

- Send confidentially: everyone in Bcc now gets an encrypted mail of their own, so no recipient can tell from the mail
  who else got it. If one of these mails fails, the others still go out, and Kontext names who got none.
- Send confidentially: “Schedule send” no longer sends at once when Kontext cannot hold the mail back, as with a link
  or several encrypted mails. Kontext says so, sends nothing and keeps the form open. “Undo” only appears when the
  mail can really be taken back.
- Documentation: long pages are now split into short ones by task. Old links lead to the new places.

## 0.2.3 – 2026-12-28

- AI agents and the assistant in the chat can read PDF and text attachments of a mail, such as a contract or an
  invoice. Scans without text stay unread.
- Chat on the PC: the small bar now stands beside a message instead of covering its name and first words. Resting
  the mouse on its smiley opens the emojis, so reacting takes one click. “…” and a right-click
  open the same menu, with the quick reactions on top.
- Chat on the PC: a right-click on a photo opens a menu of its own to open, copy or save it, react or reply.
- Chat: the quick reactions now follow the emojis you use most and used last, the same on all your devices. All
  emojis start with “Frequently used”.
- Chat: the frame of a wide photo is no longer wider than the photo.
- Calendar: exporting a calendar and sending invitations writes the time zones faster.
- Calendar: appointments from other programs are read the same way everywhere. A detail in a form the calendar
  standard does not provide for counts as not given; everything else stays as it is.
- Contacts: the same goes for contact cards from other programs, in the app, on import and for AI agents.
- Switching between apps: each one opens again where you left it, such as the open mail, the day in the calendar or
  the conversation in the chat. Clicking the app you are already in takes you to its start view; so “Mail” leads to
  your inbox from another app only on the second click.
- Categories: opened with the keyboard, the color picker now starts on the chosen color, not on the first one.
- Accessibility: with contrast themes on Windows, the colored dots of categories in the mail list, the sidebar and
  the menus stay visible.

## 0.2.2 – 2026-12-26

- Mail on the phone: pulling down at the top of the mail list loads it again and, where “Fetch now” is shown, also
  fetches your other mailboxes (#783).
- Mail on the phone: in an open conversation the subject now scrolls away with the text. A long subject used to keep
  several lines of the screen (#787).
- iPhone: pulling down at the top of a list or an open mail no longer drags the whole app along and makes it
  shake (#783).

## 0.2.1 – 2026-12-26

- Contacts: importing works right after opening *Address books*. Before, the button could stay disabled until the
  dialog was opened again. A new contact or group goes into your own book there, too.
- Chat and calls: a message or call that comes in while the app is still opening now shows up right away. Before, it
  could be missing until you reloaded, and the call did not ring.
- Tasks: “Done” in the right-click menu now offers “Undo”, like the ring in the calendar. The task goes back into the
  column it was in (#540).
- Required second step: when the date arrives, an app that is just left open now goes to the setup page by itself.
  Before, it could stand still without new mail until you clicked, or in rare cases sign you out.
- Calendar: the hours no longer move down and back up while the appointments load, so a click lands on the hour you
  aimed at.

## 0.2.0 – 2026-12-26

- Mail: next to mail from companies you know, the list, the start page and the mail can show their logo when there is
  no photo.
  This is off until you turn it on in Company admin under *Settings → External recipients*; until then the server asks
  no website. The domain has to be in a shared address book, a partner domain or a trusted domain, the sender has to be
  verified, and there is no logo next to a warning (the list does not know the reply address, the opened mail does).
  Turned on, the server fetches the logos from the companies' websites on its own schedule, never because someone opens
  a mail, so nobody outside learns who reads what when.
- Security: a website behind a subscribed calendar can no longer stop the Kontext server with an invalid answer.
  Kontext also recognizes more internal network addresses and does not fetch anything from them. Please update.
- Mail and contacts on the phone: everything above the list (title, search, filters) now scrolls away with it, so
  more of the list fits on the screen; at the very top it is back. While you are selecting, the bar with the actions
  stays at the top. Opening a mail right after scrolling and going back no longer shows an empty list (#604).
- Colors: categories, calendars, task columns and file types now share one palette, so “Teal” is the same
  teal everywhere. Some task columns and file types change color, for example “Waiting” from orange to
  yellow. In the calendar only orange changes, it is brighter now.
- Settings: the selected days under your working hours now have white text on blue and are easier to read.
- Installed app: read without a network. The inbox, the mails you opened in the last seven days, appointments from
  yesterday to two weeks ahead and contacts stay readable; a line at the top says from when they are. Changes need the
  network, and once it is back everything refreshes by itself. Encrypted mails, attachments and chat are not kept.
  Every sign-out, also after inactivity, deletes the copy from the device, and so does being locked for lack of a
  required second step; in a browser tab nothing is kept (#421).
- Mail: in the list, open mails assigned to you now stand out: your name behind the sender is a
  filled teal badge. The assignment always stands behind the sender, where a full row of
  badges no longer cuts it off; what colleagues have is now grey, like what is done, which says “Done”.
  The badge over the open mail has the same colors. Under “Assigned to me” no row is marked, as all
  are yours.
- Contacts: on tablets, too, “Select” above the list starts a selection, and a tap on a row then selects it.
  Shift-click selects from the contact that is open, as in the mail list (#752).
- Mail: `j` and `k` also work right after ticking a mail and go on from there, and in a folder the buttons above a selection no
  longer move with the first mail you pick (#752).
- Shared mailboxes: reminders of mails open for too long. Under Company → Mailboxes you set per mailbox after how many
  working days (one, two, three or five; off at first) an open mail is overdue. It then carries a small hourglass in
  the list, and the person in charge, or without one every member, is notified once. Weekends, newsletters and
  automatic mails do not count (#410).
- Shared mailboxes: internal notes. “Internal note” above a mail keeps a text for the team at the mail, with name and
  time, for all members of the mailbox; you change and delete your own. A conversation shows the notes of all its
  mails, the list a small sign. Notes are never part of a reply, a forwarded, printed or exported mail (#409).
- Shared mailboxes: Kontext shows who else has a mail open right now and who is replying, above the mail and as a small
  sign in the list, and asks once before you reply as well. Only people with access to the mailbox see it, nothing
  is stored, and your own mailbox and one released to a deputy are left out (#408).
- Phone and tablet: buttons, fields, selects, menus and list rows are now at least 44 pixels high for the finger, and
  small buttons such as sorting, “…” or the close button also react to a tap just beside them. The bin of a
  checklist item in a task is now visible without a mouse. With a mouse nothing changes (#471).
- Start: Kontext now opens with a start page that shows on one page what is waiting for you: today's appointments and
  open invitations, new mails from all inboxes, tasks (overdue ones first), mails assigned to you, missed calls and
  unread chats. Each entry opens the mail, appointment, task, call or conversation directly, tasks can be ticked right
  there. You choose which tiles you see and in which order, per device. “Start” is in the bar on the left and on `0`;
  under Settings → Appearance Kontext can open with Mail as before. On the phone “Start” is now first in the tab bar
  and Tasks is under “More”, unless you have put the bar together yourself (#330).
- Mail: with the “External” hint on, the list marks mails from outside with a small globe instead of the word, so
  more of the text is visible; the explanation shows on hover, and screen readers hear it. The word stays when
  reading, and “First contact” and the red warnings keep their text in the list (#451, #562).
- Settings: the sections are in named groups (account and appearance, mail, security, devices and apps; for the
  company people and mailboxes, branding, security, operations) instead of two long lists. Links to a section stay
  the same and now scroll the list to the entry. A long name such as “Aufgaben in anderen Apps” no longer runs
  into the next entry.
- Calendar: in the week and day view, an appointment shows whole lines only: a one-hour appointment now has room
  for title, time and location, and in a shorter one a line that does not fit is left out instead of being cut
  through. The German “ganztägig” next to the all-day row is no longer cut off.
- The German app now says “Sie” everywhere: settings, encryption, chat, notifications, messages from the server,
  invitation mails and the public pages. Before, it mixed “du” and “Sie”.
- Mail and contacts: with the keyboard, “Select” now moves the focus to the selection bar, and clearing the selection
  from there moves it back to the list, instead of to the top of the page (#751).
- Calendar: when you change an appointment, a colleague who has not answered the invitation yet no longer shows as
  “outside working hours” because of that same appointment.
- Search everything: Ctrl+K (Cmd+K on the Mac) or the magnifying glass opens one search field for mails, contacts,
  events, tasks and settings, and for jumping to an area of the app; on the phone it is above the mail list and under
  “More”. Results are grouped, with a way on to all results in the area. Settings are also found by the
  cards on a page, for example “Passkeys”, and only if you may see them (#742).
- Company admin: it now works with more than 500 accounts. Before, everyone beyond the first 500 was missing without
  a notice, an admin among them was refused, and the list of colleagues did not load for anyone.
- Mail: leaving a mail you are writing, for example for the calendar right after the last word, now saves the draft
  first. If it cannot be saved, the mail stays open and says why. Signing out saves it first, too. Before, what you had
  just typed was lost.
- Mail: a forwarded text file (.txt, .csv) keeps its character set, so umlauts arrive as they were.
- Mail: the keyboard shortcuts now also work after a click into the mail you are reading.
- Mail: when only some of several mails can be archived, deleted or moved, the message says how many stayed, and
  “Undo” takes back the others.
- Mail: if the old draft cannot be deleted when you send through a shared mailbox or discard a mail, a message now
  says that it is still in “Drafts”.
- Mail: leaving a mail with “Send confidentially” on now asks first, because such a text is never saved as a draft.
  Before, it was lost without a word when you went to another page.
- Mail: a reply or forwarded mail you open and do not change no longer becomes a draft.
- Mail: when saving a draft hangs and you have already left the mail, the message no longer claims that the mail
  stays open.
- Mail: a text file forwarded from an encrypted mail keeps its character set, too.
- Shared mailboxes: when you change the same internal note in two tabs, the second one now asks before it overwrites
  the text of the first.
- AI agents: when an agent cannot create a draft because the mailbox belongs to someone you stand in for, it now gets
  a message it can understand and pass on (#732).
- Calendar: screen readers read the free hours with a readable date, “Monday 21 December” instead of “2026-12-21”
  (#688).
- Calendar: when planning, a colleague who has not answered or has declined another appointment at that time no longer
  shows as “Outside working hours” but as “Unavailable”. The mail server does not say which of the reasons it is.
- Calendar on the phone: “+” no longer covers the last entry, and on very narrow screens the time moves below the date
  instead of out of the dialog.
- Start: after you tick the last task, the keyboard focus stays on the page; a mail assigned to you no longer appears
  twice when a shared mailbox does not answer; and an invitation to a series is one entry, here and in the bell.
- Shared mailboxes: screen readers now announce when someone starts to reply while you are reading, and the badge of a
  mailbox with a hyphen in its address stays on one line.
- AI agents: when the mailbox is full, an agent now learns that nothing was saved and why, instead of “Internal error”.
- Company admin: creating a SCIM token twice at the same moment no longer leaves two valid tokens.
- Accessibility: with contrast themes on Windows, you can now see what is selected, open or highlighted in menus,
  lists, filters and the navigation, and disabled buttons are no longer half transparent. Screen readers
  no longer announce “All” as current while the mail list shows only unread mails (#770).
- Accessibility: with contrast themes on Windows, switches show whether they are on and whether they can be used,
  and the dots for something new are visible. In the activity log, the first new entry after “Show more” has the
  usual focus ring, and “Change password” in your own employee entry is now a full-size button.
- Chat: the time of a voice message stops when the recording ends.
- Snooze: a snoozed mail no longer stays in “Snoozed” for good when you are signed out at the chosen time and only a
  deputy is signed in who does not see that folder, or who may only read. Kontext then tries the next signed-in
  colleague, and otherwise brings the mail back once you or someone who sees the folder signs in. The same goes for
  “Remind me if there’s no reply” (#740).
- Snooze: when Kontext creates the “Snoozed” folder with your first snoozed mail, everyone who can see your inbox now
  sees it too, for example your deputy; before, they did not. A “Snoozed” folder that already exists keeps its
  shares: to include it, share again under *Settings → Deputy*.
- Backup: with Object Lock, the nightly run no longer spends hours trying to delete locked files, which
  also blocked “Back up now” meanwhile. `backup.sh` now only removes old snapshots at night and deletes
  their data once a week, on Sunday, without rewriting partly used files
  (`restic prune --max-repack-size 0`). In return the backup can take more storage; the size shown and
  the warning from 8 GB on now count everything stored. The first Sundays after the update can still
  take longer, until the lock on files left over from before has run out.
- Company admin: **require a second step** (code or passkey) for everyone from a deadline, under *Employees*. The dialog
  says first who has none yet and which AI agents and app passwords stop working. Mail programs and phones that sign in
  directly at the mail server, such as Outlook or Apple Mail, then need an app password: the password of people
  without a second step no longer works there until they set one up. Exception: with only a passkey and no code, the
  password still works in mail programs. Until then, those affected see a notice; from the deadline, Kontext
  opens only the page to set it up. Every code, passkey and app password for mail programs added meanwhile is
  in the activity log and goes to the person as a mail. Signing in with the company account counts. If nobody gets in anymore,
  `server/second-step-off.ts` turns it off on the server and makes those passwords work again; also run it before
  removing Kontext (#422).
- Settings: **app passwords for mail programs and phones** under *Password and security*, one per device, to create and
  revoke yourself. Until now this was only possible in Stalwart (#422).
- Tasks: a task that a program adds or changes over CalDAV while the page is still loading now appears right away, not only
  after the next change.
- Company admin: the employee list shows for each person whether a code, a passkey, both or no second step is set
  up, or that they sign in via the company account, and above it for how many (#422).
- Company admin: **Reset second step** replaces “Reset code sign-in”. After a lost phone it removes the code and all
  passkeys and signs the person out of Kontext on all devices; before, passkeys and signed-in devices stayed. It is
  also there for people with only a passkey. AI agents and app passwords from Kontext stop working with it; the
  dialog says so first, and what mail programs can still use (#422).
- Snooze: a snoozed mail also comes back to the inbox at the chosen time when its conversation was merged with
  another in the meantime; before, it stayed in “Snoozed” without a notice. “Remind me if there’s no reply” works
  then, too, the list keeps showing the time, and the time is no longer lost when the mail server fails to answer.
  Mails whose time had already passed stay in “Snoozed”; move them to the inbox by hand (#735).
- Company admin: new **Activity log** under *Settings → Company*: who changed what, when and for whom, with a filter
  by person and type and an export as CSV. It holds no passwords, keys or texts, and nobody can change or delete an
  entry. Entries stay for one year; you can choose 3 months to 10 years. It starts with this update; the server
  creates the table itself on its first start (#423).
- Company admin: when you create a new SCIM token and Stalwart does not confirm that the old one is deleted, Kontext
  now shows the new token together with a warning that the old one probably still works, and what to do. The
  activity log marks the change as “Only partly done”. The new token also stays visible when the page cannot
  refresh afterwards; a note then says that the rest may be out of date.
- Company admin: a change that was saved no longer shows an error only because Kontext could not refresh the
  session afterwards.
- Company admin: the password you see once after adding an employee, resetting a password or restoring a deleted
  account now stays visible when Kontext cannot refresh the page afterwards. A note then says that the rest may be
  out of date, and “Reload” brings it up to date once the server answers again. If the page fails to load in the
  first place, it now names the error instead of a missing permission (#741).
- Company admin: you can no longer reset your own password there. It signed you out before the new password was
  shown, and the old one no longer worked. Your entry now leads to *Settings → Password and security* (#741).
- Company admin: it now also opens with more than 16 shared mailboxes; before, the mail server refused the request
  and the whole area stayed empty.
- Company admin: if only the rooms, the migrations or the people in the activity log fail to load, the page says so
  instead of claiming there are none. After “Reload”, the keyboard continues in the page (#741).
- Company admin: on phones, the names of shared mailboxes no longer run past the edge of the employee dialog.
- Schedule send: a scheduled mail no longer stays in “Scheduled” after it went out when its conversation was merged
  with another in the meantime. The list and the mail keep showing the send time, and “Unsend” works. This also
  covers mails already scheduled (#726).
- Shared mailboxes: saving the categories of info@ no longer undoes what a colleague added, changed or removed
  while your dialog was open. If you both change the same category, the last change counts (#728).
- Migration: an old mailbox with many categories no longer replaces your own with the three default ones. Kontext
  fills the mailbox up to 30 categories, keeps those already there, and the migration lists the ones without room;
  all mails come along. A list that is already too long shows completely again, and you can shorten it in the
  dialog (#729).
- Undo: `z` and Ctrl+Z (Cmd+Z on a Mac) now work in every area, not only in mail and calendar: they take back
  what the message at the bottom offers, for example a task ticked off in the calendar or a snoozed mail, while
  the message is there. In mail, they no longer reach back after the message is gone. Messages with a button
  stay for 10 seconds, and as long as the mouse or the keyboard focus is on them (after sending, exactly as long
  as set under “Undo send”); screen readers hear the key. A deleted appointment waits just as long (#682).
- Mail: “Undo” after removing the signature no longer adds it a second time when Ctrl+Z in the text had already
  brought it back (#682).
- Mail: archiving a mail from a shared mailbox that is assigned to you also ticks it off as “Done”, so
  it leaves “All assigned to me”; “Undo” takes back both. What is assigned to colleagues stays open, and
  so does a mail you archive while making a task from it.
- Shared mailboxes: categories and snippets that someone adds, changes or deletes in info@, and a new time for a
  snoozed mail, now show for the others without a reload. So do new profile photos (#660).
- Settings: a snippet that a colleague deletes while you edit it keeps its form, and a failed save now says so
  (#660).
- Mail: a reply you only open, or a new mail with nothing but your signature, no longer becomes a draft after two seconds.
- Mail: several signatures. Under Settings → Signature you keep further ones with a name and choose for every address the
  default for new mails and the one for replies and forwarded mails, “None” included. “Choose signature” swaps it
  while you write, and drafts keep the choice. The company can offer several templates; “Apply to everyone” now
  keeps signatures employees wrote themselves. Existing signatures stay as they are (#664).
- Mail: the signature follows the sender (#663). Choosing another address under “From” puts in its
  signature, also in a reply and in a draft opened again. Kontext asks before it replaces a signature you
  changed in the mail, and one you deleted stays away. In a shared mailbox, new mails, replies and
  forwards now carry your signature for its address if the mailbox has none of its own. Drafts saved
  before this version keep the signature they have.
- Mail: the list no longer jumps down when the first mail is selected; the actions take the place of the
  title and the search.
- Mail: “Send confidentially” to your own address now sends the mail: it arrives encrypted in your
  inbox and in “Sent”. Before, Kontext said it was sent and the text was gone; next to other
  recipients, your own address was dropped silently (#616).
- Mail: the line that shows where a link leads also keeps clear of a picture or button that the mail
  places away from the link's text, and no longer moves aside for hidden content. A link with
  thousands of parts no longer freezes the page (#676).
- Checkboxes: the border of an empty one is easier to see, and with forced colors (contrast themes on
  Windows) ticked ones show their tick, and open tasks in the calendar no longer look done.
- Mail: screen readers now say “Unread” before the sender of an unread mail in the list, and the blue dot
  stays visible with forced colors (contrast themes on Windows).
- Mail and contacts: Esc clears the selection; only the next Esc closes the open mail.
- Mail: Shift-click in the list now includes the open mail as the start of the range, and no longer
  leaves a black bar between picture and text; the focus ring goes around the whole row.
- Mail: the checkbox in the list appears only when the mouse is over the sender's picture, no longer
  anywhere on the row, so the pictures stay put while you move through the list. Tablets, which
  cannot hover, now have “Select” beside the title, and a tap on the row then selects the mail.
- Mail: selected mails stay blue under the mouse, the open one a little stronger; flagged ones stay
  orange. `j` and `k` take the keyboard focus along, so Enter no longer goes back to the mail before.
- Calendar: Escape cancels moving an event or changing its length, and nothing is saved when the browser
  breaks off the drag; until now the event was saved at its last position. A pen now scrolls the grid
  like a finger instead of moving events, and dragging is smoother (#687).
- Signatures: your own and the company signature take a finished signature as HTML (“Editor / HTML”, or
  load the file) with layout tables and fonts, and logos and pictures with alternative text, width and
  link. Pictures go out inside the mail. A signature from HTML is one closed block in the mail (#653).
  A picture that did not come along with the HTML leaves a placeholder; click it to paste or choose one.
  The HTML view also takes a signature copied from Word or from a mail, with its layout; from a mail open
  in Kontext, the pictures embedded in it come along.
- Mail: a picture in a quoted mail goes out as the picture shown there. A crafted mail could make a reply
  or forward carry another of its own pictures instead.
- Mail: folders with subfolders fold like the mailboxes, with the arrow on the left, and stay the way
  you left them on each device; a folded folder is marked while the open folder is inside. The
  categories and the storage bar name their mailbox, and your own mailbox's heading is a little
  bolder (#555).
- After deleting something with the keyboard, for example a chat message, a channel or a snippet, the
  focus stays in the list, on the next entry or the previous one, instead of going back to the top of
  the page. “Delete for good” under *Deleted items* now asks in the same dialog as deleting a calendar
  or a channel, with the focus on “Cancel”. Questions about a channel put its name in quotation marks,
  without “#”. A long name wraps in a dialog's title instead of pushing “Close” out, and in a narrow
  window the button for a message's actions shows when the keyboard reaches it (#545).
- Deputy: what a colleague shares appears in your open app at once, and what they take back
  disappears at once, both without reloading; until now, mails, events and contacts already loaded
  stayed visible after the access was gone. The same goes for single calendars and address books.
  Shared mailboxes come and go without reloading too, within a minute at the latest. A mail you are
  writing there, or with its address, stays open and is saved in your own mailbox (#654).
- Deputy: new mails, events and contacts in what a colleague shares with you now appear without
  reloading, within 30 seconds while Kontext is in view and right away when you come back to it (#661).
- Mail: if a draft cannot be saved, “Close” now says so and keeps the mail open instead of losing
  it (#654).
- With Kontext open in several tabs, the second one now also hears of new mail and changes right
  away; before, it could connect late and miss what happened until then (#654).
- Mail: Enter in the recipient or subject field no longer sends the mail but goes on to the next
  field; Ctrl+Enter (Cmd+Enter on a Mac) and “Send” do. Without a subject or text, Kontext asks before
  sending; Settings → Appearance switches the question off, per device. Tab goes from the subject to
  the text and on to “Send”; the formatting bar is a single tab stop with ← and →. “Cc / Bcc” and
  “Reply to” put the cursor in the field they open.
- Mail: “Send” stays in sight in narrow windows while writing, in the row of the other buttons.
  Where the pane is narrow, “Save as draft” shows only its icon, then it and the switches move into the
  “…” menu, as on the phone; the time of a reminder and how long a confidential
  link stays go above the row.
- Mail: “Discard” now asks before it deletes what you wrote or an opened draft; an empty mail and an
  unchanged reply still close at once (#696). After sending, discarding or closing a mail, the keyboard
  goes on in the message list, or in the mail you answered, instead of at the top of the page (#697).
  While a mail is being sent, the whole bar below it is locked, so “Discard” no longer looks like a
  way to stop it. If sending fails, the keyboard goes on at “Send”.
- Mail: the bar below a mail you write is tidier: read receipt, delivery receipt and “Remind me if
  there’s no reply” are now under “More actions” (the three dots) in every window width, as on the
  phone. Attach and “Send confidentially” show their short names where there is room. On touch
  screens the buttons of the bar are easier to hit (44 px).
- Mail: with “Send confidentially” on, “Save as draft” is no longer in the “…” menu of narrow windows,
  where it only gave an error. The open menu closes when the window width changes the bar, instead of
  jumping to the corner. After choosing how recipients without a key get the mail, the keyboard goes
  on at “…” instead of at the top of the page, and after a key search without a result at “Find key”.
  Ctrl+Enter on “…” or “Schedule send” sends the mail without also opening the menu.
- Mail and calendar: after removing a recipient or attendee with its “×”, the keyboard goes on in the same field
  instead of losing its place. After a tap on a touch screen the on-screen keyboard stays closed.
- Calendar: Enter in the empty field for attendees or rooms no longer saves the appointment, so pressing it once too
  often does not send the invitations.
- Mail: turning on “Send confidentially” while Kontext was just saving the draft could leave an
  unencrypted draft on the server; now Kontext deletes it. Turned off again, or after “Send without
  the lock”, the mail is saved as a draft again; before, closing it lost the text without a word. A
  draft deleted elsewhere while you go on writing no longer leaves several copies in “Drafts”.
- Mail: “Send” while Kontext was just saving a mail with attachments could fail and delete the draft;
  now the mail goes out. If the draft was deleted elsewhere, “Send” no longer reports an error although
  the mail did go out.
- **Upgrade** Stalwart 1.3.2: raise `STALWART_VERSION=1.3.2` in `deploy/.env` (Quadlet:
  `Image=…/stalwart:v1.3.2`) with this release, not before (installation guide, "Stalwart 1.3.2").
  Stalwart has withdrawn 1.3.0 and 1.3.1. With an older Kontext, Stalwart 1.3.2 makes the event editor
  show busy colleagues as free as soon as one person invited does not show their availability and
  shares no mailbox with you; this release shows “No info” for that person and keeps the others.
- Mail: in Chrome and Edge on Windows and macOS (also as the installed app), drag a mail from the
  list onto the desktop or into a folder of the file manager to save it as `<Betreff>.eml`.
- Mail: folders and mailboxes in the sidebar can be reordered, with “Move up” and “Move down” in their
  menu or by dragging; a folder can also be dragged into another one or to another level. The order of the folders in a shared mailbox applies to everyone, the order of the
  mailboxes to you on all your devices.
- Sign-in: Kontext now notes with which second step (code, passkey, company account) a session was signed in, in
  preparation for a required second step (#422). Nothing changes yet; whoever signs in with a second step from this
  version on should not have to sign in again for it later.
- Colors: when you pick a color for a category or a calendar, the ring around the chosen one is now easy to see. With
  a contrast theme on Windows the picker shows its colors; until now it looked empty.
- Mail: the paper clip in the list keeps its size when a row is full of badges.

## 0.1.51 – 2026-12-19

- **Upgrade** Quadlet: Caddy, LiveKit, LiveKit SIP and Redis run hardened like Kontext and Stalwart
  (no capabilities except Caddy's for ports 80/443, LiveKit and Redis without root, read-only, no new
  privileges, a memory limit), in `deploy/compose.yaml` and the Quadlet files. Copy the new lines into
  your copies in `/etc/containers/systemd/`, `systemctl daemon-reload`, restart the four services;
  Compose takes them with `up -d`.
- VPS guide: `X11Forwarding no`, a firewall that lets containers reach only DNS on the host, the API
  key of `kontext-server@` locked to the container network without a password, MTA-STS `enforce`, a
  size limit for the journal and monitoring (step 15). On existing servers, catch up steps 10 and 12.
- Backup: `backup.sh` keeps every snapshot of the last 15 days (`--keep-within 15d`, then 8 weeks and
  12 months) instead of one per day. With Object Lock, a day with several runs (“Back up now”, updates)
  made the next run try to delete the extra snapshots of that day while they were still locked, and
  restic retried for many minutes. The guides now name the prefixes to lock (`data/`, `snapshots/`,
  `keys/`, `config`; not `locks/` and `index/`).
- Calendar: notes in HTML, such as a Teams invitation from Outlook, appear formatted with clickable
  links instead of as HTML code, cleaned like a mail (no scripts, no pictures from the internet); in
  the event and on the answer page of an invitation. Web addresses in notes as text are links. Edited
  without changing the notes, they stay HTML; changed, they become text and keep the links'
  addresses (#575).
- Mail: links in a mail's SVG pictures and image maps (`<area>`) open in a new tab without
  access to Kontext's window, like every other link; before, an SVG link could open in the frame of the
  mail itself (#579).
- Calendar: in notes as text, a link written as `Text<https://…>` (a Teams invitation that came by
  mail) shows as a link with that text, without the long address; a link whose text names another
  domain than it leads to asks before it opens, as in a mail (#582).
- **Upgrade** From Stalwart 1.2 to 1.3 (1.3.1 is withdrawn, use 1.3.2 as above): run the setup command
  once more after the update (installation guide, "Stalwart 1.3.1"). Kontext reads Stalwart 1.3's new
  answer when it refuses the OAuth client (`reason` and `detail` instead of `description`), so the log
  again names the reason and the hint to run the setup command. Starting Stalwart once with
  `STALWART_UPDATE_ROLE_PERMISSIONS=true` is optional: Kontext does not use the new rights for booking
  pages, polls and video providers.
- **Upgrade** Setup command: it turns off Stalwart 1.3's booking pages and polls
  (`bookingEnable`, `pollEnable`), which Kontext does not support yet and whose pages Caddy does
  not route. Run the setup command once after the update. Only the two switches change, no data (#580).
- Encryption: "Keep unlocked" under Settings → Encryption keeps your own OpenPGP key unlocked on
  this device for 8 hours or until sign-out, also after a reload, an app update and in new tabs.
  The browser keeps it in IndexedDB, encrypted with a WebCrypto key that scripts can't export;
  that key may still lie unencrypted in the browser profile on disk, so choose it only on your own
  device with disk encryption. "Lock now", signing out, the end of the period and deleting the key
  remove it. The default stays "Until reload" (#591).
- Encryption: "Unlock with passkey" under Settings → Encryption opens your own OpenPGP
  key with a passkey instead of the passphrase, at an encrypted mail, when sending and right after
  signing in with that passkey. The browser locks the key once more per passkey, with a secret from
  the passkey's PRF extension that never reaches the server; the passphrase and the recovery code
  stay. Shown only where the browser offers PRF. New passkeys are created with PRF; a security key
  added before may have to be added again (#590). **Upgrade:** the database gets the table
  `pgp_own_passkeys` (migration `0049_pgp_own_passkeys`) at start; nothing else to do.
- Calendar: long notes are folded after a few lines with "Show more", so "Edit" and
  "Delete event" stay in reach on the phone without scrolling through a whole Teams invitation; also on the
  answer page of an invitation (#583).
- Mail: "Remind me if there’s no reply" when writing (the alarm clock in the composer's bar),
  with the same times as Snooze. Without an answer in the conversation by then, the sent mail comes
  back to the top of the inbox, unread, with a notification; an answer cancels the reminder, an
  out-of-office reply does not (#581).
- Calendar: notes Google Calendar wrote as HTML in plain text (`<b>`, `<br>`, `<a href>`) appear
  formatted with clickable links, the Meet link included, instead of with their tags; text that quotes
  tags stays text (#584).

## 0.1.49 – 2026-12-15

- **Upgrade** Compose: Caddy now starts only with the profile `https`. `deploy/.env` made from an
  earlier `.env.example` says `COMPOSE_PROFILES=calls,documents`; **without `https` in it, Kontext is
  no longer reachable after the update.** Before `up -d`, add it, e.g.
  `COMPOSE_PROFILES=https,calls,documents` (installation guide, "6. Updates"). Quadlet is not
  affected.
- Kontext runs behind an existing reverse proxy such as Traefik or Coolify without taking ports 80
  and 443: with the profile `proxy` instead of `https`, Caddy only distributes over HTTP and keeps
  every way (`/dav`, autoconfig, Exchange, `/rtc`, MTA-STS, WKD, Schreibzeug, live streams), so the
  proxy needs one route. `KONTEXT_TRUSTED_PROXIES` names the proxy; only from there does Caddy take
  the client's address, so failed sign-ins and bans stay per person. The mail server's certificate
  comes via DNS-01 or HTTP-01 through the proxy (Traefik needs `allowACMEByPass` on the entry point
  for that; installation guide, "Behind an existing reverse proxy") (#477).
- Caddy passes on the client address it checked (`{client_ip}`) and no longer accepts HTTP/3 0-RTT,
  whose sender address is not yet verified; without `KONTEXT_TRUSTED_PROXIES` that is the address
  Caddy sees, as before.
- **Upgrade** Stalwart 1.2.4: raise `STALWART_VERSION=1.2.4` in `deploy/.env` (Quadlet:
  `Image=…/stalwart:v1.2.4`) with this release, then run the setup command once more
  (installation guide, "Stalwart 1.2.1" to "Stalwart 1.2.4"). This release needs Stalwart 1.2.4:
  - Company logo (Enterprise) in Stalwart's new `x:Branding` instead of `x:Enterprise`, with the
    new rights `sysBrandingGet` and `sysBrandingUpdate`; Stalwart moves an existing logo on its
    first start, but drops one larger than 256 KB, which has to be uploaded again smaller. A logo
    is now PNG, JPEG, WebP or SVG up to 256 KB, as Stalwart 1.2.4 checks it; an ICO logo no longer
    shows in Stalwart's mails and has to be uploaded again as PNG.
    On servers upgraded from before 1.2.4, run Stalwart once with
    `STALWART_UPDATE_ROLE_PERMISSIONS=true` before the setup command.
  - The templates for Stalwart's calendar mails are gone from Company admin (the entry is now
    *Company logo*): Stalwart 1.2.4 removed them and deletes stored ones on its first start.
  - Storage ring and deleted items follow Stalwart 1.2.3: `Quota/get` asks with the mail
    capability (without it 1.2.3 lists no quota and the ring stayed empty), and the retention of
    deleted mails under *Backup* is `archiveDeletedEmailsFor`, as 1.2.3 renamed
    `archiveDeletedItemsFor`.
  - Rules with an out-of-office reply: Stalwart 1.2 keeps the reply in a script named `managed`
    instead of `vacation` and writes a reply that is off as `if false`; the rules script now
    includes `managed`, and VacationResponse keeps whether the reply is on. A reply switched on
    before the update keeps answering from the old `vacation` script, which 1.2 does not take
    over: Kontext reads its subject, dates and text from the old script, shows it as before, and
    the next save (of the reply or the rules) moves it to VacationResponse and deletes the old
    script.
  - Free/busy: Stalwart 1.2's new `shareFreeBusy` (on by default) shows everyone's free/busy
    without a share and so overrode "Kein Zugriff"; the setup command switches it off.
  - vCard import: `ContactCard/parse` answers every file with a list of cards since 1.2.
  - Stalwart's new default-role rights (`sysCalendarSettingsGet`, `sysCalendarSettingsUpdate`)
    are needed for working hours in Settings; run Stalwart once with
    `STALWART_UPDATE_ROLE_PERMISSIONS=true` on servers upgraded from before 1.2.

## 0.1.48 – 2026-12-07

- Encryption: a mail that only Stalwart encrypted to keep it on the server ("Store emails encrypted
  on the server") says "Encrypted on the server", and replying to or forwarding it no longer
  switches on "Send confidentially": the sender sent a normal mail, and the answer used to go out
  encrypted, to a sender without a key as a link with a code (#401).
- "Send confidentially" no longer sends a link with a code silently: for recipients without a key,
  a card below the bar names them, says what the ways mean and offers "Find key", "Send via link
  with code" and "Send without the lock"; "Send" waits for the choice. The lock's tooltip says what it does, and the bar
  hides "Save as draft" while it is on (#402).

## 0.1.46 – 2026-12-04

- README, roadmap and documentation are English only, in one language instead of separate German
  and English pages (`README.en.md` is gone). Every heading keeps its earlier anchor, so links
  to `kontext.email/…#…` keep working; the old `kontext.email/en/…` addresses redirect to the page
  of the same name. The app itself stays in German and English.

## 0.1.43 – 2026-11-27

- Working hours (`x:CalendarSettings.workingHours`): each person can configure their working days,
  multiple time blocks per day, and time zone in Settings → Appearance → Working hours. Colleagues
  see time outside as "Outside working hours" in availability planning, suggestions skip those
  periods, and the calendar day/week grid derives its visible working-hour span from them.
- Exchange and ActiveSync (Beta): admins can enable Stalwart 1.2's `x:Exchange` (EWS, MAPI over
  HTTP, ActiveSync, Autodiscover) in Settings → Company → Email security; `deploy/Caddyfile`
  forwards the paths to Stalwart, and Settings → Sync shows setup instructions for Outlook,
  iPhone/iPad, and Android when enabled.
- Rooms and equipment (`x:Account` with `@type: "Resource"`): company admins can create and manage
  meeting rooms, vehicles, and equipment with capacity, location, delegates, and automatic or
  manual booking rules in Settings → Company → Rooms and equipment. Appointments offer a separate
  "Room or equipment" field with availability lookup and automatic double-booking rejection.
- Read receipts over JMAP MDN (RFC 9007): Kontext now uses Stalwart 1.2's `MDN/send` (with
  `onSuccessUpdateEmail` for `$mdnsent`) and `MDN/parse` instead of building and parsing raw
  `multipart/report` messages itself.

## 0.1.42 – 2026-11-24

- Deploy: Stalwart gets its own DNS resolver, Unbound (`unbound` in `deploy/compose.yaml`,
  `deploy/quadlet/unbound.container`, `docker.io/klutchell/unbound:1.26.1`). Spamhaus refuses
  lookups through the hosting provider's shared resolvers and public ones and answers
  `127.255.255.254`, which Stalwart's spam filter scores 0, so it ran without Spamhaus ZEN and DBL
  and nothing said so. **Upgrade** (Compose): `git pull`, then `docker compose -f
  deploy/compose.yaml up -d`. **Upgrade** (Quadlet): copy `deploy/quadlet/unbound.container` to
  `/etc/containers/systemd/`, add the `Wants=`, `After=` and `DNS=` lines of
  `deploy/quadlet/stalwart.container` to the copy, `systemctl daemon-reload`, `systemctl start
  unbound`, `systemctl restart stalwart`. Check: `podman exec stalwart getent ahostsv4
  2.0.0.127.zen.spamhaus.org` shows `127.0.0.2`, not `127.255.255.254` (installation guide,
  "Blocklists").

## 0.1.37 – 2026-11-20

- Deploy: `deploy/.env.example` and the Quadlet use Schreibzeug 0.1.25 (was 0.1.19, with security
  updates, its own container hardening and the optional saving to an archive and opening from
  another app, `SCHREIBZEUG_ARCHIVE_*` and `SCHREIBZEUG_IMPORT_ORIGINS`, off without them), and Compose and the Quadlet use Caddy 2.11.9 (was
  2.11.8), the versions running on the first server. No step beyond raising the versions; with
  Quadlet, raise the images in `schreibzeug.container` and `caddy.container`.

## 0.1.35 – 2026-11-20

- Backups: `deploy/backup.sh` also backs up the server's settings, as a fourth snapshot tagged
  `config`: deploy/'s `.env` files, `Caddyfile` and `livekit.yaml`, the Quadlet units and Stalwart's
  `config.json`. The Restic password and `STALWART_BLOB_KEY` are left empty in the copy and stay
  in the password manager. Takes effect with `git pull` in `/opt/kontext`; how to get the settings
  back is in the installation guide ("Restore").

## 0.1.33 – 2026-11-18

- Kontext moved to the Speicherstadt organization: the repository is
  `github.com/Speicherstadt/kontext` (the old address redirects), the GHCR images are
  `ghcr.io/speicherstadt/kontext` and the box's build cache `ghcr.io/speicherstadt/kontext-box-buildcache`
  (`ghcr.io/firsttris/kontext` gets no new versions; Docker Hub `tristanteu/kontext` stays). The demo
  shows Schreibzeug's demo from schreibzeug.app, and the docs link Schreibzeug there; the old
  `firsttris.github.io` addresses of both are gone since their move.
- Docs (kontext.email): the pages no longer load anything from Google Fonts or a CDN; the fonts
  and Mermaid are downloaded at build time and served from the site (Material's `privacy`
  plugin). Every page has links to the legal notice (Impressum) and the privacy policy in the
  footer.
- **Upgrade** Stalwart 1.1.1: raise `STALWART_VERSION=1.1.1` in `deploy/.env` (Quadlet:
  `Image=…/stalwart:v1.1.1`) with this release (installation guide, "Stalwart 1.1.1"). Kontext keeps working with 1.0.3, only without
  passkeys. On a Stalwart set up before 1.1.0 the default role *User* lacks the `sysPasskey*`
  rights; the setup command says so, and starting Stalwart once with
  `STALWART_UPDATE_ROLE_PERMISSIONS=true` adds them (installation guide, "Stalwart 1.1.0").
- Masked addresses without Stalwart Enterprise: Stalwart 1.1.1 has them in every edition, so
  *Einstellungen → Maskierte Adressen* is there for everyone. With an older Stalwart without a
  license the page says that Stalwart 1.1.1 is needed instead of hiding the item.

## 0.1.29 – 2026-11-11

- Container hardening: Kontext and Schreibzeug run read-only except `/data` and `/tmp`, without
  capabilities and with `no-new-privileges` (`deploy/compose.yaml`, the Quadlets). The image of
  Kontext leaves out the peer dependencies and with them the build tools (vite, vitest,
  drizzle-kit, esbuild): 641 instead of 814 MB. A new CI job starts it hardened and checks that
  every import of the server resolves and `readpst` is there. **Upgrade** with your own copy of
  `compose.yaml` or the Quadlets: take over the new lines; handing an old volume to `bun` now needs
  `--cap-add CHOWN` (installation guide, "Hardening").
- Image on Wolfi instead of Debian (as Haben): current system packages and few known
  vulnerabilities. `readpst` for the Outlook move is built from libpst's upstream sources
  (pst-format/libpst, 0.6.76 and the fixes since); CI checks that it writes the same mails,
  contacts and appointments as Debian's `pst-utils`. The user `bun` keeps UID 1000; nothing to do
  on update.
- Stalwart hardened like Kontext: read-only except its volumes and `/tmp`, `no-new-privileges`,
  no capabilities but `NET_BIND_SERVICE`, which it needs for the mail ports. A new CI job starts
  its image so and checks that 25, 587 and 993 listen and SMTP answers. **Upgrade** with your own
  copy of `compose.yaml` or `stalwart.container`: take over the new lines.

## 0.1.28 – 2026-11-10

- Passkeys: "Mit Passkey anmelden" on the sign-in page signs in with fingerprint, face or the
  device's PIN, without password and code. *Einstellungen → Passwort und Sicherheit → Passkeys*
  adds (after the password once more), renames and deletes them. Stalwart keeps them (new in
  1.1.0, `x:Passkey`); Kontext asks for the passkey on its own page and hands the answer to
  Stalwart, which checks it against its public URL, Kontext's address (docs, "Architecture",
  "Passkeys"). The dev Stalwart's public URL is now the app's address (`--app`), as on a server.
- Calendar: since Stalwart 1.1.0, accepting in the calendar also tells the organizer for an
  appointment Kontext put in from an invitation mail; before, no answer went out for those.
  Answering in the mail itself stays Kontext's own mail (German subject, copy in "Gesendet").

## 0.1.27 – 2026-11-09

- Docs: the documentation and the demo moved to their own domain,
  [kontext.email](https://kontext.email/) (the demo under `/demo/`); the old address redirects. Every
  page now has Open Graph with a picture for link previews, the start page structured data for
  search engines, `robots.txt` names the sitemap, the header shows the app's icon, and every page
  shows when it last changed.
- Storage: the setup command encrypts and compresses Stalwart's storage. With
  `STALWART_BLOB_KEY` (`openssl rand -base64 32`) in the Stalwart container it creates the key
  `Kontext` (a `SymmetricKey` read from that variable, so neither in Stalwart's database nor in
  the backup), switches mails and files to Zstandard and the key, and starts `BlobRecode` for
  what is already stored; without the variable it only compresses, with a hint. The dev Stalwart
  runs encrypted too (installation guide, "Encrypt and compress storage").

## 0.1.26 – 2026-11-06

- Look: a polish pass after the [unslop](https://github.com/heydamir/unslop) checklist. Labels in
  sentence case instead of tracked capitals, no tight tracking on headings, fewer font sizes (11 to
  30 px in eight steps) and semibold only for titles and unread items, icons in five sizes with one
  stroke for all, sizes and radii on the 4 px grid (the segmented toggles have nested radii now),
  no italic, no growing on hover, the assistant without the AI sparkle, and toasts and empty lists
  without a full stop. On the phone, two attachments side by side leave room for the file name.
  A unit test keeps these steps (docs, "Appearance and keyboard shortcuts").

## 0.1.25 – 2026-11-05

- Notifications: the bell shows what Stalwart itself reports (JMAP `ShareNotification`,
  `CalendarEventNotification`): a colleague shared a calendar or an address book with you or
  stopped, and someone else moved, changed or cancelled an appointment in a calendar you see (a
  shared mailbox's, or an organizer's update of an invitation). Opening an entry clears it on
  every device (user guide, "App, phone and account", "Notifications").
- Encryption: "Mails auf dem Server verschlüsselt ablegen" under *Einstellungen →
  Verschlüsselung* has Stalwart store new mails encrypted with one's own OpenPGP key (Stalwart's
  `encryptionAtRest`, since 1.0.2); Kontext registers the key with Stalwart and opens the mails
  like any PGP mail. Optionally also mails stored by mail programs or an import. Existing mails,
  drafts, Kontext's "Sent" copies and shared mailboxes stay unencrypted; search, rules, the
  assistant and agents can't read encrypted mails (docs, "Encryption"). Deleting one's key
  switches it off first, so no new mail is encrypted for a key nobody holds.
- Calendar: an appointment with attendees in the calendar of a shared mailbox (info@, rechnung@)
  invites as the mailbox. info@ is the organiser, the invitation goes out from info@ and is in its
  "Sent", and the answers come back to info@ instead of to the colleague who entered it. Editing
  an appointment keeps its organiser (user guide, "Calendar and contacts").
- Company administration: *Sicherheit der Mails* gets "Beim Versand verschlüsseln", a switch
  with which Stalwart itself encrypts mail to recipients outside the company whose key it knows
  (Stalwart's encryption gateway, `Encryption.gatewayEnable`), and the list of those keys: pasted,
  looked up by Stalwart (Web Key Directory, keys.openpgp.org) or learnt from received mail; each
  can be removed (docs, "Encryption"). **Upgrade:** run the setup command again
  (`bun server/setup-stalwart.ts`); it gives the role `Kontext-Server` the rights `sysEncryption*`,
  `sysExternalPublicKey*`, `sysActionCreate` and `actionReloadSettings`. On a Stalwart updated from
  before 1.0.2, Stalwart's admin role lacks the encryption rights: the command then sets up the
  rest, leaves these out and says so; give the admin role the encryption rights (Stalwart's 1.0.2
  changelog) and run it again.
- Deploy: `deploy/.env.example` and the Quadlet use Schreibzeug 0.1.19 (was 0.1.18), and Compose
  and the Quadlet use Caddy 2.11.8 (was 2.11.7) and LiveKit SIP 1.23.0 (was 1.22.0), the versions
  running on the first server. No step beyond raising the versions; with Quadlet, raise the images
  in `schreibzeug.container`, `caddy.container` and `livekit-sip.container`.

## 0.1.24 – 2026-11-05

- Calendar and contacts: own calendars get a new name and colour from the pencil in *Kalender
  verwalten*, own address books a new name in *Adressbücher*; "Verschieben nach …" moves a
  contact, or several selected ones, to another address book of the same account (user guide,
  "Calendar and contacts").
- Calendar: "Privat" in the event editor marks an appointment private (JSCalendar `privacy`).
  Whoever sees the calendar through a share (a deputy, colleagues) sees only "Privat" with the
  time; Stalwart leaves out the title, location, notes and participants itself. Private
  appointments show a small lock (user guide, "Calendar and contacts").
- Mail: a reply or forward keeps the images in the text of the original; they go out again as
  inline images (`cid:`). Images from the internet stay in the quote only if they were loaded in
  the mail (user guide, "Mail", "Writing").
- Export: a mail folder as an .mbox file ("…" next to the folder → "Als .mbox exportieren";
  mboxrd, with read, flagged and answered as `Status`/`X-Status`, readable by Thunderbird, Apple
  Mail and Kontext's own import), and a calendar as an .ics file (*Kalender verwalten*, the arrow
  next to it; series with their changed dates). Both are made in the browser (user guide, "Mail",
  "Calendar and contacts").
- Mail: "Alle herunterladen" below the attachments of a mail with several of them saves them in
  one `<Betreff>.zip` (packed in the browser, uncompressed; equal names get " (2)"), and "Als
  .eml speichern" in "Weitere Aktionen" saves the whole mail as `<Betreff>.eml`, on the phone too
  (user guide, "Mail", "Attachments, printing, keyboard").
- Calendar and tasks: a search field finds appointments (title, location, description,
  participants, past and coming; a series once) and tasks (title, notes, checklist, assignee),
  and a hit opens them, on the phone too (user guide, "Calendar" and "Tasks").
- Mail: "Absender blockieren" in "Weitere Aktionen" blocks an outside sender's address or whole
  domain: the mail and all future ones from there go to Spam. It is a rule "Blockiert: …" at the
  top of the rules, removed there to unblock (user guide, "Mail", "Security").
- Contacts: import from a CSV file (a customer list from Excel, an Outlook or Google export)
  next to the vCard import under *Adressbücher*. The columns are matched to the contact's fields
  by their header, German or English, with the first rows as a preview; each can be changed.
  Excel's Windows-1252 and ";" are read as well as UTF-8, UTF-16 and ","; Google's labels give
  the kind of a number; duplicates are left out (user guide, "Calendar and contacts").
- Calendar: a "Arbeitswoche" view (Monday to Friday) next to day, week and month, and working
  hours per device (*Einstellungen → Darstellung*, at first 7–18): day and week open at their
  start and shade the hours outside them; phones keep the day view (user guide, "Kalender und
  Kontakte").
- Mail: own folders can be renamed, moved and deleted from "…" next to them in the sidebar
  (their mails go to the trash, subfolders go along); "Mark all as read" works for any folder,
  for all its mails, not only the loaded ones (user guide, "Mail", "Ordner verwalten").
- Contacts: editing a contact no longer loses data. Before, saving kept only the first number,
  mail address and address of a card and dropped the postcode, country, region and department of
  cards from an iPhone, a vCard or a merge; now only the changed fields are written and everything
  else stays (also for the agents' `update_contact`). The form has several numbers with their kind
  (mobile, work, home, fax) and several mail addresses, job title, department, website, birthday
  (shown in the birthday calendar), postcode and country; the contact's view shows them all
  (user guide, "Calendar and contacts").
- Mail: "Rückgängig" in the notice after archiving, deleting (to the trash), marking as spam and
  moving – one mail, a selection or a swipe on the phone – puts the mails back in their folder;
  `z` (or Ctrl+Z / Cmd+Z outside text fields) takes back the last one. Deleting for good from
  Trash or Spam stays without undo (user guide, "Mail").
- Chat: the **Assistant** at the top of the chat answers questions about customers, mail,
  appointments and tasks with the agents' tools and the asking person's rights, and on request
  saves drafts, appointments, contacts and tasks; it sends nothing. Optional: it appears once the
  Firmenverwaltung enters a Claude API key and picks the model under *Settings → Chat*; questions
  and what it looks up go to Anthropic (user guide, "AI agents", "Assistant in the chat").
- Mail: the import button above a folder's list also takes `.mbox` files (Thunderbird, Apple
  Mail, Google Takeout), read piece by piece in the browser so files of several GB work; each mail
  keeps its date, and read, flagged and answered where Gmail's labels, `X-Mozilla-Status` or
  `Status`/`X-Status` say so (user guide, "Mail", ".mbox-Dateien importieren").
- Out-of-office templates: the company admin keeps a few texts for the out-of-office reply
  (*Settings → Company → Out-of-office templates*); picking one fills in `{Name}`, `{Bis}` and
  `{Vertretung}`, in one's own settings and under "Set out of office". The own settings can now
  name a deputy too.
- Mail: "Als Phishing melden" in a mail's "Weitere Aktionen" sends it as an attachment (.eml) to
  the report address the Firmenverwaltung sets under "Sicherheit der Mails" (the IT team or the
  IT provider), without a copy in Sent, and moves it to Spam. Without an address the item is not
  shown.
- Spell checking while writing: the mail text, the subject and the chat input switch on the
  browser's spell checker in the language of the interface, instead of leaving it to the browser.
- "Neu laden" after an update saves every open mail as a draft before the page loads again (the
  autosave only runs 2 s after the last change), in the other open tabs too.

## 0.1.23 – 2026-11-04

- Setup command: `docker compose -f deploy/compose.yaml exec kontext bun server/setup-stalwart.ts`
  (Quadlet: `podman exec -it kontext bun server/setup-stalwart.ts`) sets up what Kontext needs in
  Stalwart with the admin login it asks for: the OAuth client `kontext` with the scope `full`
  (added to an existing client), directory queries, and the role `Kontext-Server`, the account
  `kontext-server@<domain>` and its API key, printed once as the line for `deploy/.env`. It only
  adds what is missing, so it is safe to run after every update (installation guide, "Setup command").
  **Upgrade:** for Stalwart 1.0.3, running it once adds the scope `full` to the client.
- Deploy: Compose takes Stalwart's version from `deploy/.env` (`STALWART_VERSION`), like
  Kontext's, so `git pull` no longer moves the mail server ahead of the Kontext release it goes
  with. **Upgrade:** add `STALWART_VERSION=` with the version the server runs now (`1.0.2` before
  this release) to `deploy/.env`; without it Compose refuses to start, and so does the nightly
  backup (`deploy/backup-host.sh` runs `docker compose` too). Raise it to `1.0.3` together
  with `KONTEXT_VERSION`, after the scope step for Stalwart 1.0.3 (installation guide). Quadlet is
  unchanged: its copy of `stalwart.container` names the version.
- Sign-in: when Stalwart refuses it with `invalid_scope`, the log names the missing scope `full`
  of the OAuth client `kontext` (`server/stalwart.ts`).
- Stalwart 1.0.3 instead of 1.0.2. Stalwart no longer has first-party clients: a registered client
  gets only the scopes it asks for and allows, so Kontext now asks for
  `urn:stalwart:oauth:scope:full` (all rights of the account, as before). **Upgrade:** before
  pulling this version, add the scope `full` to the OAuth client `kontext` in Stalwart (as a
  superuser); without it Stalwart refuses every new sign-in (installation guide, "Stalwart
  1.0.3"). Everyone signs in once more: Stalwart drops a grant made by the first-party client when
  its token is renewed (`invalid_grant`), and Kontext then ends the session.

## 0.1.20 – 2026-11-02

- Documents: `deploy/.env.example` and the Quadlet use Schreibzeug 0.1.18 (was 0.1.14): printing
  on Safari and Android, documents open faster on a phone, Euro-Office engine 9.3.7. No step
  beyond raising the version.

## 0.1.18 – 2026-11-01

- S/MIME: node-forge 1.4.2 (was 1.4.0), which fixes five advisories (GHSA-8hrf-8g6f-7xwp,
  GHSA-hqq3-7jhf-c5jx, GHSA-5x38-2vff-x55p, GHSA-7wch-p9px-956x, GHSA-jc66-7q78-782g).
- Sign-in: a token Stalwart refuses before it runs out (it no longer knows the grant, e.g. after
  the move to Stalwart 1.0 or a restore) ends the Kontext session: the JMAP proxy answers
  "Anmeldung abgelaufen" and the app shows the sign-in. Before, the proxy passed every refusal on
  and the app kept trying with the same token, until Stalwart banned the person's address for a
  day (`Banned due to authentication errors`). The mail push stops for such a session too, instead
  of asking Stalwart every 30 s and logging `Object.entries requires that input parameter not be
  null or undefined` (`server/push/mail-watch.ts`).

## 0.1.17 – 2026-10-31

- Installation guide, "Upgrading Stalwart 0.16 to 1.0": `stalwart-migrate` 1.0.4 or newer (1.0.0 to
  1.0.3 fail `run --final` on contact cards), the tested commands for Quadlet (`prepare
  --non-interactive` with `answers.toml`, a live run with `verify --full`, the final run, swapping
  the volumes), and what to do when Stalwart has banned a person's address after the move
  (delete the ban, then `ReloadBlockedIps`).

## 0.1.15 – 2026-10-30

- Settings: "Access" shows who and what has access to the account: the signed-in browsers (sign
  out one or all others), other programs signed in at Stalwart with OAuth (`x:OAuthGrant`,
  revocable), app passwords, AI agents and other mailboxes. Ending a Kontext session (signing out,
  revoking an app password or an agent) now also revokes its grant at Stalwart (RFC 7009), so no
  stale grants stay behind.
- Documents: `deploy/.env.example` and the Quadlet use Schreibzeug 0.1.14 (was 0.1.8). **Upgrade:**
  raise `SCHREIBZEUG_VERSION` in `deploy/.env` (or the image in `schreibzeug.container`) and start
  again. Schreibzeug now thins out a file's older versions; to keep all of them, set
  `SCHREIBZEUG_VERSIONS=all` before starting it (Schreibzeug's
  [changelog](https://github.com/Speicherstadt/schreibzeug/blob/main/CHANGELOG.md)).
- Calendar: a hidden calendar stays hidden on every device, also a colleague's calendar shared to
  read: the choice is the calendar's per-person `isVisible` on the server (Stalwart 1.0), no
  longer per browser. What a device hid before is moved to the server once. Birthdays and due
  tasks stay per device.
- Mail: search finds words that stand only in a PDF, Word, Excel, PowerPoint or OpenDocument
  attachment (Stalwart 1.0 indexes them), and such hits say "im Anhang" (SearchSnippet/get with
  every search page, `src/lib/attachment-hit.ts`). The company admin shows "Die Suche wird noch
  aufgebaut" while Stalwart builds its index, e.g. after the move to 1.0
  (`/api/company/search-index`, `x:IndexQueueStatus`). **Upgrade:** give the role
  `Kontext-Server` the right `sysIndexQueueStatusGet` (installation guide, Firmenverwaltung);
  without it the notice stays away.
- Mail: assign mails in a shared mailbox. "Zuweisen" gives a mail to a person ("Mir zuweisen", a
  colleague, nobody) and marks it done; everyone in the mailbox sees it on the mail and in the
  list, and the filters "Mir zugewiesen" and "Offen" show what still waits. Stored on the mail
  as shared JMAP Object Metadata in Kontext's namespace `kontext.firsttris.github.io`, filtered
  by Stalwart (`src/lib/assignment.ts`); needs Stalwart 1.0. The menu offers only the
  mailbox's members (`/api/company/mailbox-members`; everyone when the server cannot tell).
- Stalwart 1.0.1 instead of 0.16.27: sign-in as a registered OAuth client, stricter JMAP (header
  forms, calendar queries), contact photos as blobs, renamed management fields.
  **Upgrade:** Stalwart 1.0 does not open a 0.16 data store: migrate it with `stalwart-migrate`
  before pulling this version, then register Kontext as the first-party OAuth client `kontext`
  and allow directory queries (installation guide, "Upgrading Stalwart 0.16 to 1.0", steps 12 and
  13). Everyone signs in once more.

## 0.1.14 – 2026-10-30

- S/MIME: the company admin keeps the trusted authorities ("S/MIME-Stellen"): upload a root or
  intermediate certificate (PEM or DER), see its name, issuer, validity and fingerprint, remove
  it. Only current CA certificates, at most 100; they count beside Mozilla's list and
  `SMIME_ROOTS`, and earlier trust answers are dropped on a change
  (`/api/company/smime-authorities`, `server/smime/authorities.ts`). **Upgrade:** migration
  `0041_smime_authorities` adds the table `smime_authorities`; the server applies it at start.
- S/MIME: revocation by CRL where a certificate names no OCSP responder or it gives no usable
  answer: the http(s) CRL Distribution Points (RFC 5280 §4.2.1.13), at most 10 MB and 15 s, public
  hosts only; a list counts only when signed by the issuer under its name, current, and neither
  delta nor indirect nor with an unknown critical extension. Lists are cached until their
  nextUpdate (at most a day, 100 lists; a failed one is retried after ten minutes).
- S/MIME: signatures with EC keys (ECDSA on P-256, P-384, P-521) are checked in the browser with
  WebCrypto instead of showing "nicht prüfbar"; certificates with EC keys can be imported and
  remembered. Checked against signatures made with OpenSSL.
- S/MIME: looking up certificates in an authority's LDAP directory is left out on purpose (own
  TCP connections, a new dependency, a directory per authority); see docs/encryption.md.
- Chat: react with any emoji – "+" beside the seven quick reactions (in the long-press sheet on
  phones) opens a picker with about 430 emojis in nine categories and a search by English or
  German words (`src/lib/emoji.ts`, no library). The server now takes exactly one emoji per
  reaction: one grapheme cluster of emoji code points, flags and keycaps included
  (`isOneEmoji`); before, several in a row passed and flags did not.
- Chat: "Auch im Kanal zeigen" under the thread's reply field (like Slack's "Also send to
  channel"): the reply also stands in the channel, under "Antwort im Thread zu: …", which opens
  the thread; it counts as unread there and moves the channel up. Works in confidential channels.
  **Upgrade:** migration `0040_chat_also_in_channel` adds `chat_messages.also_in_channel`; the
  server applies it at start.
- Development: `bun run dev` fills tasks and chat of the demo too (`dev/demo-data.ts`, once per
  server database, recognised by #baustelle-hoffmann): the people sign in through
  `POST /api/auth/sign-in/stalwart` like the login form and use Kontext's API. The pictures and the
  film use the same code (`e2e/demo-data.ts` is a thin wrapper); the e2e seed is unchanged. Fixed
  on the way: Max's task on the info@ board was never made (he is no member there), now Anna's.
- README: a picture of the rules (`docs/screenshots/rules.png`, from `e2e/screenshots.spec.ts`).
- Mail: printing includes the pictures from the internet when the reading pane shows them – the
  sender is trusted (and confirmed), or "Laden" was clicked for that mail. The choice is kept per
  mail for the session (`src/features/mail/remote-images.ts`). The printed page keeps its sandbox
  and gets a CSP of its own (`printPolicy`) that lets in images from outside and nothing else (no
  remote styles, fonts or media); a slow picture holds the print dialog back for at most 8 s.
- Tasks over CalDAV: app passwords for people with two-step sign-in, whose Thunderbird or phone
  cannot enter a code. Under *Einstellungen → Aufgaben in anderen Apps → App-Passwörter* one makes
  a password per app (name, e.g. "Thunderbird Büro"; asks for the password and code again), sees
  it once, and finds it listed with when it was last used, revocable on its own. Like an agent's
  access key it has its own sign-in session and Stalwart grant; only its SHA-256 is kept, and it
  works for `/dav` only, never for signing in to Kontext (`/api/app-passwords`,
  `server/dav/app-passwords.ts`). A revoked one stops at once. **Upgrade:** the database gets the
  table `app_password` (migration `0039_app_passwords`) at start; nothing else to do.
- Tasks over CalDAV: `sync-collection` (RFC 6578), so clients fetch only what changed. The sync
  token is the board's ctag; the server remembers, in memory, the tasks and ETags behind its last
  50 tokens per board and answers with what is new, changed or gone (404). An unknown token (after
  a restart) gets `DAV:valid-sync-token`, and the client syncs once from the start.
- Encryption: attachments of a mail to be encrypted no longer reach Stalwart unencrypted. While
  "Vertraulich senden" is on, files, pictures in the text, files "Aus Dokumente" (fetched by the
  browser through the new `POST /api/documents/download`) and the files of a forwarded encrypted
  mail stay in the browser until they are encrypted with the mail; this covers PGP, S/MIME and the
  link. Switching encryption on after adding files pulls them into the browser and deletes the
  draft that held them unencrypted; switching it off uploads them as before. Files and pictures
  of an encrypted mail may be 25 MB together.
- e2e: the tests that opened the seed's mails from Jonas' inbox list use copies of them made for
  the test (`e2e/own-mails.ts`) and remove them afterwards, so a full inbox no longer pushes them
  out of the rendered rows.
- Tasks: the contact page lists the tasks about any mail the person sent or got – older ones and
  mails in shared mailboxes too – by looking up the mails tasks link to (`Email/get` of `from`,
  `to`, `cc`, at most 500 per account) instead of only the last five own mails; mails are matched
  by account and id. New "Aufgabe zum Termin" in the appointment (desktop and phone) creates a task
  linked to it (`kind: "event"`, the day in `threadId`), which opens the appointment again.
- Mail: read receipts are matched by the report's `Original-Message-ID` too (RFC 8098), so
  receipts from programs that set no `In-Reply-To` count; the sent mail looks for them by sender
  (its recipients) or subject, paging like the delivery reports (`src/jmap/search-pages.ts`).
  Incoming receipts for one's own sent mails are filed quietly: marked read and moved to the
  archive – only when they name a mail in Sent that asked for a receipt; anything else stays.
- Company admin: "Rules" at an employee's entry – the admin sees and edits the person's mail
  rules (`GET`/`PUT /api/company/employees/:id/rules`, `POST …/rules/apply`, admin only). They are
  the person's own Sieve script, so the employee sees and changes them in Settings like their own;
  the out-of-office reply stays as it is.
- Tasks: "Erinnern" right in the "Neue Aufgabe" dialog (the same choices as in the open task,
  from the due day or a time by hand); a new due day moves a chosen reminder along. Sent with the
  task as `remindAt` on create.
- Mail: "Snooze" for several picked mails at once, from the selection bar – also across
  the own and shared mailboxes in "All inboxes", each mail into its own account's snoozed
  folder, with one "Rückgängig" for all. Offered only when every picked mail may leave its folder.
  "All inboxes" now shows what came back ("Wieder vorgelegt") from every inbox on top.
- A short tour on the first start: five or six cards through Mail, "Neue Mail", a shared mailbox
  like info@ (for whoever has one), Calendar and Chat, each lighting up the real place – the rail
  on a desktop, the tab bar on a phone ("Mehr" where Chat is not in it), a centred card where the
  place is not shown. "Weiter", "Zurück", "Überspringen"; the focus stays in the card and Escape
  skips. Shown once per person and device (`kontext.tour.seen` in the browser: the server has no
  per-person settings store, and the phone's tour points elsewhere); "Einführung" in the user
  menu, or under "Mehr" on a phone, starts it again. Built on the Radix dialog already in the
  project, no new dependency.
- Fixed: on phones the composer's action row ran off the screen, so "Als Entwurf speichern" and
  "Verwerfen" could not be reached. Below `md` the receipt, delivery-report, confidential and
  sign switches and "Als Entwurf speichern" now sit under "Weitere Aktionen"; desktop is unchanged.
- Company admin: "Abmelden nach Inaktivität" for computers several people share – off by default,
  or 15 / 30 minutes, 1 / 4 / 8 hours (a `company_setting`, `GET`/`PUT /api/company/idle-logout`).
  Before the time runs out Kontext asks "Angemeldet bleiben?" with a one-minute countdown; without
  an answer it saves open mails as drafts and signs out the usual way. Pointer, key and wheel
  input, the tab coming into view and a running call count; the last input is shared by every
  tab through localStorage, so a browser closed past the time signs out when opened again.
  Enforced in the browser only (see docs/architecture.md for why not on the server).
- Mail: "Zustellbestätigung anfordern" when writing – the receiving servers send back a delivery
  report (DSN, RFC 3461) as proof the mail was accepted, or why not. The submission's envelope
  carries `NOTIFY=SUCCESS,FAILURE` for each recipient and `RET=HDRS` and `ENVID` on `mailFrom`
  (RFC 8621 §7); the envelope id is the local part of the mail's Message-ID. The sent mail shows
  "Zugestellt an … · time" (or "Nicht zugestellt", "Verzögert") once the report is in; the report
  itself shows who it is about, delivered or not, when, and the server's reason. Stalwart accepts
  the parameters and reports local deliveries too; it leaves `EmailSubmission.dsnBlobIds` empty,
  so Kontext finds the reports among the mails. Not for encrypted or signed mails.
- Mail: import .eml files into a folder – with the button beside the "Alle / Ungelesen" filter
  (several files at once), or by dropping them onto the list or onto a folder in the sidebar. Each
  file is uploaded as a blob and imported with JMAP `Email/import` into that folder, marked read,
  with `receivedAt` taken from its Date header (Stalwart otherwise takes the newest Received
  header). A notice says how many went in and names each file that did not, with the reason.
  Outlook's .msg and whole .mbox mailboxes are not supported and say so; whole mailboxes move with
  the Umzug.
- Calendar: "Birthdays" – the contacts' birthdays (JSContact `anniversaries` of kind "birth")
  from every address book you can see, as all-day entries in day, week, month and list, with the
  age when the year is known ("Petra Keller (52)"). A click opens the contact. Worked out in the
  browser, so it is always current and read-only; 29 February falls on the 28th in other years.
  Switched off like a calendar under "Meine Kalender".
- Mail: sort the mail list from its header (the arrows, on the phone too) – newest or oldest
  first, unread, flagged or with a category first (in the account's order of categories), by
  sender or subject, or the largest first; the newest first within each group. One choice for
  every folder, "All inboxes" and the search, kept on the device. The server sorts
  (`Email/query`, RFC 8621 §4.4.2), so loading more keeps the order; in the conversation view the
  whole conversation counts (`someInThreadHaveKeyword`, `allInThreadHaveKeyword`).
- Mail: "Antwort an" (Reply-To) when writing – revealed next to "Cc / Bcc", with the same address
  suggestions; replies then go to those addresses instead of the sender. It goes out with every
  kind of sending (JMAP `replyTo`, and the `Reply-To` header of mails Kontext builds itself for
  PGP and S/MIME, outside and in the protected headers) and stays in the draft. A default per
  sending address (JMAP `Identity.replyTo`) is set under *Einstellungen → Signatur*; it fills the
  field and follows a change of sender unless the field was edited. Answering a mail that carries
  Reply-To already went to that address; now covered by tests.
- Mail: "Als Anhang weiterleiten" – in a mail's "Weitere Aktionen" menu, and for several picked
  mails in the selection bar: the original goes whole as `<subject>.eml` (message/rfc822) in a
  new mail, by the blob Stalwart already holds (JMAP `blobId`), so nothing is downloaded or
  uploaded. An encrypted mail goes as it came, still encrypted.
- Settings: "Deputy" – give a colleague your mailbox (every folder), calendars and contacts at
  once, to view or to edit, see who has access to what (also from the share dialogs) and take it
  all back with "Alles entziehen"; only seeing your free and busy times stays when every
  colleague sees them. Folders, sending in your name and further sharing stay with you. A mailbox
  shared this way (or handed over) is now labelled "Postfach von …".
- Calendar: print the week or the month on landscape A4, e.g. for the pin board in the workshop –
  the printer in the calendar's header, `p` or Ctrl+P. The week as seven columns with every
  appointment's time, title and place, all-day ones first; the month as its grid with start and
  title, "+2 weitere" for what does not fit; the list prints its next seven days. Only the
  calendars shown, with their colours as a legend. Like a printed mail, the sheet is a page of its
  own in a hidden frame without scripts that loads nothing.
- Calendar: "Duplizieren" on an appointment opens the editor with a copy – same title, place,
  video meeting, attendees, notes, reminder, show-as, calendar, documents and length, on the
  original's date until changed. Saved as a new appointment (new uid), so the attendees get
  invitations as for any new one. A date of a series is copied as that date alone, without the
  repetition.
- Contacts: several at once – pick contacts by their box (Shift for a range, Ctrl/⌘ for one more;
  on phones "Auswählen" or a long press), then add them to a group, export them as one vCard file
  or delete them after one question with the count. Groups are offered within the account the
  contacts are in, as members are named by uid there.
- Mail: the "External" hint, switched on per company under *Einstellungen → Externe
  Empfänger* (off until then). Mail from outside the company carries the mark "Extern" in the
  list and when reading; before a mail goes to recipients outside, or an appointment invites new
  attendees outside, Kontext asks once ("An externe Empfänger senden?", naming them), after
  "Anhang vergessen?" when both come. Inside are the company's own domains (Stalwart's
  `x:Domain`) and the partner domains entered there, each with its subdomains. The database gets
  the table `partner_domain` (migration `0038_partner_domains`) at start.
- Company: "Pflichtangaben" – a legal footer (register court and number, managing directors,
  registered office, VAT ID …) set once under *Einstellungen → Firma → Pflichtangaben* and put
  under every mail sent, as text and HTML, encrypted and signed mails and the mail with a
  "Vertraulich senden" link included. While writing it shows below the text, not editable; drafts
  never carry it. Kept as a `company_setting` row, so no migration; empty (the default) adds
  nothing.
- Mail: pictures in the text – by the "Bild einfügen" button, pasted (a screenshot) or dropped
  in, and resized by their corners. They go out as inline images (`cid:` in multipart/related),
  so Outlook, Gmail and Apple Mail show them in the text; drafts keep them. Files of a reopened
  draft now stay with it when it is saved more than once.
- Mail: snippets know more placeholders – `{Datum}` (today's date), `{Absender}` (one's own name)
  and own fields: any other `{Wort}`, such as `{Auftragsnummer}`, is asked for in one small
  dialog when the snippet is inserted and filled in; a field left empty stays visible.
  `{Vorname}` and `{Name}` work as before.
- Calendar: "Aus Datei übernehmen" under *Kalender verwalten* – appointments from an .ics file
  (an export from Google, Outlook or Apple) into a calendar the user may write to, with a preview
  of what is new and what is already there (same UID in the account), which is skipped. Stalwart
  reads the file (`CalendarEvent/parse`); series keep their changed dates; attendees get no
  message. The move now also leaves out the iTIP `method` (Google's `METHOD:PUBLISH`), which
  Stalwart refuses on create.
- Calendar: a default reminder per calendar – in *Kalender verwalten* the bell next to a calendar
  sets the reminder new appointments in it get, one for appointments with a time and one for
  all-day ones. Kept per person in Stalwart (`defaultAlertsWithTime`,
  `defaultAlertsWithoutTime`); without one it stays 15 minutes before.
- Mail: a winmail.dat from older Outlook versions (TNEF) shows as the files inside it, with
  preview, download and "In Dokumente"; the browser unpacks it and puts the files up as blobs of
  the mailbox.
- Mail: more formatting when writing – font size, text and background color, and tables (rows
  and columns added or removed from the menu, a header row on or off). Sent as inline styles, so
  Outlook and Gmail show it as written; the plain-text part has a table row per line. The
  signature editors have the same bar.
- Calendar: "Subscribing to calendars" under *Kalender verwalten* – a calendar by its address (iCal,
  webcal) such as school holidays or the waste collection, as a calendar of its own that the
  server keeps up to date every six hours (or on "Jetzt aktualisieren"). Only https on the
  internet; it does not count for availability. The database gets the table
  `calendar_subscription` at start.
- Mail on the phone: swipe a mail in the list to the left to archive it, to the right to mark it
  read or unread. What each direction does (archive, delete, read/unread, flag or nothing) is set
  per device under *Einstellungen → Darstellung → Wischen in der Mail-Liste*.
- Calendar: "Dieser und alle folgenden" beside "Nur dieser Termin" and "Alle Termine der Serie",
  for changing and for deleting. The series so far ends before the date; when changing, a new
  series with the changes starts there (a series of so many dates keeps its number in all).
  Attendees hear of both, as with Outlook.
- Company signature: besides `[Name]` and `[E-Mail]` the placeholders `[Telefon]`, `[Mobil]`,
  `[Position]` and `[Abteilung]`. Each person enters them once under *Einstellungen → Profil*
  ("Angaben für die Signatur"); saving updates their signature at once. A line whose placeholder
  has no value is left out. The database gets the table `signature_detail` at start.
- Mail: "Papierkorb leeren" and "Spam leeren" at the top of those folders, after a question with
  the number of mails. A mail that is also in another folder only leaves Spam or Papierkorb; in a
  shared mailbox only for those who may delete there.
- Mail: "Anhang vergessen?" – when the own text or the subject speaks of an attachment ("Anhang",
  "anbei", "angehängt", "attached" …) and nothing is attached, Kontext asks before sending: attach
  a file or send without. The quoted mail below a reply does not count.
- Mail: an invitation in a mail (Outlook, Google, Apple, a colleague) shows a line above the text
  with what, when and where, whether it is in the calendar and the answer so far, and Zusagen /
  Vielleicht / Absagen and "In den Kalender". Kontext puts the event into the calendar and sends
  the answer to the organizer itself (iTIP REPLY); a called-off event has "Aus dem Kalender
  entfernen". The bare iCalendar part no longer shows as an attachment.
- Calendar: a reminder per appointment, from "Zu Beginn" to "1 Woche vorher" (all-day: on the day
  or days before, in the morning), as a notification or by mail. Stalwart sends the mail and tells
  the server when a notification is due, so both come with Kontext closed too (the notification as
  a push, where notifications are on). New appointments start with a notification 15 minutes
  ahead as before; appointments without a reminder no longer remind (before, every appointment
  reminded 15 minutes ahead while Kontext was open).

## 0.1.13 – 2026-10-29

- Calendar: "Feiertage eintragen" under *Kalender verwalten* puts the public holidays of a German
  state (all 16) into a calendar of their own, this year and next, all-day and shown as free;
  running it again adds only what is missing. The phone's opening hours take the state too
  (before, always Baden-Württemberg).

## 0.1.10 – 2026-10-28

- Keyboard: "Zum Inhalt springen" as the first Tab stop (seen only with the focus) leads past the
  rail and the sidebar; a dialog gives the focus back to what opened it, also one opened from the
  URL like "Neuer Termin"; "Neue Aufgabe" starts in its title; the small month in the calendar is
  one Tab stop with the arrow keys (Page Up and Page Down for months); Strg+Enter sends a mail.

## 0.1.9 – 2026-10-28

- Accessibility: WCAG 2.2 AA as the goal, checked by axe-core on every page, light and dark, desktop
  and phone (`e2e/accessibility.spec.ts`). Grey text and white text on blue have enough contrast
  now, days outside the month in the small calendar too; tasks in the calendar are touch targets of
  24 px on phones; view and filter switches are marked as
  the current page instead of as pressed buttons; "Reduce motion" turns animations off. New page
  [Barrierefreiheit](https://kontext.email/accessibility.html).

## 0.1.8 – 2026-10-28

- Documents: Schreibzeug trusts Caddy as its proxy (`SCHREIBZEUG_TRUSTED_PROXIES` in
  `deploy/compose.yaml` and `schreibzeug.container`), so its sign-in limit counts per person, not
  for everyone at once. **Upgrade:** with Compose, `git pull` and start again; with Quadlet, copy
  the new `schreibzeug.container` (with your domain) and `systemctl daemon-reload`.

## 0.1.7 – 2026-10-28

- Documents: `deploy/.env.example` and the Quadlet use Schreibzeug 0.1.8 (was 0.1.4). **Upgrade:**
  raise `SCHREIBZEUG_VERSION` in `deploy/.env` (or the image in `schreibzeug.container`) and start
  again; Schreibzeug's [changelog](https://github.com/Speicherstadt/schreibzeug/blob/main/CHANGELOG.md)
  names its own steps.
- A card above the mail list offers to install Kontext as an app (on phones) and to turn on
  notifications, one at a time.
- Calendar: a task due at a time sits at that time in the week and day view.
- "Neu laden" after an update also works in a tab the service worker does not control.
- Backups: the systemd unit gives Restic a cache directory, so it no longer reads the repository's
  metadata from S3 on every run. **Upgrade:** after `git pull`, run `./backup-control.sh install`
  in `deploy/` again (it copies the changed units).

## 0.1.6 – 2026-10-27

- Settings show which version runs: the app's on this device and, when it differs, the server's.
- Company admin: **Datensicherung** shows the last backup, the space used, sets the time and
  starts a backup on demand. **Upgrade:** install the systemd units once
  (`./backup-control.sh install`, then `systemctl enable --now kontext-backup.timer
  kontext-backup-control.path`) and remove the old cron entry; without them the page says
  "Steuerung auf dem Server nicht eingerichtet" and cron keeps working.
- Faster on phones: OpenPGP loads only when needed, texts per page, Brotli, a smaller precache.
- Chat: a conversation opens at the newest message, also in Safari on iOS.
- Invitations write the time zone out over the whole series.
- vCards and calendar files are parsed 10 per request, Stalwart's default limit.
- The release now points `deploy/.env.example` and `deploy/quadlet/kontext.container` at the new
  image version.

## 0.1.5 – 2026-10-27

- Calendar: invitations in Kontext's look, answered with one click without an account (needs
  `STALWART_ADMIN_KEY`); suggestions of colleagues in the attendee field; the end follows the
  start.
- Place suggestions for an appointment's location (Photon, OpenStreetMap) and "In Karten öffnen".
- Photos of people: profile photos, contact photos, a face next to the mail.
- Contacts: "Weitere Kontakte" and "Zusammenführen und korrigieren", as in Google Contacts.
- Chat: voice messages; on a phone the screen stays in place with the keyboard and back goes back.
- Phone tab bar: choose which apps sit in it (*Einstellungen → Darstellung*).
- Reading: a centred column, Outlook-like lines, dark colours; one sidebar width for every module;
  shared mailboxes with their full address in the mail sidebar.
- Settings: two-factor sign-in shows its state at a glance; the settings overview scrolls to its
  last entry on a phone.
- iPhone: no zoom into the search field or the editor, photos save via the share sheet.
- Telephone box: reports its real version instead of "dev".
- **Upgrade:** turn off Stalwart's own RSVP buttons (`httpRsvpEnable: false`, see
  [Stalwart einrichten](https://kontext.email/installation.html#3-stalwart-einrichten),
  step 10), since Kontext sends invitations itself.

## 0.1.4 – 2026-10-27

- Telephone box: pairs, applies Kontext's configuration and registers at the Fritzbox for real;
  starts cleanly with Podman; its image `tristanteu/kontext-box` is published from this version
  on. **Upgrade:** a box before v0.1.4 never loads Kontext's configuration and never signs in at
  the Fritzbox – use 0.1.4 or newer.
- Settings → Telefonie follows the box connecting without reloading; the Fritzbox's address
  defaults to `192.168.178.1`.
- Backups also with Podman Quadlet (settings in `deploy/backup.env`) and to SFTP targets (the S3
  keys only for S3). **Upgrade (Quadlet):** create `deploy/backup.env` as described under
  [Backups](https://kontext.email/installation.html#5-backups).
- Deployment: secrets in `deploy/.env` and the Quadlet env files are ignored by git; Stalwart's
  admin listens on `127.0.0.1` (SSH tunnel), Tailscale optional; the guide
  [VPS einrichten](https://kontext.email/vps.html).

## 0.1.3 – 2026-10-26

- Security fixes from a review before the first deployment, among them: Kontext limits wrong
  passwords itself so Stalwart no longer bans its address; attachments can no longer run as pages
  of Kontext; changes with the session cookie only from Kontext's own pages; agents see only the
  task boards the app shows; the placeholder secrets from `.env.example` are refused.
- The Kontext container runs as the user `bun` instead of root. **Upgrade:** a data volume from an
  older version still belongs to root; hand it over once
  (`docker compose -f deploy/compose.yaml run --rm --user root --entrypoint chown kontext -R bun:bun /data`),
  then start as usual.
- **Upgrade:** enter Kontext's container network `10.89.250.0/24` in Stalwart as an allowed IP and
  set ban periods
  ([Stalwart einrichten](https://kontext.email/installation.html#3-stalwart-einrichten),
  steps 6 and 7).

## 0.1.2 – 2026-10-26

- No changes to the code since 0.1.1; the same state released again.

## 0.1.1 – 2026-10-26

The first release.

- Mail on Stalwart over JMAP: shared mailboxes, all inboxes in one list, categories, rules on the
  server, search like Gmail, snooze, undo send and send later, text snippets, read receipts,
  unsubscribe, pictures from trusted senders, printing, picking several mails, other mailboxes
  (Gmail, GMX & Co.).
- Calendar and contacts, with availability when inviting and a video meeting per event.
- Tasks: list and Kanban board per mailbox, from mails and rules, repeating, reminders by push,
  CalDAV task lists.
- Team chat with threads, reactions, files, mails as cards, and calls and video over LiveKit.
- Telephony through a telephone box at the Fritzbox.
- Encryption: OpenPGP, S/MIME, "Vertraulich senden", confidential chat conversations.
- Documents with Schreibzeug, AI agents over MCP, notifications and Web Push, the app as a PWA.
- Company admin: people, shared mailboxes and rights, moving in from Microsoft 365, IMAP and
  Outlook (PST).
