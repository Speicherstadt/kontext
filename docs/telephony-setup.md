---
title: "Set up telephony: requirements and FAQ"
description: >-
  What you need for calls in Kontext: the phone box, a cloud phone system or Fritzbox, how it
  works without open ports, and common questions.
---

# Set up telephony

What you need, how to connect a cloud phone system, and how the parts work together.

Jump to: [What it needs](#was-es-braucht) · [Cloud phone system](#bestehende-cloud-telefonanlage) · [Is the call encrypted?](#encrypted)

!!! note "In testing"
    Telephony is being tested with the first customer. Feedback is welcome as an
    [Issue](https://github.com/Speicherstadt/kontext/issues).

## What it needs { #was-es-braucht }

- a **cloud phone system** with a SIP device, or a **Fritzbox** with the IP phone “Kontext”
- the **phone box** in the office network: a container with Asterisk and the box agent
- on the server **LiveKit** and **LiveKit SIP** (in `compose.yaml` with the profile `calls`)
- **no desk phones:** a headset on the computer or the phone is enough

The box runs on a used thin client, a Raspberry Pi, the company server or a NAS with Docker. It connects to Kontext from the inside,
and **no port is open at the customer's site**.

Step by step: [Installation → Telephony](installation-telephony.md#telefonie).

## Existing cloud phone system { #bestehende-cloud-telefonanlage }

The box can register as a SIP device. You keep managing numbers, extensions and desk phones in the phone system.

1. In the cloud phone system, create a separate SIP device for Kontext with the number you want. Let it ring with the existing phone.
2. In Kontext, under **Administration → Telephony**, turn on **Cloud phone system** and enter the SIP registrar and the device's credentials under **Phone system sign-in**. Choose “Save”.
3. For each further extension, create a separate SIP device with its own user name. Enter it under **Other numbers**, assign the people and choose “Save”.

Calls from Kontext by those people use the assigned line. The box uses SIP over UDP; for a host name without a port it looks up the SIP DNS record (SRV).

For the [Easybell cloud phone system](https://www.easybell.de/hilfe/cloud-telefonanlage/dns-srv-umstellung/) the registrar is `pbx.easybell.de`.

## Is the call encrypted? { #encrypted }

- **Between app and server:** yes, with WebRTC (SRTP).
- **Between box, phone system and server:** **not yet.** SIP and RTP run there without TLS and SRTP.

SIP over TLS is on the [roadmap](https://github.com/Speicherstadt/kontext/blob/main/ROADMAP.md).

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

The box and the app only connect to the server, never to each other. That is why it works in the office, at home and on the go, without a VPN.

## Common questions { #haeufige-fragen }

??? question "Why does no port need to be open at the customer's site?"

    The box builds every connection from the inside out, as a browser opens a website; the router lets the replies back in.
    Open ports exist only on the server.

    - **Control:** the box keeps a WebSocket to Kontext open. “Answer” and “dial” come over it, so Kontext never reaches in from outside.
    - **Call:** the box dials LiveKit SIP and sends audio out first; the server replies to the same address.
    - **Cloud phone system:** the box registers every minute, so the way stays open for incoming calls.

??? question "Does the box register with the phone system for each person?"

    No, once per phone number. To the phone system the box is a single SIP device. Kontext itself handles who rings, who answers,
    transfers to colleagues, hold and conference. Another SIP device is only needed for another number (an extension), so the box sees which number was called.

??? question "Do you need desk phones?"

    No. Kontext is the phone, in the browser with a headset or on the phone. Desk phones (Snom for now) are added where someone
    prefers to pick up a handset.

??? question "And Snom phones that are already registered with the phone system?"

    They keep ringing, because the phone system rings them along with the box. But Kontext then only sees “Answered on the phone”,
    not who picked up, and cannot transfer to them.

    It is better to move them to the box: create them in Kontext and delete them in the phone system
    ([Installation](installation-telephony.md#telefonie)). Then they ring with Kontext, reach each other by speed dial, can be
    chosen when transferring, and their calls are in the list.

    If the box is not running, they stay silent. Phones that stay on the phone system, for example DECT on the Fritzbox, keep ringing.

??? question "How many calls work at the same time?"

    As many as the line to the outside allows: with many lines two, with business lines often more (that is in the contract).

    - **No line needed:** calls and transfers within Kontext and to desk phones on the box.
    - **Two free lines needed:** transferring to an outside number or a Fritzbox phone, and the mobile that rings along: one line to the caller and a second one.

??? question "Does it work without a Fritzbox?"

    Yes: the box registers as a SIP device of an existing [cloud phone system](#bestehende-cloud-telefonanlage). easybell has
    been tested; other providers that allow SIP over UDP should work, but are untested. The door intercom requires a Fritzbox.
    A direct SIP trunk with the provider is on the roadmap.

## More { #more }

How box, Asterisk, LiveKit SIP and Kontext work together: [Architecture → Telephony](architecture-telephony.md#telefonie).
What comes next (SIP trunk with the provider, SIP over TLS, call queue, more desk phones):
[Roadmap](https://github.com/Speicherstadt/kontext/blob/main/ROADMAP.md).
