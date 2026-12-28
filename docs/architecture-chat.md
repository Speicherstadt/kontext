---
description: >-
  How the team chat, video calls over LiveKit and the live connection between the server and every open app work.
---

# Team chat, calls and live connection

## Team chat { #team-chat }

The chat (`src/features/chat/`, server `server/chat/`) lives in Kontext's SQLite
(`chat_channels`, `chat_members`, `chat_messages`, `chat_reads`, `chat_reactions`); Stalwart has
no chat.
People are their personal account ID from the JMAP session (in Stalwart also the
principal ID); the app fetches the names via the principals, as with tasks.

### Channels and rights { #chat-kanale-rechte }

- **Channels:** `#allgemein` for everyone in the company; one channel per shared mailbox (info@,
  rechnung@), seen by anyone who has the mailbox in their JMAP session – anyone who leaves info@
  also loses the channel; custom channels with selected members (names lowercase with
  hyphens, “Baustelle Hoffmann” becomes `#baustelle-hoffmann`); direct messages to one or
  several people – the same people always end up in the same conversation (`direct_key`).
  The server creates `#allgemein` and the mailbox channels on the first look at the chat.
- **Who sees what:** `canSee` in `server/chat/chat.ts` – every request and every live event
  only goes to people allowed to see the channel.
- **New members:** anyone who joins a channel has read it up to that point; in `#allgemein` and the
  mailbox channels, without a read marker only the last seven days count as unread.
- **Mute, leave, delete:** muted channels do not count toward the unread count on the chat
  and the app icon and do not notify. Any member can leave a custom channel (the
  last one takes it along, as with deleting); only whoever created it can delete it – with all
  messages and files.
  `#allgemein`, mailbox channels and direct messages can only be muted.
- **Retention:** Company admin sets under “Team chat” how long messages
  are kept (unlimited, 30 days to 5 years; `company_setting` `chat_retention_days`). The server
  deletes older ones on save, on startup and hourly (`server/chat/retention.ts`), together with
  cards, reactions, photos and files; a thread only goes once its last reply is that
  old too. At the start of the history it says how long messages are kept.

### Messages { #chat-nachrichten }

- **Read and unread:** per person and channel, the point in time up to which things are read; what you
  write yourself is read. The server counts unread messages and mentions, and the app shows them on the
  chat in the sidebar and tab bar and on the app icon. In direct messages, “Seen” appears under your
  own last message.
- **@mentions:** while you type, the app suggests people (in channels and direct messages
  only members) and sends their IDs along; only names that were really mentioned
  are highlighted. A mention or direct message becomes a notification on the device if it is
  switched on there and Kontext is in the background.
- **History:** 50 messages per page, older ones at the push of a button; messages from one person in quick
  succession appear under one name, and a “New” line shows where the unread part begins.
- **Bubbles** (`message-run.tsx`): on every screen size your own messages are on the right
  in `--bubble-own` (a light accent tone), the others' on the left in `--bubble` under name and
  (from `md`) photo; a bubble is at most 42rem or 80 % wide. Both tones keep 4.5:1 with text,
  links (`accent-ink`), the line under a suspicious link (`danger`) and “edited” (`muted`) in light and
  dark.
- **Links in messages** are drawn as `ForeignLink` (`src/components/foreign-link.tsx`), which marks itself if
  suspicious ([Where a link leads](mail-security.md#links)).
    - One `ForeignLinkGuard` per list (channel, thread) listens for all of them, new, edited and older
      messages included, and holds the status line, the question and the menu, so that pointing at a link does
      not redraw the list. The app's own links beside them (files, cards, tasks) are left alone.
    - A `ForeignLink` stands apart from the text around it and shows its text without characters that
      rearrange it (`linkLabel` in `src/lib/link-order.ts`), an address always from left to right
      (`unicode-bidi: isolate`), other text in the direction of its first letter (`plaintext`).
    - In a mail's frame nothing is rearranged: `src/components/link-text.ts` only reads, and a link that may
      be shown in another order asks.
    - The copy of a mail (`mail-copy.tsx`) shows in the same frame as every mail (`MailFrame`), in a box that
      scrolls.
- **Formatting** (migration `0044_green_stardust`): new messages carry the value `markdown` in the nullable
  column `chat_messages.format`; older ones have none and show their text as typed (`segments` in
  `src/lib/chat.ts`).
    - The parser (`server/chat/format.ts`, pure, no package) knows `**fett**`, `_kursiv_` (only at word
      boundaries, `rechnung_2026_final.pdf` stays text), lines with `- ` as a list and `[Text](URL)` with
      `http`, `https` or `mailto`.
    - It recognizes links and mentions first as fixed building blocks; bold and italic may enclose them, never
      cut them apart.
    - From this the app builds `<strong>`, `<em>`, `<ul>` and `<a>` (`formatted-text.tsx`), no HTML from the
      sender.
    - Channel list, notification, search (`folded`), “Replied to a thread” and the screen reader announcement
      show the text without markup characters (`plainText` and `messageSummary` in `server/chat/summary.ts`).
    - An edit keeps the flag; an older message does not get it retroactively. In confidential channels the
      column stays empty, and the flag is inside the encrypted content (see [Encryption](encryption.md)).
    - The bar above the field (`message-format-toolbar.tsx`) appears when text is selected and sits inside the
      field's frame, so on the phone above the keyboard.
- **Replying in a thread:** “Reply” on a message opens its thread – on wide screens next to the conversation,
  on the phone in its place (there without the keyboard, which only comes with a tap in the field).
    - Replies carry `parent_id`, are not shown in the channel and do not count as unread there; under the
      message it says “3 replies · last 10:42” with the avatars, and “New” if some came since the last read.
    - Anyone who has written in the thread (including the first message) gets new replies on their device
      (`notifyWho`). There are no replies to replies.
- **Also send to channel:** under the field in the thread there is a checkbox “Also send to channel” (like
  Slack's “Also send to channel”); it applies to one reply.
    - Such a reply carries `also_in_channel` (migration `0040_chat_also_in_channel`) and also appears in the
      channel's history, with the line “Replied to a thread: …” above it, which leads into the thread
      (`thread-note.tsx`); in the thread it says “Also sent to the channel” below it.
    - It counts as unread in the channel, moves it up in the list and is its last message; the notification
      remains that of a reply.
    - In confidential channels it is encrypted like every message; the flag itself is in the clear, and the
      line decrypts the thread's first message in the browser to show its text.
- **Actions on a message** (`src/features/chat/message-actions.tsx`):
    - PC: hovering shows a small bar beside the bubble (left of your own, right of others'): React next to the
      bubble, Reply (not in a narrow column, `@container` in `message-run.tsx`) and “…”; it takes up no space,
      nothing shifts.
    - Resting the mouse on React opens the quick reactions (`hover-open.ts`); until a click keeps them, they take
      no focus and let a click beside them through.
    - Phone: there is nothing next to the bubbles; a long press (`use-long-press.ts`) opens the sheet. Text in
      bubbles cannot be selected there (the long press belongs to the message); “Copy text” is there instead.
    - A screen reader reaches the sheet via an invisible “Message actions” button.
    - A right-click (`ui/context-menu.tsx`) opens the reactions and the sheet's actions as a menu
      (`MessageItems` in `message-menu.tsx`, also behind the bar's “…”); a photo has its own with open, copy and
      save (`photo-actions.ts`); a web link opens the link's menu (`link-menu.tsx`), also within marked text,
      while files (not voice messages), `mailto:` links, other marked text and a message being edited (except its
      photos) keep the browser's menu.
    - The photo's menu is there on purpose: the tile usually shows the small preview (`?thumb=1`; not for
      GIFs or in confidential channels), so the browser's “Save image” and “Copy image” would give that instead
      of the photo. It stays while the message is being
      edited, without the message's actions.
    - A channel in the sidebar has the same right-click menu as “…” above the conversation (`ChannelItems` in
      `channel-menu.tsx`). Leaving or deleting a channel that is not open leaves the open one where it is.
- **Reactions:** seven quick ones via the smiley on every message (on the phone in the sheet; 👍 ❤️ 😂 🎉 👀
  ✅ 🙏 until one uses others), each emoji once per person (`chat_reactions`); a click on a reaction sets or
  removes your own, and the tooltip says who. Arrives for everyone immediately, without a notification.
- **Any emoji:** “+” after the seven (on the phone in the sheet) opens `emoji-picker.tsx`: a search by German
  and English words (“daumen”, “thumbs”, umlauts also as ae/oe/ue/ss), a row of categories and a good 430
  emojis in a grid.
    - The list is text in `src/lib/emoji-faces.ts` and `emoji-things.ts`, one line per emoji with its words,
      without a library: a complete Unicode list with names in two languages would be many times larger, and
      whatever is missing the device's keyboard provides.
    - The server accepts any single emoji (`isOneEmoji` in `server/chat/chat.ts`): exactly one grapheme
      cluster (`Intl.Segmenter`, UAX #29) of emoji characters, with skin tone, ZWJ sequences, flags (two
      regional indicators or England's tag sequence) and keycaps (“1️⃣”); not words, digits or several emojis
      in a row, at most 32 characters.
- **Order of the emojis:** `GET /api/chat/emojis` gives the quick row and the frequently used ones, for oneself
  only (`server/chat/emoji-ranking.ts`).
    - They come from one's own rows in `chat_reactions` since eight weeks before today; there is no counter,
      so a reaction taken back, deleted or past the retention no longer counts.
    - Each use is one point that halves every 7 days. The default emojis have at least one point, so a single
      use does not reorder them; it only takes the last place (below).
    - All places but the last are computed as of the start of the day (UTC); the last goes to the latest emoji
      used within a week that is not in the row.
    - A picker takes both lists from `useEmojiRanking` (`src/chat-core/`), which holds them still while it is open.
- **Editing and deleting:** only your own messages; an edited one carries “(edited)”,
  a deleted one keeps its place (“Message deleted”), and text, cards, photos and files are
  then really gone. Both arrive for the others immediately.
- **Search:** across all channels you see – in the text and in the cards (subject, title, name),
  from two letters on; a hit leads to the spot in the history, a reply into its thread.
  Case does not matter, umlauts included: every message carries its text and the
  titles of its cards in lowercase (`folded`, filled in for older messages at startup), since
  SQLite only compares case-insensitively for ASCII.

### Files and voice { #chat-dateien-sprache }

- **Photos and files:** up to 10 per message, 25 MB per file; via paper clip, camera (phone), dragging onto
  the conversation or pasting.
    - The app shrinks photos beforehand (longer side 2048 px, JPEG) so they arrive quickly on the go too, and
      sends a preview image along (640 px, `<id>.thumb`), which the history loads instead of the photo; opened
      large, the photo itself comes.
    - The server stores them under `chat-files/` next to the database (`chat_files`, `server/chat/files.ts`)
      and only hands them to people who see the channel; the browser displays photos (JPEG, PNG, WebP, GIF),
      everything else is downloaded (`Content-Security-Policy: sandbox`, never HTML or SVG from the same
      origin).
    - Uploads that were never sent are deleted by the server after one day.
- **Downloading:** “Download” on a photo opens the share menu on iPhone and iPad (“Save Image”,
  `use-shared-file.ts`): Safari's download page would have no way back in the installed app.
  Other files open there next to the app; Android and desktop download as usual.
- **Voice messages, recording and upload:** the app records with `MediaRecorder` (Opus in WebM, in Safari AAC
  in MP4; `src/lib/voice.ts`) and uploads the recording like a file, with `kind=voice`.
    - Bun reads the type of a file in the form from its name (`.webm` would be `video/webm`), so the server
      sets it by extension (`voiceType` in `server/chat/chat.ts`).
    - An `AnalyserNode` on the microphone reads the level during recording (`use-voice-recorder.ts`,
      `liveLevel` in `src/lib/voice.ts`).
    - The app computes length and waveform from the decoded sound (`OfflineAudioContext`), because a browser's
      WebM recording does not state its length; for your own recording already from the local file while it
      uploads (`use-attachments.ts`, cached under the file ID), so the sent message appears with its waveform
      right away. Until then the recording bar stays, and the file does not appear as an attachment above the
      field.
    - In a confidential channel the recording is encrypted like any file.
- **Voice messages, playback:** the server serves audio (`AUDIO_TYPES`) like photos with its type, and with
  byte ranges (`Range`, `server/chat/range.ts`), without which Safari plays nothing.
    - The waveform fills evenly while playing, next to it the duration; only one message plays at a time.
    - The app reads playback progress every frame (`requestAnimationFrame`), because `timeupdate` only comes
      about four times per second.
- **Audio session on the iPhone** (`src/lib/audio-session.ts`, Audio Session API):
    - On playback the app sets it to “playback”. Otherwise decoding makes it “ambient” (muted by the silent
      switch), a recording leaves it at “play-and-record” (quiet, at the earpiece), and the first playback
      would stay silent.
    - Under “playback”, however, Safari ends the microphone: as long as a recording or a call holds it
      (`holdMicrophone`), the session stays with the browser, and a new recording pauses playback first.

### Cards and tasks { #chat-karten-aufgaben }

- **Cards:** mails, tasks and contacts are attached to a message as a card (`chat_cards`).
    - The card records what it is about (subject, sender, time; title; name, company, email) – only someone
      who may see the mail, task or contact anyway can open it. Everyone else sees that snapshot marked “No
      access · belongs to …”; nothing is copied.
    - “No access” only shows when the account is not one of the person's mailboxes (own, shared, handed over),
      whose boards they see too; the JMAP session would not do, it also lists colleagues who shared just an
      address book or calendar.
    - While the lists load, and for an own task or contact the list no longer has (done over 30 days ago,
      deleted), the card stays plain.
    - A task card shows its current status.
- **Mail as a copy:** when discussing an open mail, it can be shared with “Share as a copy”:
  the app uploads sender, recipients, date and text as a file (type
  `application/vnd.kontext.mail+json`, not shown among the files), and the attachments as
  files of the message; the card points to the copy (`copy_id`). Anyone who cannot open the mailbox
  reads it via the card – the text sanitized again, images from the internet blocked.
  The copy stays even if the mail is deleted later.
- **Talking about a mail:** “Discuss” in the mail's toolbar (key `b`) sends
  it as a card with a message to a channel or a person, instead of forwarding it
  internally. Suggested first are channels where the same conversation
  (`threadId`) was already discussed, then those where the same sender came up, then the
  mailbox's channel. Afterwards the mail shows “Discussed in #… · n replies” and leads to the
  spot in the chat.
- **Task from a message:** in every message's menu; the task is linked to the message
  (`kind: "chat"`), the message shows the task with its status, and the task leads
  back to the message. From the channel of a shared mailbox it lands on that mailbox's board.

## Calls { #anrufe }

From any conversation in chat: “Call” and “Video call” in direct messages, “Start meeting” in
channels (`src/features/calls/`, server `server/calls/`). Audio and video run over
[LiveKit](https://github.com/livekit/livekit), which runs next to Stalwart on the same server;
Kontext only builds the interface and decides who may join.

- **One room per channel:** every conversation has its LiveKit room (`kontext-<Kanal-ID>`). Anyone
  who may see the channel (`canSee`) gets an admission ticket from the server
  (`POST /api/calls/:kanal/join`): a JWT signed with LiveKit's API key, valid for ten minutes, with
  the personal account ID as identity. There is no separate permission system.
- **LiveKit says what is running:** The server keeps calls in memory only and learns through
  LiveKit's webhooks (`/api/calls/webhook`, signed with the key and with a SHA-256 of the
  content) who joins and leaves. From that it makes the live event `call` for everyone who can see
  the channel; after a restart the server asks LiveKit who is in which room right now.
- **Ringing:** A new call in a direct message rings for the others – in the open app as a card at
  the top right (with sound), otherwise as a notification (Web Push, as for messages). The server
  reports “Decline” to the caller (`call-declined`); if everyone has declined or nobody picks up
  within 45 seconds, the caller's app hangs up. Nothing rings in channels: there the header shows
  “Join” as long as someone is in the call.
- **In the history:** When a call ends, the server writes a line into the conversation
  (`chat_messages.call`, as the caller): “Call · 5 min”, “Video call · under 1 min”,
  “Meeting · 3 on the call · 40 min”. A call nobody answered shows for the callee as “Missed call”
  with “Call back” (and replaces the ringing notification), for the caller as “No answer” with
  “Call again”. For calls the duration counts from answering, for meetings from the start.
- **The call:** a window at the bottom right (can be enlarged), the full screen on a phone; it
  stays open while you switch between mail, chat and calendar. Microphone, camera, screen sharing
  (on a computer) and hang up; whoever is speaking has a green border. LiveKit's code
  (`livekit-client`, `@livekit/components-react`) only loads with the first call.
- **Video layout** (`src/lib/call-layout.ts`): With two people, the other person fills the area and
  your own picture sits small in the corner (portrait on a phone). From three people on, a grid that
  fills the area; the number of columns follows the measured size so that the pictures get as big
  as possible – stacked on a phone held upright, side by side on a computer, scrollable with very
  many. A shared screen gets the area, the cameras a strip below it.
- **Connection:** Signaling goes through Caddy (`/rtc`, WebSocket on Kontext's address), audio and
  video directly to the server: UDP 7882 for all calls, TCP 7881 if UDP is blocked. Both are
  encrypted (WebRTC, DTLS-SRTP); LiveKit itself could record, Kontext does not.
- **Video meeting on an event:** “Add video meeting” in the event creates a link
  `https://kontext.firma.de/meet/<id>` (`/api/meet`, 128 random bits, nothing stored – the link is
  the key). It goes into the event as `virtualLocations` (in iCalendar `CONFERENCE`) and also as a
  line in the notes, because not every guest's mail program shows online locations. On the event,
  “Join” leads there; as the event may come from outside, the link is a `ForeignLink`, as is the
  video link on the [answer page](architecture-calendar.md#einladungen) of an invitation.
- **Guests:** The page `/meet/<id>` works without signing in. Colleagues join as themselves, at any
  time; guests enter their name and only get in once someone from the company is there (until
  then the page asks every few seconds). So a forwarded link never opens an empty room for
  strangers. Guests appear on the tiles as “Name · Guest”.
- **Without LiveKit** (no `LIVEKIT_*` settings) calls are off: the app asks `/api/calls` and shows
  no buttons; events offer no video meeting.

## Live connection { #live-verbindung }

Every open app keeps a connection `/api/live` (server-sent events, `server/live/`). The server
only remembers who is connected (`hub.ts`) and sends each event to those who may see it: new
messages, “is typing …”, read markers, changed channels, who is online, changed task boards, calls,
phone calls, changed [shared data](#geteilte-daten) and [who is at a shared mail](#wer-ist-an-der-mail). Stalwart still reports mail itself (JMAP Push), except in accounts that are only
shared ([Deputy](architecture-calendar.md#vertretung)).

- A comment every 25 seconds so that proxies do not close the quiet connection; Caddy does not
  compress the two streams (`deploy/Caddyfile`), otherwise events would arrive late.
- The server asks Stalwart who may see what (JMAP session) and remembers it per session for half a
  minute; a changed permission applies at the latest after that, and at once when the person's app
  fetches its JMAP session again ([Deputy](architecture-calendar.md#vertretung)).
- The proxy puts a comment ahead of Stalwart's event stream (`server/jmap-proxy.ts`), because Bun sends
  the headers only with the first bytes and the app catches up once it is connected. The app
  requests the stream past the HTTP cache (`src/jmap/push.ts`); otherwise Chrome lets a second tab
  wait until the first has its answer.
- After 15 minutes the server ends the connection, and the browser reopens it right away – with the
  current permissions from the JMAP session. The app also reopens it when its accounts change.
  After an interruption the app reloads chat, tasks and shared data so that nothing is missing.

### Shared data { #geteilte-daten }

Categories, snippets and snooze times of a mailbox, the profile photos and the company logos are in Kontext's own storage,
so Stalwart reports nothing when they change. The server does (`server/live/shared-data.ts`):

- It wraps the stores, not the routes, so changes the server makes itself are reported too, such as
  categories brought along by a migration or a snoozed mail that is back.
- The event names the kind and the mailbox (`{"type":"categories","accountId":"…"}`), for photos and logos only the
  kind, never the content. The app then fetches exactly this data through the usual routes with their
  permissions, also in the person's other tabs.
- Only those who can open the mailbox hear it; photos and logos go to everyone signed in. Because a connection lives
  for minutes, `publishChecked` (`hub.ts`) asks for the access again before each of these events, at most
  half a minute old as for every request. Whoever has lost the mailbox gets nothing. If the access cannot be
  determined (signed out, Stalwart unreachable), the server ends the connection instead; the app reconnects
  and catches up.
- The app fetches this data once more each time it connects, including the first time, because something may
  have changed between loading the page and connecting.
- Open forms keep what was typed. A snippet that a colleague deletes while you edit it keeps its form.

### Who is at a mail { #wer-ist-an-der-mail }

In shared mailboxes the app shows who else has a mail open or is replying to it. The server keeps this in
memory only (`server/live/mail-readers.ts`); a restart forgets it, and there is no log.

- **Reporting:** each window reports with `POST /api/mail-readers` which mail it shows and whether a reply
  is being written, only after 0.7 seconds at the same mail, so leafing through reports nothing, and then
  every 45 seconds that it still holds (`src/mail-core/mail-readers.ts`). Closing the window reports with
  `keepalive`; a window in the background does not count as reading. Without a report for 100 seconds
  (sleep, crash, no connection) the entry expires.
- **Rights:** every report is checked: the account must be in the person's session and be a group
  (`Principal/get`, type `group`), so not the own mailbox and not one released to a deputy. If the check
  fails, what the window reported before is dropped.
- **Passing on:** only when something changes for others, one `mail-readers` event with the
  current list of that mailbox, through `publishChecked` as for [shared data](#geteilte-daten): the access
  of each connection is asked for again, at most half a minute old. Several windows of a person count once, and
  replying outranks reading. Events carry a number per mailbox, because two checks can overtake each other.
  On connecting the app fetches the current state with `GET /api/mail-readers`, only for its own mailboxes.
- **Asking:** the question comes when a reply is opened while someone else is replying in the same
  conversation. Two people who start in the same second both only see the note above their reply. A
  reply continued from Drafts reports nothing, as it no longer says which mail it answers.
