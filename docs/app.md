---
description: >-
  Kontext as an app on PC, Android and iPhone (PWA, without an app store): install,
  notifications even when the app is closed, tab bar on the phone, light and dark, as
  email app for mailto links, sharing to Kontext, version and updates, password and sign-in
  with code, overview of access.
---

# App, phone and account

Kontext runs in the browser and can be installed like an app on any device – on the PC, on
Android and on the iPhone, without an app store. What is described here each person sets up themselves, most
switches under *Settings → Appearance*, and they apply to that one device.

![Kontext on the phone: inbox with tab bar](screenshots/phone-mail.png){ width="260" }

## Start page { #startseite }

Kontext opens with “Start”: one page with what is waiting for you, up to five entries per tile.

- **Today's appointments** with the time and the place, below them invitations that still need your answer. An
  invitation to a series is one entry, at its next open date; your answer covers that date, then the next one shows.
- **New mails** from all your inboxes, and how many came since your last visit on this device. A mail assigned to
  you is only under “Assigned to me”.
- **Tasks:** overdue ones first and in red, then today's and the next ones. You can tick them right here; “Undo”
  brings a task back.
- **Assigned to me:** open mails colleagues have given you in shared mailboxes.
- **Missed calls** of the last three days, with [telephony](telephony.md). Once you have spoken to the number, the
  call disappears.
- **Chat:** unread conversations, first those that mention you.

A click on an entry opens exactly that; the heading of a tile leads to everything in that area. New things appear
without reloading. If one area does not answer, its tile says so and offers “Try again”; the others stay. When
nothing is waiting, the page says “All done” and names your next appointment.

- **Choose the tiles:** the button at the top right shows and hides tiles and sorts them, by dragging or with the
  arrows; per device.
- **Open with mail instead:** under *Settings → Appearance → Open Kontext with*, per device. “Start” stays in the
  bar on the left; `0` leads there.

## Tour on first start { #einfuhrung-beim-ersten-start }

On first start Kontext shows a short tour in four to six steps: where mail,
calendar and chat are, the “New mail” button and – if you have one – a shared mailbox like
info@. Each step highlights the spot it is about: on the PC in the bar on the left, on the phone
in the tab bar at the bottom. “Next” and “Back” page through, “Skip” or Esc end it.

- In a narrow window without a sidebar (between tablet and PC width) the
  steps for “New mail” and the shared mailboxes are missing, because there is nothing to show there.
- It comes once per person and device; so on the phone once more, because Kontext looks different
  there.
- Start again: on the PC in the menu behind the profile picture at the bottom left, on the phone under “More”, in both cases
  “Tour”.

![The tour points to the calendar in the bar](screenshots/tour.png)

## Install as app { #als-app-installieren }

- **On the phone** a card at the top of the mail list offers “Kontext as an app on your phone”. On
  Android, “Install” opens the browser's dialog. On iPhone and iPad, in Safari tap
  “Share”, then “Add to Home Screen”; newer iOS versions only show “Share” after
  a long tap on the address bar or under “•••”.
- **On the PC** under *Settings → Appearance → App on this device* click “Install as app”,
  or choose “Install app” in the browser menu.
- Once installed, Kontext has its own window and icon, the number of unread mails on the icon
  (all inboxes together) and shortcuts for New mail, Calendar and Contacts. You stay
  signed in until you sign out.

### Without a network { #ohne-netz }

The installed app still lets you read. A line at the top says “No connection” and from when the data is. Changes,
writing and attachments need the network; as soon as it is back, everything refreshes by itself. In a browser tab
nothing is kept; there the app only says “No connection”.

- **Readable:** the inbox, the mails you opened in the last seven days, appointments from yesterday to two weeks
  ahead, and contacts.
- **Not kept:** encrypted mails, attachments, chat, tasks, most settings and other folders.
- **The copy is deleted from the device** when you sign out (also after inactivity), after a week without contact to
  the server, and, if you signed in without a second step, from the date on which your company requires one.

## Notifications { #benachrichtigungen }

“Notify me on this device” – in the bell at the top, under *Settings → Appearance* or
through the card in the mail list – reports new mails, chat messages to you
(direct messages, @mentions), new tasks, reminders for tasks and events and
incoming calls, **even when Kontext is fully closed**.

- Under “Notify about new emails from” you can deselect mailboxes, for example info@ for someone who only
  helps out there; this applies to all of the person's devices.
- Once a mail is read or permanently deleted, no matter where, Kontext removes its notification from the
  device as soon as Kontext is open there; unread in the trash, it stays.
- On iPhone and iPad there are notifications only in the installed app.
- If the browser blocks them, allow them for Kontext in the browser's site settings.
- When an event reminds you and whether by notification or mail is set on the event
  ([Reminder per event](calendar-events.md#reminder)).
- The bell itself shows unread mails of the last few days, open invitations and today's events. A click opens one.
- Under “Shares and changes” it also shows what Stalwart reports: “Anna Weber shared a calendar with you”, or “Sandra
  Klein moved ‘Wartung’” (also changed, cancelled) for events someone else changed in a calendar you can see. A click
  opens it and removes the entry from the bell, on all devices. More in the
  [architecture](architecture-notifications.md#benachrichtigungen).
- A click or tap beside the open bell only closes it: what lies there reacts only to the next
  click.

## Switching between apps { #zwischen-apps-wechseln }

- Each app comes back as you left it: the folder and the open mail, the calendar's view and day, the board or
  view in Tasks, the address book and open contact, the conversation in the chat, the open document.
- Click the app you are already in to get to its **start view**: your inbox, today, “My tasks”, all contacts, the
  chat list, the documents' start page. With unsaved changes a document stays open.
- The shortcuts `0` to `6` and the tab bar on the phone do the same. An area picked in
  [Search everything](#alles-durchsuchen) opens in its start view; Documents shows what was open there.
- Search words, an open task or thread, forms and dialogs do not come back. A mail you marked unread is
  still unread when you return to it. Reloading the page or signing out forgets all of it.

## Search everything { #alles-durchsuchen }

One search field for mails, contacts, events, tasks and settings, and for jumping to an area of the app.
Ctrl+K (on the Mac Cmd+K) opens it anywhere, also while you write. The magnifying glass at the bottom of the
bar on the left does the same; on the phone it is above the mail list and in every area under “More”.

- Results are grouped by kind, up to five of each. If there are more, “All results in “Mail”” (or Contacts, Calendar,
  Tasks) goes on in that area's own search.
- ↑ and ↓ choose, Enter opens the mail, contact, event, task or setting, Esc closes the search and brings you
  back to where you were.
- It finds what the search of each area finds, with the same rights: contacts by name, company, address and phone
  number, events of the calendars you have shown, tasks also by their notes and checklist. For mails the
  search operators ([Mail](mail-organize.md#search)) work, too; trash and spam are left out. Mails, contacts, events and tasks need
  two letters.
- Settings are found by the name of their page or of a card on it, for example “Passkeys”. You only see
  those you can open; company settings appear only for company admins.
- Encrypted mails are not opened for the search. Chat messages have their own search in the chat.
- If one part does not answer, the others still show their results, and a line says what is missing.
- While a dialog or a menu is open, Ctrl+K rests. Inside an open document of [Documents](documents.md) the key
  belongs to the document.

## On the phone { #am-handy }

- Each view is a screen of its own; at the bottom is the **tab bar** with four apps and
  “More”, at first Start, Mail, Calendar and Chat. Under *Settings → Appearance →
  Tab bar on phone* you choose an app per slot; all others are under “More”.
  “Reset” restores the bar to how it was at first.
- A number on the app in the tab bar shows where a notification belongs: unread
  mails (the same number as “All inboxes” and on the app icon), invitations for the next two
  weeks waiting for a reply, newly assigned tasks and unread chat messages. If the app is under “More”, “More” carries
  the number. On the PC the same numbers are on the bar on the left.
- In the mail list and in Contacts, everything above the list scrolls away with it, so more of it fits on the
  screen: title, search and filters, in Mail also the folder button, “Search everything” and “New mail”. At the
  very top they are back. While you are selecting, the bar with the actions stays at the top.
- “Back” and swiping from the edge go back to where you came from, for example from the conversation to the
  list.
- **Room for the finger:** On phones, tablets and other touch devices, buttons, fields and rows in lists are at least
  44 pixels high. A button drawn smaller also reacts to a tap just beside it. With a mouse everything keeps its size.
- **Pulling down to refresh:** At the top of the mail list, pull down until the round arrow stands out and let go: the
  list loads again and, where “Fetch now” is shown, your other mailboxes are fetched too. A short pull does nothing.
  New mail also arrives without it.
- **Swiping mails:** In the mail list, swiping a mail to the left archives it, to the right
  marks it read or unread. What each direction does (Archive, Delete, Read /
  unread, Flag or Nothing) is set under *Settings → Appearance → Swiping in the
  mail list*, per device. It only counts from about a third of the width; shorter, the
  row snaps back. An unread row shown as a conversation is marked read with all its
  unread mails. If a long press has selected the mail, the finger no longer swipes
  after that.

    ![Swiping a mail to the left on the phone: “Archivieren” (Archive) underneath](screenshots/phone-swipe.png){ width="260" }

- **Sharing to Kontext:** Kontext appears in the share menu of other apps. Kontext first shows shared photos, files,
  texts and links; “Use in new mail” opens a new mail with
  them as attachments.

## Appearance { #darstellung }

- **Open Kontext with:** “Start” or “Mail”, per device (see [Start page](#startseite)).
- **Color theme:** “Same as device”, “Light” or “Dark”, per device.
- **Language:** “Same as device” (the browser's language), “Deutsch” or “English”, per device;
  when you switch, Kontext reloads. Dates, times and numbers follow the language (English with
  day before month and 24-hour clock).
- **Mail:** “Group emails into conversations” and how long “Undo send” holds a
  mail back, and whether Kontext asks before sending without a subject or text; per device
  (see [Send a mail](mail-sending.md#checks)).
- **Conversation when reading:** “Cards” (every mail of the conversation, the default) or “Single
  email” (the others as lines above and below it), and for the cards whether the newest or the
  oldest is on top; per device.
- **Swiping in the mail list:** what swiping left and right does on the phone
  (see [On the phone](#am-handy)).
- **Keyboard shortcuts** are at the bottom of the same page; on the PC `?` shows them everywhere.

## Right-click menus { #rechtsklick }

Many lists have their own menu on right-click, also with the context-menu key or Shift+F10. **Shift+right-click**
shows the browser's own menu instead.

## Undo { #ruckgangig }

Some steps can be taken back: moving, archiving, deleting or snoozing a mail, sending, ticking off a task
in the calendar or from its right-click menu, deleting an appointment, removing the signature while writing.
The message at the bottom then offers “Undo”. On the PC, `z` or Ctrl+Z (on the Mac Cmd+Z) does the same, in
every area of the app, even if you have moved on to another one:

- It takes back what the message offers. With several messages, the newest comes first and the next press takes
  the one before. When the message is gone, there is nothing left to take back.
- In a text field, the keys belong to the field. On a select field, `z` jumps to an entry, and only Ctrl+Z takes
  back. While a dialog, a menu or a list of choices is open, both rest.
- The message stays for 10 seconds, and as long as the mouse is on it or the focus is in it. After sending, it
  stays exactly as long as you set under “Undo send”, because the mail then leaves.
- Other buttons, such as “Unsend” after “Schedule send”, have no key.

## Use as email app { #als-mailprogramm-verwenden }

A click on an email address on a web page (`mailto:`) then opens a new mail in
Kontext. The installed app registers for this through its manifest; in the browser, under *Settings →
Appearance → App on this device* click “Use as email app”, then the browser asks whether
Kontext should open email links. The button only appears in browsers that support this.

## Version and updates { #version-und-updates }

*Settings → About Kontext* shows which version runs on the device, which on the Kontext server and whether Stalwart
runs as Community or Enterprise; plus website, source code and license. If a newer one is already running on the
server, a notice appears below.

The version is also shown small, as “Kontext” and its number, at the bottom of the account menu (desktop: the picture
at the bottom of the bar on the left, phone: “More”); a click on it leads to *About Kontext*.

A new version announces itself with “A new version of Kontext is available.” and only takes over after “Reload” – that
way a mail you have started is not lost. If all windows are closed, the new one starts the next time you open it
anyway. Server updates are installed by the operator ([Installation, updates](installation-updates.md#6-updates)).

## Profile, password and sign-in with code { #profil-passwort-und-anmeldung-mit-code }

- **Profile** (*Settings → Profile*): name and photo. Colleagues see the photo in chat, on
  calls, on tasks and next to the mails.
- **Change password** under *Settings → Password and security*: with the current password and
  the new one twice. It applies to Kontext, phones and mail programs.
- **Sign-in with code** on the same page: in addition to the password, Kontext asks for a
  code from an authenticator app (e.g. Google Authenticator, Microsoft Authenticator,
  1Password). “Set up”, scan the QR code with the app (or enter the key by
  hand), enter the code shown and the password, “Turn on”. To turn it off
  you need the password and a current code. The page shows at a glance whether it is on.
- **Passkeys** on the same page: sign in with fingerprint, face or the device PIN, without a password.
    - **Set up:** “Add a passkey”, give it a name (for example “MacBook”), enter the password (and code), “Create
      passkey” and confirm the passkey in the browser's or phone's dialog.
    - **Sign in:** “Sign in with a passkey” on the sign-in page, without an email address and without a code.
    - **Manage:** each passkey can be renamed and deleted; deleting signs out all sessions. The mail server stores
      the passkeys next to the password.
    - Mail programs and phones keep signing in with a password or app password.
      [More](architecture-sign-in.md#passkeys)
- **Mail programs and phones** on the same page: an app password for each device that signs in directly at the mail
  server, such as Outlook, Apple Mail or Thunderbird. “Add app password”, give it a name, “Create app password”, and enter it there instead
  of your password; it is shown only once. You need one with sign-in with code, and if your company requires a second
  step. If the program is already set up, only replace the password there. If a device is lost, revoke only its app password.
- **If your company requires a second step** ([Company admin](company.md#zweite-stufe-pflicht)), a notice across the
  top names the date and leads to the page where you set up a code or a passkey. From that date, Kontext shows only
  this page until you have signed in with one of them, and your password no longer works in mail programs until then:
  create an app password for them before that date. AI agents and app passwords marked “Created
  without a second step” have to be created again.
- **Access** (*Settings → Access*): who and what accesses your account, in one place.
  [More](architecture-sessions.md#zugange)
    - **Signed-in browsers** (“Firefox on Windows”, “Safari on iPhone”) with “signed in”, “last active” and IP
      address; your own is marked as “This device”.
    - **Sign out:** each other one individually, or all others at once – for example after a lost phone. If you use
      [Documents](documents.md), either also signs you out there everywhere, including in this browser; “Sign out all
      others” does so even if only this browser is listed.
    - Also listed, each with a way to where you manage them: other programs that signed in directly with the mail
      server via OAuth (“Revoke access”), the app passwords for mail programs and for tasks, the AI agents and the
      further mailboxes.
- **Lost the phone with the authenticator app or a passkey:** The company admin resets the second step
  (*Settings → Company → Employees*). That removes the code and all passkeys and signs you out of Kontext
  everywhere, including on the lost phone; AI agents and app passwords from Kontext stop working. After that you
  sign in with the password only and set up the code or a passkey anew. Change the password too if it was saved
  on the phone ([what else keeps working](company.md#zweite-stufe-zurucksetzen)).
- Over CalDAV, tasks are available to mail programs and phones as task lists ([Tasks](tasks.md)).
- **Outlook and phone apps via Exchange (Beta):** If Exchange is turned on in the company admin
  (*Settings → Company → Email security*), *Settings →
  Sync* shows the instructions for Outlook (Windows and Mac), iPhone/iPad (ActiveSync) and
  Android. Mail, calendar and contacts then sync directly with push; with sign-in with code
  turned on, this needs an app password from *Settings → Password and security → Mail programs and phones*
  (those under *Tasks in other apps* only apply to tasks over CalDAV).
