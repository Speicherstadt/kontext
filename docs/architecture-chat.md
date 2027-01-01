---
title: "Team chat: channels and messages"
description: >-
  How the team chat works in Kontext: channels and rights, unread state, formatting, threads,
  reactions and search.
---

# Team chat { #team-chat }

Channels, rights and messages. Files, voice messages and cards are on
[their own page](architecture-chat-content.md).

The chat (`src/features/chat/`, server `server/chat/`) lives in Kontext's SQLite
(`chat_channels`, `chat_members`, `chat_messages`, `chat_reads`, `chat_reactions`); Stalwart has
no chat.
People are their personal account ID from the JMAP session (in Stalwart also the
principal ID); the app fetches the names via the principals, as with tasks.

## Channels and rights { #chat-kanale-rechte }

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

## Messages { #chat-nachrichten }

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

### Links { #chat-links }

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
    - A [mail shared as a copy](architecture-chat-content.md#chat-karten-aufgaben) (`mail-copy.tsx`) shows in the
      same frame as every mail (`MailFrame`), in a box that scrolls.

### Formatting { #chat-formatierung }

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

### Threads { #chat-threads }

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

### Actions and reactions { #chat-aktionen }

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

### Editing and search { #chat-bearbeiten }

- **Editing and deleting:** only your own messages; an edited one carries “(edited)”,
  a deleted one keeps its place (“Message deleted”), and text, cards, photos and files are
  then really gone. Both arrive for the others immediately.
- **Search:** across all channels you see – in the text and in the cards (subject, title, name),
  from two letters on; a hit leads to the spot in the history, a reply into its thread.
  Case does not matter, umlauts included: every message carries its text and the
  titles of its cards in lowercase (`folded`, filled in for older messages at startup), since
  SQLite only compares case-insensitively for ASCII.
