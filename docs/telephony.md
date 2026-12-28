---
description: >-
  Telephony in Kontext: CTI for cloud phone systems (SIP) and the Fritzbox – calls ring in the browser with contact, latest
  mail and next event, softphone, voicemail as mail, opening hours, call transfer,
  Snom desk phones, fax as PDF. Self-hosted with Asterisk and LiveKit.
---

# Telephony (CTI)

Kontext connects the company phone with mail, contacts and calendar (**CTI**, Computer Telephony
Integration): when a customer calls, Kontext shows right away who it is – contact, company, latest mail,
next event – and you answer in the browser, on the computer or on the phone. You call with one
click on the contact. A small **phone box** registers as an IP phone on your existing phone
system: a cloud phone system over SIP, or a router with a built-in phone system like AVM's
FRITZ!Box, which many small businesses in Germany use (“Fritzbox” on this page). Phone numbers and
existing phones stay set up on the system.

!!! note "In testing"
    Telephony is being tested with the first customer. Feedback is welcome as an
    [Issue](https://github.com/Speicherstadt/kontext/issues).

![A call rings in Kontext: card with contact, company, number and latest mail from Petra Keller, next to it the inbox](screenshots/phone-call.png)

## What you do with it { #was-man-damit-tut }

- **Calls with context:** The people who should ring see a card with name,
  company, latest mail and next event and “Answer” – also as a notification on the
  device when Kontext is closed. If the number is not in the address book, you see the number.
- **Answer in the browser or on the desk phone:** Whoever picks up first has the call. Kontext
  acts as a softphone with microphone and speaker (WebRTC); the call stays open while
  you switch between mail, calendar and chat.
- **Call** from any contact, from the sidebar next to a mail or on the
  *Phone* page; a keypad sends tones for voice menus (DTMF).
- **Call list** with answered, missed and rejected calls, a note on the call and
  “Call back”.
- **Recent calls on the contact:** A contact shows the last five completed calls with its numbers,
  each with direction, time, team member or outcome and the note, if there is one.
- **Document a call:** The call card shows the most recent note that exists in the call list
  for the contact. During the call you can save a new note and
  create a task or an event.
- **Call back as a task:** A missed call creates “Zurückrufen: …” (Call back: …) on the chosen board,
  due today; as soon as someone has spoken with the number, the task checks itself off.

## Voicemail, opening hours, voice menu { #mailbox-offnungszeiten-sprachmenu }

- **Voicemail:** If nobody answers, the box plays the greeting and records a message (up to
  two minutes). It arrives as a **mail with the recording** in the chosen mailbox and can be
  played on the call. You record greetings directly in the browser or upload them.
- **Opening hours** with a lunch break, closed days and the public holidays of your own federal state with one click:
  outside them nothing rings, callers hear the “closed” greeting and can leave a
  message. The box checks this itself, even when Kontext is not reachable at the moment.
- **Voice menu:** “For customer service press 1 …” – each key rings its
  people (the topic shows on the call) or leads to voicemail.
- **Block list:** “Block” in the call list, if you like all withheld numbers; the box
  rejects them before anything rings.

## During a call { #im-gesprach }

- **Transfer** to a colleague (it rings for her, you leave as soon as she is on), to
  any number or to a phone on the Fritzbox (`**610`).
- **Hold, consult, three-way conference:** hold music for the caller, ask a colleague first,
  then bring the caller back and talk as three – or leave the two alone.
- **Record calls**, if the company allows it; the recording is stored with the call, it is not mailed.
  Recording needs the caller's consent (§ 201 StGB, the German Criminal Code): if an announcement is
  selected, the box plays it first. Without one, you must get the consent yourself.

## Who rings when { #wer-klingelt-wann }

- **Everyone at once or in turn** (each person for a while, then everyone), plus if you like
  a **mobile phone** that rings along after a set time.
- **Extensions:** further numbers of the line, each rings for its people, who also
  call out with it.
- **Presence:** “on a call” shows on the person's picture; with *Do not disturb* or *Away*
  ([your own status](chat.md#kanale-und-nachrichten)) it rings for the others (your own desk phone stays silent too).

## Devices in the office { #gerate-im-buro }

- **Snom desk phones** register on the box and fetch their settings themselves
  (provisioning): they ring together with Kontext, reach each other by speed dial and can
  be chosen when transferring.
- **Door intercom** on the Fritzbox: it rings in Kontext with “Open door” and “Talk”.
- **Fax as PDF mail:** A number of the line accepts faxes; each arrives as a PDF in the
  chosen mailbox.
- **Emergency calls** (110, 112) and speed dials go directly through the phone system; with a Fritzbox,
  the phones on it keep working if the internet goes down.

## Statistics { #auswertung }

Calls of the last 30 days: how many, how quickly answered, when calls were missed
(weekday × hour), outside opening hours, messages and who answered.

## How it works { #so-funktioniert-es }

```mermaid
flowchart TB
  subgraph office["Office (no port open)"]
    Snom["Snom desk phones<br>(optional)"] -->|"SIP in the LAN"| Box["Phone box"]
  end
  PBX["Phone system<br>(Fritzbox in the office<br>or cloud phone system)"] <-->|"SIP"| Box
  subgraph srv["Kontext server"]
    Kontext["Kontext"]
    LiveKit["LiveKit + LiveKit SIP"]
  end
  Box -->|"Control<br>(WebSocket)"| Kontext
  Box -->|"Call<br>(SIP, RTP)"| LiveKit
  App["Browser or phone,<br>in the office or on the go"] -->|"WebRTC"| LiveKit
```

When a customer calls:

1. The phone system rings the box, and the box tells Kontext.
2. Kontext shows the call in the app, or as a notification when the app is closed.
3. You press “Answer”; only now does the box bring the caller into a room on the server.
4. Your browser or phone joins the same room, and you talk.

The box and the app both only connect to the server, never to each other. That is why it works in
the office, at home and on the go, without a VPN.

### Common questions { #haeufige-fragen }

??? question "Why does no port need to be open at the customer's site?"

    The box builds every connection from the inside out, just as a browser opens a website; the
    router lets the replies back in.

    - **Control:** The box keeps a WebSocket connection to Kontext open all the time. Commands such
      as “answer” and “dial” come over it, so Kontext never has to reach the box from outside.
    - **Call:** The box dials LiveKit SIP on the server and sends the audio out first; the server
      replies to the same address.
    - **Cloud phone system:** The box registers every minute, so the way stays open for incoming
      calls.

    Open ports exist only on the server.

??? question "Is the call encrypted?"

    - **Between the app and the server:** yes, with WebRTC (SRTP).
    - **Between the box, the phone system and the server:** not yet, SIP and RTP run there without
      TLS and SRTP. SIP over TLS is on the
      [roadmap](https://github.com/Speicherstadt/kontext/blob/main/ROADMAP.md).

??? question "Does the box register with the phone system for each person?"

    No, once per phone number. To the phone system the box is a single SIP device; who rings, who
    answers, transfers to colleagues, hold and conference are handled by Kontext itself. Another SIP
    device is only needed for another number (an extension), so the box sees which number was called.

??? question "Do you need desk phones?"

    No. Kontext itself is the phone, in the browser with a headset or on the phone. Desk phones
    (Snom for now) are added where someone prefers to pick up a handset.

??? question "And Snom phones that are already registered with the phone system?"

    They keep ringing, because the phone system rings them along with the box. But Kontext then only
    sees “Answered on the phone” and not who picked up, and cannot transfer to them.

    It is better to move them to the box (create them in Kontext, delete them in the phone system,
    see [Installation](installation-modules.md#telefonie)): then they ring together with Kontext, reach each
    other by speed dial, can be chosen when transferring, and their calls are in the list.

    If the box is not running, they stay silent; phones that stay on the phone system (for example
    DECT on the Fritzbox) keep ringing.

??? question "How many calls work at the same time?"

    As many as the line to the outside allows – with many lines two, with business lines often more
    (that is in the contract).

    - **No line needed:** calls and transfers within Kontext and to the desk phones on the box.
    - **Two free lines needed:** transferring to an outside number or to a phone on the Fritzbox,
      and the mobile phone that rings along – one to the caller and a second one.

??? question "Does it work without a Fritzbox?"

    Yes: the box registers as a SIP device of an existing cloud phone system
    ([below](#bestehende-cloud-telefonanlage)). easybell has been tested; other providers that allow
    SIP over UDP should work, but are untested. The door intercom requires a Fritzbox. A direct SIP
    trunk with the provider is on the roadmap.

## What it needs { #was-es-braucht }

- a **cloud phone system** with a SIP device, or a **Fritzbox** with the IP phone “Kontext”;
- the **phone box** in the office network: a container with Asterisk and the box agent, on a
  used thin client, a Raspberry Pi, the company server or a NAS with Docker. It
  builds the connection to Kontext from the inside, **no port is open at the customer's site**;
- on the server **LiveKit** and **LiveKit SIP** (in `compose.yaml` with the profile `calls`);
- **no desk phones:** a headset on the computer or the phone is enough.

Setup step by step: [Installation → Telephony](installation-modules.md#telefonie). How the box,
Asterisk, LiveKit SIP and Kontext work together: [Architecture → Telephony](architecture-telephony.md#telefonie).
What comes next (SIP trunk directly with the provider, SIP over TLS, call queue, more
desk phones): [Roadmap](https://github.com/Speicherstadt/kontext/blob/main/ROADMAP.md).

## Existing cloud phone system { #bestehende-cloud-telefonanlage }

The phone box can register as a SIP device of an existing phone system. You keep managing phone numbers,
extensions and desk phones in the phone system.

1. In the cloud phone system, create a separate SIP device for Kontext. Assign it the phone number you want
   and let it ring together with the existing phone for incoming calls.
2. In Kontext, under **Company admin → Telephony**, turn on the option **Cloud phone system**. Enter the SIP
   registrar and the credentials of the device. For the [Easybell cloud phone
   system](https://www.easybell.de/hilfe/cloud-telefonanlage/dns-srv-umstellung/) the registrar is
   `pbx.easybell.de`. The phone box uses SIP over UDP. For a host name without a port it looks up the SIP DNS
   record (SRV).
3. For each further extension, create a separate SIP device with its own user name. Enter the credentials
   under **Other numbers** and assign the people responsible. Their calls from Kontext use the assigned line.
