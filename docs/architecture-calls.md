---
title: "Calls and live connection"
description: >-
  How Kontext makes calls with LiveKit, including meetings with guests, and how the live connection
  keeps open apps current.
---

# Calls and live connection

Audio and video calls with LiveKit, and how open apps learn about changes.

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

### Video layout and connection { #anruf-verbindung }

- **Video layout** (`src/lib/call-layout.ts`): With two people, the other person fills the area and
  your own picture sits small in the corner (portrait on a phone). From three people on, a grid that
  fills the area; the number of columns follows the measured size so that the pictures get as big
  as possible – stacked on a phone held upright, side by side on a computer, scrollable with very
  many. A shared screen gets the area, the cameras a strip below it.
- **Connection:** Signaling goes through Caddy (`/rtc`, WebSocket on Kontext's address), audio and
  video directly to the server: UDP 7882 for all calls, TCP 7881 if UDP is blocked. Both are
  encrypted (WebRTC, DTLS-SRTP); LiveKit itself could record, Kontext does not.

### Video meetings and guests { #videobesprechung }

- **Video meeting on an event:** “Add video meeting” in the event creates a link
  `https://kontext.firma.de/meet/<id>` (`/api/meet`, 128 random bits, nothing stored – the link is
  the key). It goes into the event as `virtualLocations` (in iCalendar `CONFERENCE`) and also as a
  line in the notes, because not every guest's mail program shows online locations. On the event,
  “Join” leads there; as the event may come from outside, the link is a `ForeignLink`, as is the
  video link on the [answer page](architecture-calendar-invitations.md#einladungen) of an invitation.
- **Guests:** The page `/meet/<id>` works without signing in. Colleagues join as themselves, at any
  time; guests enter their name and only get in once someone from the company is there (until
  then the page asks every few seconds). So a forwarded link never opens an empty room for
  strangers. Guests appear on the tiles as “Name · Guest”.
- **Without LiveKit** (no `LIVEKIT_*` settings) calls are off: the app asks `/api/calls` and shows
  no buttons; events offer no video meeting.

## Live connection { #live-verbindung }

Every open app keeps a connection `/api/live` (server-sent events, `server/live/`). The server
only remembers who is connected (`hub.ts`) and sends each event to those who may see it: new
messages, “is typing …”, read markers, changed channels, [who can be reached](#erreichbarkeit), changed task boards, calls,
phone calls, changed [shared data](#geteilte-daten) and [who is at a shared mail](#wer-ist-an-der-mail). Stalwart still reports mail itself (JMAP Push), except in accounts that are only
shared ([Deputy](architecture-calendar-sharing.md#vertretung)).

- A comment every 25 seconds so that proxies do not close the quiet connection; Caddy does not
  compress the two streams (`deploy/Caddyfile`), otherwise events would arrive late.
- The server asks Stalwart who may see what (JMAP session) and remembers it per session for half a
  minute; a changed permission applies at the latest after that, and at once when the person's app
  fetches its JMAP session again ([Deputy](architecture-calendar-sharing.md#vertretung)).
- The proxy puts a comment ahead of Stalwart's event stream (`server/jmap-proxy.ts`), because Bun sends
  the headers only with the first bytes and the app catches up once it is connected. The app
  requests the stream past the HTTP cache (`src/jmap/push.ts`); otherwise Chrome lets a second tab
  wait until the first has its answer.
- After 15 minutes the server ends the connection, and the browser reopens it right away – with the
  current permissions from the JMAP session. The app also reopens it when its accounts change.
  After an interruption the app reloads chat, presence, tasks and shared data so that nothing is missing.

### Presence { #erreichbarkeit }

`GET /api/presence` (`server/presence/`) answers with four lists: who has a live connection, who gets
Web Push on a phone (a push subscription whose session has the user agent of an iPhone, iPad or Android
device), who is on a phone call, and the chosen statuses.

After that the live connection sends `presence` (who is online) and `people` (the rest). `presenceOf`
(`server/model/presence.ts`) makes one state of it, the first that applies: on a call, do not disturb or
away, online, phone, offline.

- `PUT /api/presence/status` sets your own status, with an end or without (table `phone_status`). When one
  ends, the server tells everyone: `watch` in `service.ts` sets a timer for the next end, in steps of at most
  six hours, at every change and when the server starts.
- A push subscription only says that the browser once agreed; whether the phone is on, no push
  service tells. An iPad that calls itself a Mac counts as a computer.
- Signing out, ending a session under “Zugänge” or in the Verwaltung, a session Stalwart no longer accepts, and a
  push service that no longer knows the browser all remove the subscription; the server then sends `people` at once. A session that merely
  expires is noticed with the next `people`.
- There is no “inactive” after a few minutes: an open app counts as online.
- While the presence is not known (loading, no network) the app shows no sign.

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
