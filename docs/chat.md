---
title: "Team chat with video calls, self-hosted"
description: >-
  Channels per shared mailbox, direct messages, mails as cards, video calls with screen sharing
  and end-to-end encrypted conversations on your own server.
---

# Team chat and video calls

The chat is part of Kontext, with the same sign-in, people and mailboxes. Instead of forwarding a customer
mail, you discuss it in the info@ channel. Whoever may open the mailbox opens the mail; nothing is copied.

Jump to: [Channels](#kanale-und-nachrichten) · [Who can be reached](#status) · [Write messages](#write) · [Share a mail](#mails-aufgaben-kontakte-und-dokumente-als-karten) · [Video calls](#videocalls-und-besprechungen)

![Channel in the team chat with a job site report, a shared customer mail as a card and a task from a message](screenshots/chat.png)

## Channels and messages { #kanale-und-nachrichten }

| Channel | Who is in it |
| --- | --- |
| #allgemein (general) | everyone |
| one per shared mailbox (info@, rechnung@) | everyone who works in it |
| your own, like #baustelle-hoffmann | selected members |

- **Direct messages** to one or more people, with “Seen”.
- **Look:** your messages on the right, others on the left with their name, on the PC also a photo.
- **Live:** messages, “Sandra is typing …” and [who can be reached](#status); unread messages show on the chat and app icon.
- **@mentions** with suggestions. A mention or direct message reaches your phone even when the app is closed, unless you muted the conversation.

### Who can be reached { #status }

A sign on the picture tells, in the chat, on the start page, in tasks, in the employee list and when transferring a call:

| Sign | Meaning |
| --- | --- |
| green dot | online: the app is open |
| receiver | on a [phone call](telephony.md); calls and video calls from the chat do not count |
| dash | do not disturb |
| clock | away |
| small phone | the app is closed, but notifications arrive on the phone |
| empty ring | offline |

- **Your own status:** click your picture at the bottom left (on the phone: *More*, then *Status: …*) and choose *Do not disturb* or *Away*, for a while or until you change it. You can set an exact time there on the phone, and on the *Phone* page.
- **Colleagues see it** even when your app is closed. It keeps phone calls from ringing, except one that a colleague transfers to you. Calls from the chat still ring, and chat and mail notifications still arrive.
- **The small phone** does not say whether that phone is switched on. An iPad may count as a computer.

### Write messages { #write }

Select text in the input field and choose bold, italic, list or link, or press Ctrl/Cmd+B and Ctrl/Cmd+I.

- **Editing** a message has no bar; type the characters by hand.
- **Characters** that new messages understand: `**fett**`, `_kursiv_`, lines with `- ` and `[Beschriftung](https://beispiel.de)`.
- **Links** may only use `http`, `https` or `mailto`.
- **Older messages** stay unchanged. Channel list, notifications and search show text without the characters.

### Photos, files and voice { #media }

- **Photos and files** from the camera, by dragging or pasting; photos are scaled down first.
- **Voice messages:** the microphone records until you press “Send” or discard. On the phone it replaces “Send” while nothing is typed.
- **Long recordings** are sent by themselves after a quarter of an hour.
- **Playback** in the conversation with a waveform for jumping and speed 1×, 1.5× or 2×. Lists and notifications say “Voice message”.

### Reactions and threads { #reactions }

- **Threads:** reply without filling the channel; react with 👍 ✅ 🎉 instead of “ok”.
- **PC:** hover a message for a small bar; rest on the smiley for emojis, one click reacts.
- **Narrow window:** that bar has no reply button, use “…”.
- **Phone:** press and hold a message for reactions, reply, copy text, task, edit and delete.
- **Every emoji:** “+” next to the seven quick reactions shows all, by category, with German or English search (“daumen”, “werkzeug”, “thumbs”).
- **Also send to channel:** tick it below a thread reply. It shows with “Replied to a thread: …”; a click opens the thread. Good for the result of a longer discussion.

![The emoji picker on a message in the channel #baustelle-hoffmann: search, categories, smileys](screenshots/chat-emoji.png)

??? note "How your quick reactions are chosen"

    - They follow what you use, on all your devices.
    - An emoji you just used that isn't in the row takes the last place at once.
    - The others keep their places for the day, then are sorted anew by how often and how recently you used them.
    - “Frequently used” on top of all emojis shows more of yours.
    - Without any use it is 👍 ❤️ 😂 🎉 👀 ✅ 🙏.

### Right-click on the PC { #right-click }

| On | What the menu offers |
| --- | --- |
| a message | the “…” menu, with quick reactions on top |
| a photo | open, copy and save instead of the text's actions |
| a channel in the list | its actions |
| a web link | the link menu |

The browser's own menu stays on files (not voice messages), other marked text and a message being edited (except its photos). While you edit a message, its photos offer just open, copy and save. Shift+right-click shows the [browser's own menu](app.md#rechtsklick).

### Links, search and cleanup { #links }

- **Links** show where they lead on hover or keyboard focus; a suspicious one is underlined red and dashed and asks first.
- **Same for mail copies** shared in the chat ([Where a link leads](mail-security.md#links)).
- **Search** across all channels.
- **Your messages** can be edited and deleted.
- **Conversations** can be muted. Your own named channels can be left, and only whoever created one can delete it.
- **Retention** is set by the company admin: 30 days to 5 years or unlimited.

!!! warning "A shorter retention deletes for good"

    When the company admin shortens it and saves, older messages are deleted at once, with their photos and files ([Team chat retention](company.md#chat-retention)).

## Mails, tasks, contacts and documents as cards { #mails-aufgaben-kontakte-und-dokumente-als-karten }

- **“Discuss” on a mail** (`b`) sends it as a card to a channel or person; the mail shows where it was discussed.
- **Who sees what:** everyone who reads the message sees subject, sender and time. Only those who may see the mailbox can open it.
- **Others** see a lock, a dashed frame and “No access”.
- **Share a mail as a copy,** with attachments, for colleagues who can't open the mailbox.
- **Task from a message,** linked in both directions.
- **[Documents](documents.md)** can be shared; the members may open them.

## Video calls and meetings { #videocalls-und-besprechungen }

Calls run over [LiveKit](https://github.com/livekit/livekit) on your own server (optional): no Zoom, no Teams, no data with third parties.

- **Call and Video call** from every direct message, ringing even when the app is closed.
- **Start meeting** in a channel; others join.
- **Microphone, camera, screen sharing;** the call stays open when you switch to Mail or Calendar.
- **Pictures:** with two people the other fills the screen; in a group all share the space, and a shared screen comes to the front.
- **History:** “Call · 5 min”, missed calls with “Call back”.
- **On an appointment:** a [video link](calendar-events.md#video) for guests without an account, who get in once someone from the company is there.
- **Confidential conversations** have end-to-end encrypted calls.

The company phone is part of it too: see [Telephony](telephony.md). Setup: [Installation → Calls](installation-modules.md#anrufe).

## Confidential conversations { #vertrauliche-unterhaltungen }

Direct messages and channels can be created or continued **confidentially**: end-to-end encrypted with the personal keys,
photos and files included. The server only sees encrypted data.

How, and with which limits: [Encryption → Building block 5](encryption-chat.md).
Technical details: [Architecture → Team chat](architecture-chat.md#team-chat) and [Calls](architecture-calls.md#anrufe).
