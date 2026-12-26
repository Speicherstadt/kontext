---
description: >-
  Team chat on your own server – a Slack and Teams alternative: channels per shared
  mailbox, direct messages, threads, mails as cards, calls, video calls and
  screen sharing over LiveKit, end-to-end encrypted confidential conversations.
---

# Team chat and video calls

The chat is part of Kontext, not of yet another service: the same sign-in, the same people,
the same mailboxes. Instead of forwarding a customer mail internally, you discuss it in the channel of
info@ – whoever may open the mailbox opens the mail, nothing is copied.

![Channel in the team chat with a job site report, a shared customer mail as a card and a task from a message](screenshots/chat.png)

## Channels and messages { #kanale-und-nachrichten }

- **#allgemein** (general) for everyone, **one channel per shared mailbox** (info@, rechnung@) for everyone
  who works in it, and your own like #baustelle-hoffmann with selected members.
- **Direct messages** to one or more people, with “Seen”.
- **Speech bubbles like in a messenger**, on the PC and on the phone: your own on the right in light blue, those of the
  others on the left in gray with their name (on the PC also with a photo).
- **Live:** messages, “Sandra is typing …” and who is online, without reloading; unread messages on the
  chat and on the app icon.
- **@mentions** with suggestions; a mention or direct message arrives on the phone, even
  when the app is closed.
- **Formatting text:** select text in the input field and choose bold, italic, list or link
  above it. Ctrl/Cmd+B and Ctrl/Cmd+I set bold and italic. New messages understand
  `**fett**`, `_kursiv_`, lines with `- ` and `[Beschriftung](https://beispiel.de)`; links may
  only use `http`, `https` or `mailto`. Older messages stay unchanged. The channel list,
  notifications and search show the text without the characters. When editing a message
  there is no bar; you can type the characters there by hand.
- **Threads and reactions:** reply in the thread without filling the channel; 👍 ✅ 🎉 instead of
  “ok”. On the PC via the small bar that appears beside the message when you hover over it: resting the
  mouse on the smiley opens the emojis, one click reacts (in a narrow window or in the thread the bar
  has no reply button, “…” has it); on the
  phone you press and hold the message, then the reactions and replies come up from the bottom,
  along with copy text, task, edit and delete.
- **Right-click on the PC:** on a message it opens the same menu as “…”: the quick reactions, reply
  in the thread, copy text, task, edit and delete (what applies to it). On a photo it offers open,
  copy and save instead of the text's actions; on a channel in the list on the left, what “…” above the
  conversation offers: mute, continue confidentially, leave, delete. Leaving or deleting a channel
  that is not open leaves the open one where it is. On a web link it opens the link's menu, as in a
  mail, also within marked text. On a file (not a voice message), other marked text and on a
  message being edited, the browser's own menu stays, as with Shift+right-click.
- **Links as in a mail:** pointing at a web link in a message, or reaching it with the keyboard, shows
  where it leads; a suspicious one is underlined red and dashed and asks before it opens. The same
  goes for the copy of a mail someone shared in the chat ([Where a link leads](mail.md#sicherheit)).
- **Every emoji:** “+” next to the seven quick reactions shows all of them, by category, with
  search in German or English (“daumen”, “werkzeug”, “thumbs”).

  ![The emoji picker on a message in the channel #baustelle-hoffmann: search, categories, smileys](screenshots/chat-emoji.png)
- **Your emojis first:** the quick reactions follow what you use, on all your devices. An emoji you
  just used and that isn't in the row takes the last place at once; the others keep their places for
  the day and are sorted anew the next, by how often and how recently you used them. “Frequently
  used” on top of all emojis shows more of yours. Without any use it is 👍 ❤️ 😂 🎉 👀 ✅ 🙏.
- **Also send to channel:** A checkbox below the reply field in the thread also posts the reply
  in the channel, with “Replied to a thread: …” above it; a click on it opens the
  thread. Good for the result of a longer discussion.
- **Photos and files** from the camera, by dragging or pasting; photos are scaled down first.
- **Voice messages** like on WhatsApp: the microphone (on the phone in place of “Send”, as long as
  nothing has been typed) records until you press “Send” or discard; after a
  quarter of an hour the recording is sent by itself. While recording, a waveform grows with
  what you say; after “Send” the bar stays until the message, waveform included, is in the
  conversation. There it plays directly, with a waveform for jumping that fills evenly
  while playing, the duration and speed 1×, 1.5× or 2×; only one plays at a time. In the
  list and in notifications it says “Voice message”.
- **Search** across all channels; edit and delete your own messages; mute,
  leave, delete.
- **Retention** is set by the company admin (30 days to 5 years or unlimited).

## Mails, tasks, contacts and documents as cards { #mails-aufgaben-kontakte-und-dokumente-als-karten }

- **“Discuss” on a mail** (`b`) sends it as a card to a channel or person; the mail then shows
  where it was discussed. Everyone who reads the message sees its subject, sender and time; only
  those who may see the mailbox anyway can open it. For everyone else the card shows a lock, a dashed
  frame and “No access”.
- **Share a mail as a copy** with attachments – for colleagues who can't open the mailbox.
- **Task from a message**, linked in both directions.
- **Documents** from [Documents](documents.md) can be shared; the members may open them.

## Video calls and meetings { #videocalls-und-besprechungen }

Calls run over [LiveKit](https://github.com/livekit/livekit) on your own server
(optional) – no Zoom, no Teams, no data with third parties.

- **Call and Video call** from every direct message, ringing even when the app is closed;
  **Start meeting** in a channel, others join.
- **Microphone, camera, screen sharing**; the call stays open while you switch to Mail or
  Calendar.
- **Large pictures:** with two people, the other person fills the screen, your own picture sits small in
  the corner; in a group, everyone shares the space, and a shared screen comes to the front.
- **In the history:** “Call · 5 min”, missed calls with “Call back”.
- **Video meeting on the appointment** with a link for guests without an account; they get in as soon as
  someone from the company is there.
- **In confidential conversations**, calls are end-to-end encrypted.

The company phone is part of it too: see [Telephony](telephony.md).

## Confidential conversations { #vertrauliche-unterhaltungen }

Direct messages and channels can be created or continued **confidentially**: end-to-end
encrypted with the personal keys, photos and files included – the server only sees
encrypted data. How, and with which limits:
[Encryption → Building block 5](encryption.md#baustein-5-vertrauliche-unterhaltungen-im-chat).

Setting up calls: [Installation → Calls](installation.md#anrufe). Technical details:
[Architecture → Team chat](architecture.md#team-chat) and [Calls](architecture.md#anrufe).
