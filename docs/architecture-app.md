---
description: >-
  How the installable app (PWA), the start page, notifications, appearance and keyboard shortcuts work.
---

# App and notifications

## App (PWA) { #app-pwa }

Kontext can be installed as an app (Chrome, Edge, Safari, Android, iPhone): its own window,
icon, shortcuts (New mail, Calendar, Contacts). Built with `vite-plugin-pwa` and Workbox;
the manifest is in `vite.config.ts`, the service worker in `src/sw/service-worker.ts`.

### Updates { #updates }

- **Updates arrive reliably.** The server always delivers `service-worker.js`, `index.html` and the
  manifest with `cache-control: no-cache`, and the building blocks under `/assets/` with a hash in the name
  as permanent. Every build is a new worker with a new list of the files and their hashes;
  Workbox only loads what changed and clears out the old cache (`cleanupOutdatedCaches`). The app
  checks for a new version every hour and every time it comes back to the foreground
  (`src/pwa/pwa-status.tsx`).
- **Reload on request.** A new version waits and announces itself with “A new version of Kontext is available. –
  Reload”; it only takes over after the click, so a mail you have started is not lost.
    - Before reloading, the click saves every open mail as a draft (`flushDrafts`, as on sign-out after inactivity);
      if that fails, the page reloads anyway.
    - Other open tabs, which the new worker also reloads, save their open mails beforehand in the same way
      (`onNeedReload`).
    - After the click the page always reloads – even a tab that was loaded with Ctrl+Shift+R past the service worker,
      or when another tab has already taken over the new version (`src/pwa/activate-update.ts`).
    - If all windows are closed, the new one starts on the next open anyway.
- **Which version is running:** *Settings → About Kontext* shows the
  version of the loaded app (from `package.json` at build time). The server reports
  its own at `/api/version` (without sign-in like `/healthz`; the app's public files
  give it away anyway). If the two differ – the server is already running a new one, the device
  still has the old one in the service worker –, the server's version is shown below, and the app checks immediately
  for the new one, so that “Reload” appears right away (`src/features/settings/about-section.tsx`).

### Offline and cache { #cache }

- **What is cached:** only the app itself (HTML, scripts, styles, fonts, icons). Mail,
  calendar and sign-in (`/jmap`, `/api`) never go through the service worker's cache. What the installed
  app keeps for reading is in IndexedDB, see the next point; a browser tab keeps nothing.
- **A page that cannot be drawn or loaded** gives way to a note with “To the overview” (the same page without the
  open mail or event) and “Reload” (`src/shell/page-error.tsx`, the router's `defaultErrorComponent`); the sidebar
  and the phone's tab bar stay. The error itself is only in the browser console, because it can quote content.

### Reading without a network { #ohne-netz }

Installed app only (`isInstalled` in `src/pwa/install.ts`; #421).

**What is kept:** selected answers from the query cache, by an allowlist of query keys (`src/lib/offline-copy.ts`).
A new query is not kept unless it is added there.

- The session, folders, address books and calendars.
- The first page (50 rows) of the inboxes and opened mails with their conversation.
- Events from yesterday to two weeks ahead (`calendar/device-events.ts`) and contacts without photos.
- An encrypted mail is never kept, only its row in the list as the server sends it.
- Limits: 100 opened mails, 7 days, 500,000 characters per mail, 25 million in total.

**Whose copy:** it belongs to one session id (`src/auth/device-copy.ts`) and is started only after the server
confirmed that session. Every write checks this in the same IndexedDB transaction (`src/lib/offline-store.ts`), so a
second window cannot write back what sign-out deleted.

**When it is deleted:**

- A 401, sign-out, the inactivity limit, another account and any read or write error delete it.
- If deleting no longer finishes, the copy is already unreadable and the next start, also in a browser tab, deletes
  it.
- A missing network or a 5xx deletes nothing.
- Accounts, folders, calendars and address books no longer shared take their content with them as soon as the
  server's new list arrives.
- **Required second step:** the copy ends with the lock. The answer `second-step-required` (403 or 503) deletes it
  before the app goes to `/second-step`. The deadline is part of the copy, so a session without a second step also
  cannot be read past it without a network. A deadline set after the last contact is not known there.

**Starting:** if the server does not answer within five seconds, the app opens from the copy
(`src/offline/device.ts`); without a copy it keeps waiting for the server. The inactivity limit is part of the copy;
if it has passed, the app signs out instead, and the server learns of it on the next start with a network.

**While reading:**

- Requests and mutations are refused at once (`src/offline/connection.ts`, `mutationCache` in `src/main.tsx`), so no
  view shows a change that did not happen.
- The app asks for the session every 15 seconds and on the browser's `online` event; then it reloads the session first
  and invalidates every query.
- `navigator.storage.persist()` asks the browser not to clear the copy.

### Load size { #ladegroesse }

- **Small over mobile data.** The first load needs about 150 kB of script (Brotli); each page loads its part only
  when it is needed.
    - Large libraries only come with their task: OpenPGP.js and node-forge with an encrypted or signed mail, tiptap
      with writing, LiveKit with a call, pdf.js with a PDF preview. That's why none of them is imported statically in
      code the lists need (`src/lib/fingerprint.ts` instead of `server/pgp/keys.ts`), and the texts only as `m.name`
      (`src/messages-usage.test.ts`): a computed `m[…]` would have brought all texts into every page.
    - Everything needed offline is precached; LiveKit, node-forge, pdf.js and the font cuts for Cyrillic and
      Vietnamese are not (they sit in the browser cache after first use).
- **Brotli.** `bun run build` puts a `.br` and a `.gz` next to every text file
  (`dev/precompress.ts`); the server serves the one the browser accepts (`precompressed` in
  `server/wiring/static.ts`), Caddy passes it through unchanged. Caddy itself cannot do Brotli and
  Safari cannot do zstd; Caddy compresses JMAP responses with zstd or gzip as before.

### Integration with the device { #geraeteintegration }

- **As the mail program:** `mailto:` links open a new mail in Kontext – in the installed
  app via the manifest (`protocol_handlers`), in the browser via *Settings → Appearance →
  Use as email app* (`registerProtocolHandler`). `/compose?mailto=…` parses recipients,
  Cc, subject and body (`src/lib/mailto.ts`, RFC 6068).
- **Sharing to Kontext:** on the phone, Kontext appears in other apps' share menu (Web Share
  Target). The service worker accepts photos, files, texts and links, stores them briefly in a
  cache of its own and shows them first: only “Use in new mail” opens a new mail
  with them, the files are then already attachments (`shared-offer.tsx`). Because any page can send a
  form there; one with a foreign referrer goes straight to the inbox, without a
  referrer the confirmation step stops it.
- **Notifications** go through the service worker (`showNotification`), because installed apps
  on Android are only allowed to do it that way; a click opens the mail or the event, even with the window
  closed. With the app fully closed they arrive as Web Push from the Kontext server, see
  [Notifications](#benachrichtigungen).
- **Unread count on the app icon** (Badging API) as the sum of all inboxes.
- **App icon:** a folded paper plane, drawn once in `dev/icons.ts` and written with
  `bun run icons` in all sizes to `public/` (favicon, manifest, Apple, maskable).
  In the maskable icon the plane is smaller: Android only shows its inner circle
  (72 of 108 dp), some home screens add a ring on top, and the tip should not touch
  the edge there.

  The small notification icon (`badge-96.png`) is a white plane on
  transparency: Android draws it in the status bar and notification only from the alpha channel,
  so an opaque image would become a white square there.

### Languages { #sprachen }

German (`messages/de.json`, the base language) and English (`messages/en.json`),
via Paraglide's `m.*`. The language is fixed once per page load: the one chosen in settings
(`kontext.language` in localStorage, a custom Paraglide strategy in
`src/lib/locale.ts`, because Paraglide's localStorage strategy stores the detected language right
away and “Same as device” could then no longer be told apart), otherwise the browser's,
otherwise German. `LOCALE` formats dates and numbers (`de-DE` or `en-GB`). A test keeps
both files in sync (`dev/messages.test.ts`); the unit tests run in German.

### Phone and iOS { #handy-und-ios }

- **Short conversations sit at the bottom:** if a history is shorter than the screen, an empty
  element above it fills the height (`grow` in `conversation.tsx`), and the messages sit at the field as in a
  messenger, not at the top with a gap below.
- **Conversation opens at the bottom:** a chat opens at the newest message and stays there, even
  when images, previews or decrypted texts grow afterwards. Until you scroll yourself
  (finger, mouse wheel, keys), every scroll event pulls the list back to the bottom: Safari on the
  iPhone resets a just-set position of a freshly built list to the very top
  shortly afterwards (`use-scroll-place.ts`).
- **No zoom into fields on the iPhone:** Safari zooms into every field with text under 16 px and stays
  zoomed in afterwards; the page then sticks out on the right and slides under Safari's glass bar at the top.
  Fields, select lists and the mail editor therefore use 16 px there (`src/styles.css`, checked
  by `src/lib/ios-zoom.test.ts`).
- **Top edge of the installed app on the iPhone:** iOS 26 lays a blur (“Liquid Glass”) over the top
  roughly 40 pt below the status bar, above the page, which can be turned off neither by CSS nor
  by a meta tag. In the installed app in portrait mode the content therefore starts
  2.5 rem lower (`--safe-top` in `src/styles.css`, checked by `src/lib/ios-edge-blur.test.ts`);
  Safari tabs, landscape mode and other systems stay at the edge of the status bar.
- **Back on the phone:** a screen opened from another one (conversation from the
  list, thread from the conversation) carries `fromParent` in its history entry; its “Back” then goes
  back in the browser's history, so that a swipe afterwards does not land on it again. Without
  this mark (link, notification, reloaded), the parent screen takes its
  place (`src/components/use-back.ts`).

### Keyboard on the phone { #tastatur-am-handy }

**iPhone:** the keyboard covers the lower part without making the page shorter, and Safari then pushes the whole page
up.

- The app is therefore as tall as the visible part (`--app-height` from `visualViewport`,
  `src/components/use-visible-height.ts`) and stays at the top; message lists stay at the bottom if you were at the
  bottom (`use-scroll-place.ts`).
- Pulling the page down at its top does not count as a keyboard: a negative `offsetTop` hides nothing.
- In the installed app on iOS the page itself does not spring back either (`overscroll-behavior-y` in
  `src/styles.css`); in a Safari tab the gesture still reloads the page.
- Fixed elements are attached to the page, not the visible part, so a dialog at the bottom (bottom sheet) would sit
  under the keyboard. It moves up by `--keyboard-height` and is at most as tall as the visible part
  (`src/components/ui/dialog.tsx`); from `md` (tablet) on it sits in the middle of `--app-height`, not of the whole
  page.
- Toasts (`toast.tsx`), the app banner (`pwa-status.tsx`) and the “New event” button in the calendar move up by
  `--keyboard-height` too.
- When zoomed in with two fingers, the page stays as it is.

**Android** (Chrome, Brave, Edge, Samsung Internet, Firefox): `interactive-widget=resizes-content` (in `index.html`)
makes the page itself shorter by the keyboard, and the app follows by CSS alone (`100dvh`) in the same frame, without
a height from script.

The VirtualKeyboard API (`overlaysContent`, height set by script) was tried and dropped: Chrome reports the final
height before the keyboard opens and briefly shrinks its view while doing so (`CompositorViewHolder.java`), so the
input field jumped up ahead of the keyboard and back again, however the heights were held.

What shows under a shrinking page and behind the navigation bar is the app's background: `html` in the browser, and
in the installed app `background_color` from the manifest, the app's dark tone (`#09090b`, `vite.config.ts`); no
white strip.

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
  “Try again” in that tile only. Telephony is the exception: until it answers, nobody knows whether there is any, so
  its tile stays away. “All done” only appears once every source not hidden has answered with nothing.
- **Encrypted mails** show the lock and the subject the mail list shows; nothing is decrypted for the page.
- **Columns:** tiles go round in turn into one, two (from 768 px) or three (from 1280 px) columns and keep their own
  height, so a short tile leaves no hole. The tab order runs down each column.
- **Storage:** choice, order (`kontext.start.tiles`) and last visit (`kontext.start.visit`, with the account it
  belongs to) are in the browser, like the tab bar. Unknown tiles drop out, new ones are added at the end.

`/` leads to Start or Mail (`kontext.openwith`, `src/components/shell/open-with.ts`); the installed app starts at
`/`. Links, the way back after signing in and notifications name their target and are not affected. The picture
before the first load (`src/shell/start-screen.tsx`) follows the same choice.

## Notifications { #benachrichtigungen }

### The bell { #glocke }

The bell in the sidebar (`src/features/notifications/`) shows what follows from the state on the server:
unread mail from the last three days in all inboxes (your own and shared ones), invitations in your own
calendar that are still waiting for an answer (the same check as in the calendar, `isInvitation`), and the
rest of today's events. An event the organizer canceled is in neither list.

Push keeps this up to date like
any other view; if you read a mail on your phone, you see it disappear here. Nothing is stored on the
server: the dot on the bell appears for mail that arrived after you last opened it and for invitations that
were not there yet back then – the browser remembers both.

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
  `crates/groupware/src/calendar/notification.rs`).
    - **Shown:** moves (start, duration, recurrence), cancellations (deleted or `status: cancelled`) and other
      changes. New events are already listed under “Invitations”, and replies from attendees come as mail.
    - **Left out:** Stalwart only reports calendars shared by colleagues with `isSubscribed`, which Kontext does not
      set. Also left out is what the Kontext server writes into subscribed calendars (`server/subscriptions/`): with
      its key, the change is made by the account `kontext-server@…`, in development by the admin without an address.
    - **Limit:** for each account, Kontext fetches the 50 newest entries excluding new events
      (`CalendarEventNotification/query`): those stay unread for 30 days (`expungeSchedulingInboxAfter`), in a busy
      info@ calendar more than a `…/get` without ids answers (500, `maxGetResults`).

A click opens the calendar or contacts and deletes the entry with `…/set` `destroy`; Stalwart then hides it
only for you, on all devices. Both kinds live under their account's key, so push keeps them up to date like
mail; new ones count toward the dot on the bell.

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
  muted channels) and incoming [calls](architecture-chat.md#anrufe) arrive as push, even when Kontext is fully closed.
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
[Searching everything](architecture-mailboxes.md#suche-ueber-alles)) and are listed in `src/lib/shortcuts.ts`; the
help (`?` or the keyboard icon at the bottom of the bar) and the settings show the same list.

- While an input field or a dialog has focus, no key does anything.
- A checkbox counts as an input field, except for the keys of the calendar, of the contacts (not while editing), of
  the app bar and for `/`, `j` and `k` in the mail list (`onCheckbox` in `src/components/use-shortcuts.ts`): closing
  the context menu of a calendar or a task leaves the focus on its checkbox.
- The same goes for Esc in mail and contacts: it first clears the selection; the open mail closes only with the next
  press (`last`), not while the key is held.

`z` and Ctrl+Z belong to the notices, not to a page: `ToastProvider` (`src/components/ui/toast.tsx`) sits
above the router, so they work in every area and only while a notice offers it. An action to be taken back is
passed as `undo` (`toast.show(text, "info", { undo })`), which brings the button, the keys, the hint for screen
readers and the error message; `action` is for any other button and gets no key. `onGone` runs when the notice
has expired or made room for newer ones, so that something can wait for it.
