---
title: "Kontext app on PC and phone"
description: >-
  Install Kontext without an app store, use it on the phone, set light or dark, undo mistakes and
  see which version you run.
---

# App and phone

Kontext runs in the browser and can be installed like an app on any device – PC, Android and iPhone, without an app store.

Each person sets this up themselves, mostly under *Settings → Appearance*, for that one device.

Also: [Notifications](app-notifications.md) · [Password, passkeys and app passwords](app-account.md) · [Start page and search](app-start.md)

Jump to: [Install](#als-app-installieren) · [On the phone](#am-handy) · [Appearance](#darstellung) · [Undo](#ruckgangig)

![Kontext on the phone: inbox with tab bar](screenshots/phone-mail.png){ width="260" }

## Install as app { #als-app-installieren }

- **On the phone** a card at the top of the mail list offers “Kontext as an app on your phone”.
- **Android:** “Install” opens the browser's dialog.
- **iPhone and iPad:** in Safari tap “Share”, then “Add to Home Screen”. Newer iOS versions only show “Share” after a long tap on the address bar or under “•••”.
- **PC:** under *Settings → Appearance → App on this device* click “Install as app”, or choose “Install app” in the browser menu.

Several Kontext servers on one device? Each can have [its own name and icon color](company-texts.md#app-name).

Once installed, Kontext has its own window and icon, the number of unread mails on the icon (all inboxes together) and shortcuts for New mail, Calendar and Contacts. You stay signed in until you sign out.

### Without a network { #ohne-netz }

The installed app still lets you read. A line at the top says “No connection” and from when the data is. In a browser tab nothing is kept; there the app only says “No connection”.

- **Needs the network:** changes, writing and attachments. As soon as it is back, everything refreshes by itself.
- **Readable:** the inbox, mails opened in the last seven days, appointments from yesterday to two weeks ahead, and contacts.
- **Not kept:** content of encrypted mails, attachments, chat, tasks, most settings and other folders.
- **The copy is deleted from the device** when you sign out (also after inactivity) and after a week without contact to the server.
- **Also deleted,** if you signed in without a second step, from the date on which your company requires one.

## On the phone { #am-handy }

Each view is a screen of its own. “Back” and swiping from the edge go back to where you came from, for example from the conversation to the list.

### Tab bar { #tab-bar }

At the bottom is the **tab bar** with four apps and “More”, at first Start, Mail, Calendar and Chat.

- **Your choice:** under *Settings → Appearance → Tab bar on phone* choose an app per slot; all others are under “More”. “Reset” restores the first bar.
- **Numbers** show where a notification belongs: unread mails (as in “All inboxes” and on the app icon), invitations of the next two weeks without reply, newly assigned tasks, unread chat messages.
- **Under “More”:** if the app is there, “More” carries the number. On the PC the same numbers are on the bar on the left.

### Lists and fingers { #lists }

- **More room:** in the mail list and in Contacts, everything above the list scrolls away with it: title, search and filters, in Mail also the folder button, “Search everything” and “New mail”.
- **Back again** at the very top. While you are selecting, the bar with the actions stays at the top.
- **Room for the finger:** on phones, tablets and other touch devices, buttons, fields and list rows are at least 44 pixels high. A button drawn smaller also reacts just beside it.
- **With a mouse** everything keeps its size.
- **Pull down to refresh:** at the top of the mail list, pull until the round arrow stands out, then let go. A short pull does nothing; new mail arrives without it too.
- **What it loads:** the list and, where “Fetch now” is shown, your other mailboxes.

### Swiping mails { #swiping }

Swiping a mail to the left archives it, to the right marks it read or unread.

- **Change it** under *Settings → Appearance → Swiping in the mail list*, per device: Archive, Delete, Read / unread, Flag or Nothing.
- **A third of the width** is needed; shorter, the row snaps back.
- **Conversations:** an unread row shown as a conversation is marked read with all its unread mails.
- **After a long press** has selected the mail, the finger no longer swipes.

![Swiping a mail to the left on the phone: “Archivieren” (Archive) underneath](screenshots/phone-swipe.png){ width="260" }

### Share to Kontext { #share-to }

Kontext appears in the share menu of other apps. It first shows shared photos, files, texts and links; “Use in new mail” opens a new mail with them as attachments.

## Appearance { #darstellung }

Under *Settings → Appearance*, each per device.

| Setting | Choices |
| --- | --- |
| Open Kontext with | “Start” or “Mail” ([Start page](app-start.md#startseite)) |
| Color theme | “Same as device”, “Light” or “Dark” |
| Language | “Same as device” (the browser's language), “Deutsch” or “English” |
| Mail | “Group emails into conversations”, how long “Undo send” holds, asking before [sending without subject or text](mail-sending.md#checks) |
| Conversation when reading | “Cards” (every mail, the default) or “Single email” (others as lines); for cards, newest or oldest on top |
| Swiping in the mail list | what left and right do on the phone ([Swiping](#swiping)) |
| Keyboard shortcuts | at the bottom of the page; on the PC `?` shows them everywhere |

When you switch the language, Kontext reloads. Dates, times and numbers follow it (English with day before month and 24-hour clock).

## Right-click menus { #rechtsklick }

Many lists have their own menu on right-click, also with the context-menu key or Shift+F10. **Shift+right-click** shows the browser's own menu instead.

## Undo { #ruckgangig }

The message at the bottom offers “Undo” after these steps:

- **Mail:** moving, archiving, deleting, snoozing and sending.
- **Tasks:** ticking one off in the calendar or from its right-click menu.
- **Calendar:** deleting an appointment.
- **Writing:** removing the signature.

On the PC, `z` or Ctrl+Z (Mac: Cmd+Z) does the same, in every area of the app, even if you have moved on to another one.

- **What it takes back:** what the message offers. With several messages, the newest comes first and the next press takes the one before.
- **Too late:** when the message is gone, there is nothing left to take back.
- **In a text field** the keys belong to the field. On a select field, `z` jumps to an entry, and only Ctrl+Z undoes.
- **Both rest** while a dialog, a menu or a list of choices is open.
- **How long:** the message stays 10 seconds, and while the mouse is on it or the focus in it.
- **After sending** it stays exactly as long as set under “Undo send”, because the mail then leaves.
- **No key** for other buttons, such as “Unsend” after “Schedule send”.

## Use as email app { #als-mailprogramm-verwenden }

A click on an email address on a web page (`mailto:`) then opens a new mail in Kontext.

- **Installed app:** it registers for this through its manifest.
- **In the browser:** under *Settings → Appearance → App on this device* click “Use as email app”; the browser asks whether Kontext should open email links. The button only appears where the browser supports it.

## Tour on first start { #einfuhrung-beim-ersten-start }

On first start a short tour in four to six steps shows where mail, calendar and chat are, the “New mail” button and, if you have one, a shared mailbox like info@.

- **Where:** each step highlights its spot, on the PC in the bar on the left, on the phone in the tab bar.
- **Keys:** “Next” and “Back” page through, “Skip” or Esc end it.
- **Narrow window** without a sidebar (between tablet and PC width): the steps for “New mail” and shared mailboxes are missing.
- **Once per person and device,** so on the phone once more.
- **Start again:** on the PC in the menu behind your picture at the bottom left, on the phone under “More”: “Tour”.

![The tour points to the calendar in the bar](screenshots/tour.png)

## Version and updates { #version-und-updates }

*Settings → About Kontext* shows the version on the device and on the server, whether Stalwart runs as Community or Enterprise, website, source code and licence.

- **Short version:** also at the bottom of the account menu (desktop: your picture, phone: “More”); a click leads to *About Kontext*.
- **A new version** announces itself with “A new version of Kontext is available.” and only takes over after “Reload”, so a started mail is not lost.
- **All windows closed:** the new one starts the next time you open it anyway.
- **Newer on the server:** a notice appears on the About page. Server updates are installed by the operator ([Installation, updates](installation-updates.md#6-updates)).
