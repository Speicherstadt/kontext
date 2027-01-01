---
title: "Files, voice, cards and tasks in chat"
description: >-
  How files, voice messages, cards of mails and contacts and tasks work inside the Kontext team chat.
---

# Files, voice and cards in chat

What a message can carry besides text: files, voice messages, cards and tasks.

## Files and voice { #chat-dateien-sprache }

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
  A confidential photo goes there as the data already decrypted, because the server's CSP
  (`connect-src 'self'`) lets `fetch` reach no `blob:` address.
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
    - In a confidential channel the decrypted recording plays from a `blob:` address, which the server's CSP
      allows for playing (`media-src 'self' blob:`); length and waveform come from the decrypted data itself.
    - The waveform fills evenly while playing, next to it the duration; only one message plays at a time.
    - The app reads playback progress every frame (`requestAnimationFrame`), because `timeupdate` only comes
      about four times per second.
- **Audio session on the iPhone** (`src/lib/audio-session.ts`, Audio Session API):
    - On playback the app sets it to “playback”. Otherwise decoding makes it “ambient” (muted by the silent
      switch), a recording leaves it at “play-and-record” (quiet, at the earpiece), and the first playback
      would stay silent.
    - Under “playback”, however, Safari ends the microphone: as long as a recording or a call holds it
      (`holdMicrophone`), the session stays with the browser, and a new recording pauses playback first.

## Cards and tasks { #chat-karten-aufgaben }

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
