---
title: "App (PWA) and devices"
description: >-
  How Kontext works as an installed app: updates, offline cache, reading without a network, load size
  and phone specifics.
---

# App and devices

The installed app: updates, offline use, load size and behaviour on phones.

## App (PWA) { #app-pwa }

Kontext can be installed as an app (Chrome, Edge, Safari, Android, iPhone): its own window,
icon, shortcuts (New mail, Calendar, Contacts). Built with `vite-plugin-pwa` and Workbox;
the manifest is in `vite.config.ts`, the service worker in `src/sw/service-worker.ts`.

### Updates { #updates }

- **Updates arrive reliably.** The server always delivers `service-worker.js`, `index.html` and the
  manifest with `cache-control: no-cache`, and the building blocks under `/assets/` with a hash in the name
  as permanent. Every build is a new worker with a new list of the files and their hashes;
  Workbox only loads what changed and clears out the old cache (`cleanupOutdatedCaches`). The app
  checks for a new version by itself, at most once a minute and only with a network
  (`src/pwa/watch-for-updates.ts`):
    - every 10 minutes,
    - when it comes back to the foreground or its window gets the focus,
    - when the live connection is back after a drop, because the server may have restarted for an update. If the last
      check is less than a minute old, this one follows once the minute is over.
- **Reload on request.** A new version waits and announces itself with “A new version of Kontext is available. –
  Reload”; it only takes over after the click, so a mail you have started is not lost.
    - Before reloading, the click saves every open mail as a draft (`flushDrafts`, as on sign-out after inactivity);
      if that fails, the page reloads anyway.
    - Other open tabs, which the new worker also reloads, save their open mails beforehand in the same way
      (`reloadWithDrafts` in `src/pwa/pwa-status.tsx`). A tab loaded with Ctrl+Shift+R past the service worker stays as
      it is and keeps the notice.
    - After the click the page always reloads – even a tab that was loaded with Ctrl+Shift+R past the service worker,
      or when another tab has already taken over the new version (`src/pwa/activate-update.ts`).
    - If installing a version fails, for example because the server is restarting, every open tab still announces
      it once a later check installs it, or a newer one (`src/pwa/watch-for-waiting.ts`).
    - If all windows are closed, the new one starts on the next open anyway.
- **Which version is running:** *Settings → About Kontext* shows the
  version of the loaded app (from `package.json` at build time). The server reports
  its own at `/api/version` (without sign-in like `/healthz`; the app's public files
  give it away anyway). If the two differ – the server is already running a new one, the device
  still has the old one in the service worker –, the server's version is shown below, and the app checks immediately
  for the new one, so that “Reload” appears right away (`src/features/settings/about-section.tsx`).

### Offline and cache { #cache }

- **What is cached:** only the app itself (HTML, scripts, styles, fonts, icons). Mail, calendar and sign-in
  (`/jmap`, `/api`) never go through the service worker's cache. What the installed app keeps for reading is in
  IndexedDB, see [Reading without a network](#ohne-netz); a browser tab keeps nothing.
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
  [Notifications](architecture-notifications.md#benachrichtigungen).
- **Unread count on the app icon** (Badging API) as the sum of all inboxes.
- **App icon:** a folded paper plane, drawn once in `dev/icons.ts` and written with
  `bun run icons` in all sizes (favicon, manifest, Apple, maskable): Kontext's grey to `public/`, the other
  [colors](#app-identity) to `public/icons/<color>/`.
  In the maskable icon the plane is smaller: Android only shows its inner circle
  (72 of 108 dp), some home screens add a ring on top, and the tip should not touch
  the edge there.

  The small notification icon (`badge-96.png`) is a white plane on
  transparency: Android draws it in the status bar and notification only from the alpha channel,
  so an opaque image would become a white square there.

### Name and icon per instance { #app-identity }

An instance can have its own name and icon color (`src/lib/app-identity.ts`), so several installed apps can be told
apart. They come from `company_setting` (key `appIdentity`, `PUT /api/company/app`), else from `KONTEXT_APP_NAME` and
`KONTEXT_APP_COLOR` (`server/app-identity/store.ts`).

- **In the files:** the server writes them into `index.html` and the manifest as it delivers them
  (`server/app-identity/files.ts`); with Kontext's own name and grey the built, compressed files go out unchanged. The
  manifest's `id` stays, so an installed app changes instead of becoming a second one.
- **In the app:** the service worker keeps `index.html` until the next version, so the app also asks `GET /api/app`
  (open without a session, like the page itself) and corrects title, favicon and the icon and title for iPhones
  (`src/app-identity/`). It keeps the last answer on the device and puts it into a page from the service worker before
  the first paint, also without a network. The service worker asks too, for the icon of a push notification.
- **Not in the service worker's cache:** the manifest, or the browser would not see a change, and the other colors'
  PNGs. Their small SVGs are in it: the app bar shows the icon without a network too.
- **Fixed colors:** the server has no library to draw PNGs, so every color is drawn before the build. Each has its own
  address, because browsers take an icon at the same address for unchanged. Chrome asks before it changes name or icon
  of an installed app ([since version 144](https://developer.chrome.com/blog/improvements-to-web-app-updates)).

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

**Writing a mail** (both): below `md`, addresses, subject and text scroll together in one frame. The formatting bar (one
row, scrolls sideways), the attached files and the bar with “Send” stay. When the frame gets too short for addresses and
text side by side and the cursor is in the text, the text moves to the top of it
(`src/features/mail/use-text-in-view.ts`). From `md` on the text scrolls on its own, and the frame only in a window too
low for both.
