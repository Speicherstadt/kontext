---
title: "Start page, notifications, shortcuts"
description: >-
  How Kontext builds the start page, notifies with bell, badges and Web Push, and handles appearance
  and keyboard shortcuts.
---

# Notifications, start page and shortcuts

The start page, the bell, badges and push messages, appearance and keyboard shortcuts.

## Start page { #startseite }

`/start` (`src/features/start/`) shows what other parts of the app already hold: new mails, appointments and
invitations from the feed of the bell (`useNotificationFeed`), tasks, chats and calls from their own queries, and
so also their live updates.

Only one thing is asked for in addition: the first five mails assigned to me per shared
mailbox (`assigned.ts`), with the condition of the folder “All assigned to me”, and not when that tile is hidden.
What a tile shows is worked out in `src/lib/start-day.ts` (pure functions with the time passed in), choice and order
in `src/lib/start-tiles.ts`.

- **What the feed limits, the tile limits too:** new mails go back three days and up to 20 per inbox; then the tile
  says “20+”.
- **No doubles:** an unread mail assigned to me leaves “New mails”, but only while “Assigned to me” is shown and has
  answered; otherwise it would be nowhere.
- **Errors per tile:** every source has its own state (`SourceState`). Whoever does not answer gets a note and
  “Try again” in that tile only. Telephony is the exception: without an answer nobody knows whether there is any, so
  its tile stays away, even if it was there last time. “All done” under the date only appears once every source not
  hidden has answered with nothing; the tiles stay.
- **Encrypted mails** show the lock and the subject the mail list shows, no preview; nothing is decrypted for the page.
- **One column at every width,** at most 1040 px: resizing the window never moves a tile. A row is one piece of DOM
  (`tile-row.tsx`), two lines on the phone and one from 768 px, where CSS shows more of what is already loaded: a mail's
  preview and attachment sign, from 1024 px an event's attendees. The rows of tasks are those of the tasks app.
- **Nothing jumps while loading:** a tile that still loads takes the room of the rows it had last time
  (`kontext.start.rows`; on the first visit a guess), and so does the picture before the first load. Telephony and
  “Assigned to me”, which not everyone has, keep their place if they were there last time.
- **Storage:** choice, order (`kontext.start.tiles`), the tiles' sizes and the last visit (`kontext.start.visit`, with
  the account it belongs to) are in the browser, like the tab bar. Unknown tiles drop out, new ones are added at the end.

`/` leads to Start or Mail (`kontext.openwith`, `src/components/shell/open-with.ts`); the installed app starts at
`/`. Links, the way back after signing in and notifications name their target and are not affected. The picture
before the first load (`src/shell/start-screen.tsx`) follows the same choice.

## Notifications { #benachrichtigungen }

### The bell { #glocke }

The bell in the sidebar (`src/features/notifications/`) shows what follows from the state on the server:
unread mail from the last three days in all inboxes (your own and shared ones), invitations in your own
calendar that are still waiting for an answer (the same check as in the calendar, `isInvitation`), and the
rest of today's events. An event the organizer canceled is in neither list.

Push keeps the bell up to date like any other view; if you read a mail on your phone, you see it disappear here.
Nothing is stored on the server: the dot on the bell appears for mail that arrived after you last opened it and for
invitations that were not there yet back then – the browser remembers both.

On top of that comes what Stalwart itself reports, under “Shares and changes”
(`src/features/notifications/notices.ts`, rules in `src/lib/stalwart-notices.ts`):

- **Shares** (`ShareNotification`, RFC 9670): if someone shares a calendar or an address book with you or
  takes the share back, Stalwart creates an entry in that person's account
  (`crates/common/src/storage/index/build.rs`) and keeps it for 30 days
  (`expungeShareNotifyAfter`). The bell only shows whether you may now read the content or no longer may
  (`mayReadItems`, for address books `mayRead`). Left out are the free/busy times the Kontext server shares
  with every colleague (`server/company/availability.ts`), other changed rights, and mail folders – a deputy
  would get one entry per folder.
- **Changed events** (`CalendarEventNotification`, draft-ietf-jmap-calendars): if someone else changes an event in a
  calendar you can see – for example in info@'s calendar – or a change comes from an organizer, the entry is in the
  calendar's account; everyone except the person who made the change can see it (`can_view` in
  `crates/groupware/src/calendar/notification/mod.rs`).
    - **Shown:** moves (start, duration, recurrence), cancellations (deleted or `status: cancelled`) and other
      changes. New events are already listed under “Invitations”, and replies from attendees come as mail.
    - **Moved to another calendar:** Stalwart 1.4.0 reports this as `destroyed` in the old calendar and `created` in the
      new one (`refiled` in `crates/groupware/src/calendar/notification/change.rs`). For deleted events Kontext
      therefore asks for these entries and whether the event still exists (`withoutRefilings`). A deletion counts as
      “cancelled” only if the person no longer sees the event; what else changed along with the calendar is shown as
      such, a new time as “moved”.
    - **Left out:** changes to invitation and draft settings alone (such as `hideAttendees`). Stalwart only reports
      calendars shared by colleagues with `isSubscribed`, which Kontext does not set. Also left out is what the Kontext
      server writes into subscribed calendars (`server/subscriptions/`): with its key, the change is made by the account
      `kontext-server@…`, in development by the admin without an address.
    - **Limit:** for each account, the bell shows the 50 newest changes. Kontext fetches the 200 newest entries, since
      moves between calendars only drop out afterwards, and leaves out new events (`CalendarEventNotification/query`):
      those stay unread for 30 days (`expungeSchedulingInboxAfter`), in a busy info@ calendar more than a `…/get`
      without ids answers (500, `maxGetResults`).

A click opens the calendar or contacts and deletes the entry with `…/set` `destroy`, for an event together with its
older entries that the bell does not show (`clearedWith`); Stalwart then hides it only for you, on all devices. Both
kinds live under their account's key, so push keeps them up to date like mail; new ones count toward the dot on the
bell.

### Badges { #abzeichen }

There is no bell on the phone. So that you know where the new thing is after a push notification, the apps in the
tab bar (and on the PC in the sidebar) carry a number from the same state (`app-badges.ts`, `appBadges` in
`src/lib/notifications.ts`):

- **Mail:** all unread mail in the inboxes (your own and shared ones), the same number as “All inboxes” in the sidebar
  and on the app icon – so the sidebar leads to the mailbox where it is.
- **Calendar:** invitations without an answer whose event is within the next 14 days (ones further away would
  otherwise pile up into a number nobody pays attention to).
- **Tasks:** those assigned to me that I have not seen yet.
- **Chat:** the unread messages.

Reading, replying or opening the tasks makes the number go away; tasks count as seen as soon as you open the app or
the bell (`kontext.notifications.seen` in the browser). If an app sits under “More”, “More” adds up its numbers.

### Registering a device { #geraet-anmelden }

“Notify me on this device” (in the bell and under Settings → Appearance) asks the browser for permission and
registers the device for **Web Push**. The app checks via the Permissions API whether the permission still
exists; if you revoke it in the browser, the switch turns off.

A card at the top of the mail list offers both, only one at a time
(`src/features/notifications/device-offer.tsx`, rules in `offer.ts`):

1. **Install as app**, on the phone, as long as Kontext is not installed. On Android (Chromium), “Install” opens the
   browser's dialog (`beforeinstallprompt`); declining there counts as “Later”. Safari on iPhone and iPad has no such
   button, so the card shows the steps ([Install as app](app.md#als-app-installieren)). There is no such card on a
   computer; installing is in the settings there.
2. **Notifications**, on every device where the switch has never been set. Only its “Turn on” button asks the
   browser – Safari and Firefox only ask after a tap anyway, and if you decline in the browser's dialog, the page
   cannot ask again. On iPhone and iPad it only appears in the installed app, which has its own storage.

“Later” hides a card (then the next one comes); a week later it comes back one last time (“No, thanks”). This is
remembered in the browser, per device.

### Web Push { #web-push }

- **When the app is closed:** new mail in all inboxes, chat messages to you (direct messages, @mentions, not from
  muted channels) and incoming [calls](architecture-calls.md#anrufe) arrive as push, even when Kontext is fully closed.
    - The push is sent by the Kontext server (`server/push/`) with its VAPID key (RFC 8292, generated on first start
      and stored sealed in the database) and end-to-end encrypted for that one device (RFC 8291) – the push service of
      Google, Apple, Mozilla or Microsoft does not see the content.
    - For mail, the server listens to Stalwart's JMAP event stream, per person with the token of their most recent
      session. (Stalwart could send push itself, but a browser has only one sender key, and that is already the
      chat's.)
- **Right away or not at all:** every push goes out with `Urgency: high` (RFC 8030 §5.3). With “normal”,
  Android holds it back while the phone is asleep and delivers it hours later. A new mail is valid at the
  push service for only one hour (`TTL`), other pushes for 24 hours. If it does not reach the device by then,
  it expires instead of reminding you hours later of a mail you read elsewhere long ago.
- **Which mailboxes:** under the switch you can deselect mailboxes (for example info@ for someone who only
  helps out there); this applies to all of the person's devices (`push_mailboxes_off`).
- **Where to:** only to the browsers' push services (no arbitrary address – the server should not be able to
  be pointed inward). A device's registration belongs to its session: if you sign out, you get no more pushes
  there; the next time the device is opened, it registers again.
- **In front:** if Kontext is open and in front, the service worker shows nothing; the app shows it itself.
  Mail and chat carry the same `tag` as the open app's notifications, so nothing appears twice.
- **Read:** on opening, and whenever the unread mail changes, the app asks Stalwart about the notifications
  of individual mails on the device (`getNotifications`) (`Email/get` with `keywords`). If a mail has been
  read or is gone (`notFound`), it closes its notification
  (`src/features/notifications/read-mail-notices.ts`). The summary “4 neue Mails” (4 new mails) stays.
- **iPhone and iPad:** Web Push is only available there for the installed app (“Add to Home Screen”).
- **Event reminders** also arrive as push when the app is closed, if the event reminds by notification; see
  [Event reminders](architecture-calendar.md#erinnerungen-an-termine).

## Appearance and keyboard shortcuts { #darstellung-und-tastaturkurzel }

Light or dark is a class on `<html>`: `public/theme.js` sets it before the first paint from the
choice in the settings (stored per device in the browser) or from the device's setting; as a
separate file so that the Content Security Policy does not have to allow inline scripts.

The sidebar next to the app bar has the same width in mail, calendar, tasks, chat and settings
(`w-sidebar`, 236 px, in `src/styles.css`), so that nothing jumps when switching between the
modules. Contacts has no sidebar: the column there is the contact list, always 320 px
wide – the default of the mail list below `xl`.

The look sticks to a few steps for font sizes, colors, icons, dimensions and motion, checked by
`src/design-rules.test.ts`. The rules are in
[DESIGN.md](https://github.com/Speicherstadt/kontext/blob/main/DESIGN.md).

### Tab bar on the phone { #tab-leiste }

The defaults and the setting are described under [On the phone](app.md#am-handy). Choosing an app that already has a
slot swaps the two. Only apps you have are offered (Documents with Schreibzeug, Phone with a phone box and
permission). The choice is stored in the browser (`kontext.tabbar`); an app that no longer exists drops out, and the
slots fill up with the default (`src/lib/tab-bar.ts`).

### Tour on first start { #einfuehrung }

The introduction on first start (`src/features/tour/`) is a dialog of its own without a library: Radix Dialog
(already in the project) keeps focus in the card and ends it with Esc; a darkened frame with a cutout highlights the
spot.

- **Steps:** which ones per screen (bar on a PC, tab bar on a phone with “More” as a fallback, shared mailboxes only
  for those who have them, “New mail” and shared mailboxes on a PC only with the sidebar from `lg`; for these two it
  opens the mail), the paging and where the card sits next to its target are pure functions in `src/lib/tour.ts`.
- **Targets** carry `data-tour` (bar, tab bar, “New mail”, the first shared mailbox); if none is visible or the card
  fits nowhere next to it, it sits in the middle.
- **“Seen”** is stored in the browser (`kontext.tour.seen`, the addresses of those who have seen it), so per person
  and device: the server has no storage for personal settings, a table plus migration is not worth it for one flag,
  and on a phone the introduction points to different places than on a PC.
- The e2e tests mark it as seen in `login()` (`e2e/helpers.ts`), except with `{ tour: true }`.

### Keyboard shortcuts { #kuerzel }

Keyboard shortcuts are single keys as in Gmail (and Ctrl+K,
[Searching everything](architecture-rules-search.md#suche-ueber-alles)) and are listed in `src/lib/shortcuts.ts`; the
help (`?` or the keyboard icon at the bottom of the bar) and the settings show the same list.

- While an input field or a dialog has focus, no key does anything.
- A checkbox counts as an input field, except for the keys of the calendar, of the contacts (not while editing), of
  the app bar and for `/`, `j` and `k` in the mail list (`onCheckbox` in `src/components/use-shortcuts.ts`): closing
  the context menu of a calendar or a task leaves the focus on its checkbox.
- The same goes for Esc in mail and contacts: after a [link's target](architecture-mail-checks.md#zielzeile), if one
  shows, it first clears the selection; the open mail closes only with the next
  press (`last`), not while the key is held.

`z` and Ctrl+Z belong to the notices, not to a page: `ToastProvider` (`src/components/ui/toast.tsx`) sits above
the router, so they work in every area, and only while a notice offers it.

- `toast.show(text, "info", { undo })` is for an action to be taken back: it brings the button, the keys, the hint
  for screen readers and the error message.
- `action` is for any other button and gets no key.
- `onGone` runs when the notice has expired or made room for newer ones, so that something can wait for it.