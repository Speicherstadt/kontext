---
title: "Company phone in the browser (CTI)"
description: >-
  Calls ring in Kontext with contact, latest mail and next event. Answer in the browser, use
  voicemail, opening hours, transfer and desk phones.
---

# Telephony (CTI)

Kontext connects the company phone with mail, contacts and calendar (**CTI**, Computer Telephony Integration).
When a customer calls, you see who it is and answer in the browser, on the computer or the phone.

Jump to: [Answer and call](#was-man-damit-tut) · [Voicemail](#mailbox-offnungszeiten-sprachmenu) · [During a call](#im-gesprach) · [Set it up](telephony-setup.md)

!!! note "In testing"
    Telephony is being tested with the first customer. Feedback is welcome as an
    [Issue](https://github.com/Speicherstadt/kontext/issues).

A small **phone box** registers as an IP phone on your existing phone system: a cloud phone system over SIP, or a router
with a built-in phone system like AVM's FRITZ!Box (“Fritzbox” here), common in small German businesses. Numbers and phones stay on the system.

![A call rings in Kontext: card with contact, company, number and latest mail from Petra Keller, next to it the inbox](screenshots/phone-call.png)

## Answer and call { #was-man-damit-tut }

1. The card shows name, company, latest mail and next event, or only the number if it is not in the address book.
2. Press “Answer” and talk in the browser with microphone and speaker (WebRTC), **or** pick up the desk phone. Whoever picks up first has the call.

- **Who sees it:** the people who should ring, also as a device notification when Kontext is closed.
- **Keep working:** the call stays open while you switch between mail, calendar and chat.
- **Call out** from any contact, the sidebar next to a mail or the *Phone* page; a keypad sends tones for voice menus (DTMF).

### After the call { #after }

- **Call list** with answered, missed and rejected calls, a note on the call and “Call back”.
- **Recent calls on the contact:** the last five completed calls with its numbers, each with direction, time, person or outcome, and the note if there is one.
- **Document a call:** the call card shows the contact's latest note from the call list.
- **During the call** you can save a new note and create a task or an event.
- **Missed call:** it creates “Zurückrufen: …” (Call back: …) on the chosen board, due today. It ticks itself off once someone spoke with the number.

## During a call { #im-gesprach }

- **Transfer** to a colleague (it rings for them, you leave once they are on), to any number or a Fritzbox phone (`**610`).
- **Hold and consult:** the caller hears hold music while you ask a colleague.
- **Three-way:** bring the caller back and talk as three, or leave the two alone.

### Record calls { #record }

!!! warning "Recording needs the caller's consent (§ 201 StGB, German Criminal Code)"

    If an announcement is selected, the box plays it first. Without one, you must get the consent yourself.

The company must allow recording. The recording is stored with the call and is not mailed.

## Voicemail, opening hours, voice menu { #mailbox-offnungszeiten-sprachmenu }

- **Voicemail:** if nobody answers, the box plays the greeting and records up to two minutes.
- **It arrives** as a **mail with the recording** in the chosen mailbox and plays on the call.
- **Greetings:** record them in the browser or upload them.
- **Opening hours** with lunch break, closed days and your state's public holidays in one click.
- **Outside them** nothing rings; callers hear the “closed” greeting and can leave a message. The box checks this even when Kontext is unreachable.
- **Voice menu:** “For customer service press 1 …”; each key rings its people (topic shown) or leads to voicemail.
- **Block list:** “Block” in the call list, all withheld numbers if you like; the box rejects them before anything rings.

## Who rings when { #wer-klingelt-wann }

- **Everyone at once or in turn** (each for a while, then all), plus a **mobile phone** after a set time if you like.
- **Extensions:** further numbers of the line, each with its people, who also call out with it.
- **Presence:** “on a call” shows on the person's picture.
- **Do not disturb** or *Away* ([your status](chat.md#status)): it rings for the others, and your own desk phone stays silent.

## Devices in the office { #gerate-im-buro }

!!! warning "Emergency calls (110, 112)"

    Emergency calls and speed dials go directly through the phone system. With a Fritzbox, its phones keep working if the internet fails.

    Without internet at the office you cannot call from Kontext: use a phone on the Fritzbox or a mobile.

- **Snom desk phones** register on the box and fetch their settings themselves (provisioning).
- **Together:** they ring with Kontext, reach each other by speed dial and can be chosen when transferring.
- **Door intercom** on the Fritzbox rings in Kontext with “Open door” and “Talk”.
- **Fax as PDF mail:** a number of the line accepts faxes into the chosen mailbox.

## Statistics { #auswertung }

For the last 30 days: how many calls, how quickly answered, when calls were missed (weekday × hour), outside opening hours, messages and who answered.

## Setup and background { #setup }

[Set up telephony](telephony-setup.md): what you need, cloud phone system, how it works and common questions.
