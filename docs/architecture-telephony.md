---
description: >-
  How the phone box, Asterisk, LiveKit SIP and Kontext work together: connection, course of a
  call, routing, voicemail, transfer and recording.
---

# Telephony { #telefonie }

Kontext makes phone calls through a **phone box** in the customer's office: a container with
Asterisk and the box agent (`box/`), on a thin client, a Pi, the company server or a NAS.

- The box registers as a SIP device (an IP phone) with the existing phone system: a Fritzbox on
  the office network or a cloud phone system on the internet.
- The phone system stays on the line; the numbers and desk phones stay as they are.
- Kontext itself (server `server/phone/`, app `src/features/phone/`) keeps running on the VPS.

```mermaid
flowchart TB
  PBX["Phone system<br>(Fritzbox or cloud)"] <-->|"SIP/UDP, RTP"| Box["Phone box<br>(Asterisk + agent)"]
  Box -->|"WebSocket<br>control"| Server["Kontext server"]
  Box -->|"SIP/TCP 5060, RTP<br>the call"| SIP["LiveKit SIP"]
  SIP --> LiveKit
  App["Kontext<br>in the browser or on the phone"] -->|"HTTPS"| Server
  App -->|"WebRTC (SRTP)"| LiveKit
```

What people do with it is in [Telephony (CTI)](telephony.md).

## Course of a call { #ablauf }

```mermaid
sequenceDiagram
  participant P as Phone system
  participant B as Phone box
  participant K as Kontext server
  participant A as App
  participant L as LiveKit
  P->>B: Call rings (SIP)
  B->>K: "ringing" (WebSocket)
  K->>A: Card, or Web Push if closed
  A->>K: Answer
  K->>B: "answer" with the room
  K-->>A: Ticket for the room
  B->>L: Dials the room (SIP)
  B->>P: Connects the caller
  A->>L: Joins the room (WebRTC)
  Note over P,L: Caller and person talk in the room
```

### A call comes in

The phone system rings the box (and the desk phones). The box reports “ringing”.

- Kontext creates the call but does not look into the address book – the app does that with the
  permissions of the signed-in person (`contactOfNumber`, numbers in E.164,
  `server/model/phone-numbers.ts`).
- The people selected under Telephony see a card: contact, company, last mail, next event, “Answer”
  – also as Web Push.

### Answering in Kontext

Kontext gives the call a room and tells the box “answer”.

- Only then does Asterisk dial LiveKit SIP (`<uuid>@…`, the dispatch rule turns it into the room
  `kontext-phone-_<uuid>`) and connect the caller – until then the desk phones keep ringing, and
  whoever picks up first has it.
- If someone picks up on a desk phone, the call shows in the list as “Answered on the phone” (cause
  26), otherwise as “Missed”.

### Calling out

“Call” on the contact or on the Phone page: Kontext creates the call and room, the person joins the
room, and the box first dials LiveKit SIP (that room) and then the number through the phone system
(national with 0, abroad with 00).

A keypad sends tones (DTMF) for voice menus.

### End of a call

A call ends:

- in Kontext (the box hangs up, with all lines dialed in);
- by the caller (the box reports the end);
- when the person leaves the room, say because the tab is closed (LiveKit's webhook), and nobody is left.

The outside line reports its end itself, wherever it currently is (ringing, in the room, on hold, on
voicemail): a hangup handler (`kontext-ended`) instead of the `h` extension per context. An outgoing call that
is not answered reports its end through the line into the room (`kontext-out-ended`, reason from
`DIALSTATUS`).

## Connection and setup { #verbindung }

### No open ports at the customer's site

The box opens a WebSocket connection to Kontext (`/api/phone/box`) and keeps it open.

- Kontext sends it the whole target state (registration with the phone system, access to LiveKit
  SIP) with a version; the box writes Asterisk's configuration from it
  (`box/agent/asterisk-config.ts`) and reports calls back: ringing, answered, ended (with a Q.850
  cause).
- Events carry a sequence number; after a disconnect the box resends what Kontext has not confirmed.
- Without Kontext it keeps making calls with the last configuration (`/data/config.json`).

### Pairing

In the company administration under Telephony there is a code (valid for 30
minutes). The box exchanges it once for a token (`POST /api/phone/box/pair`); both are stored in
the database only as SHA-256. After 10 wrong codes in 15 minutes Kontext accepts none from the
same IP address for a while.

You give the box the code on its first start or on its status page
(`http://<box>:8089`), which otherwise only shows whether it is connected and registered with the
phone system (once paired it reloads every 5 seconds). The company administration likewise checks
every 3 seconds while a box is waiting, offline or not registered.

### Applying the configuration

The agent writes the files to `/etc/asterisk` and reloads Asterisk through the manager interface
(AMI, 127.0.0.1 only) with `core reload`; for that its user needs the `command` permission
(`box/entrypoint.sh`).

- If Asterisk refuses, the box reports an error for the configuration instead of reporting it as
  applied (`refusalOf`).
- Without “Cloud phone system” it resolves the registrar's name to IPv4 beforehand
  (`box/agent/registrar.ts`): `fritz.box` also points to the Fritzbox's IPv6 address, but the box's
  transports are IPv4 – otherwise Asterisk would never send the registration, and calls from the
  IPv4 address would match no endpoint.
- CI has Asterisk read the configuration with all features (`box/sample-config.ts`).

### Cloud phone system

With “Cloud phone system” on, the box looks up `_sip._udp.<registrar>` (SRV) for a registrar without
a port and sends to the target found there as the outbound proxy; the SIP URI keeps the provider's
account domain (`cloudRegistrar`).

- Behind the office router it answers to where packets come from (`rtp_symmetric`, `force_rport`,
  `rewrite_contact`) and registers every 60 seconds instead of every 300, so the router keeps the
  way back open.
- SIP runs over UDP only (`transport-udp`); a provider whose SRV record switches UDP off gets an
  error.

### LiveKit SIP

LiveKit SIP needs Redis (to coordinate with LiveKit). On startup Kontext sets up an inbound
trunk with a password (boxes only) and the dispatch rule (`server/phone/livekit-sip.ts`); the
company administration shows whether that worked.

## Who rings { #wer-klingelt }

### Who rings when

Everyone at once or in order (each person for a while, then everyone, `ringingFor`).

- The app computes the order itself from the start time and the plan (the card appears when it is
  your turn); Web Push goes to whoever's turn it currently is.
- The box also rings a mobile phone through the phone system after the set time (`Dial` in
  `kontext-in`, second line; if the time is beyond the ringing duration, it does not ring); if it
  picks up, the box reports “answered” with `forwarded` and the call shows in the list as “Answered
  on mobile”.
- As long as it is ringing, you can still answer it in Kontext (a redirect ends the `Dial`).

### Direct lines

Each additional number is another SIP device in the same phone system that only responds to that
number there; the box registers with each (`fritzbox-<id>`).

- Calls come in over the first endpoint (matched by address) and reveal their line through the
  dialed number, the user name (`contact_user`, in the dialplan `${EXTEN}` → `Line`).
- Kontext then rings only the people of that direct line (all at once).
- Whoever is on a direct line calls out with it: the agent sets `KONTEXT_OUT=fritzbox-<id>` on the
  originate.

### Opening hours

Checked by the box itself, so that they apply even without Kontext: at the start of every call
closed days, then the open periods, both with `GotoIfTime` in Europe/Berlin
(`box/agent/dialplan.ts`).

- Outside them it reports “closed” instead of “ringing” – Kontext creates the call without ringing
  and without Web Push as “Outside opening hours” –, plays the announcement and, if voicemail is on,
  records a message.
- Asterisk knows no years for days; so Kontext only sends days from today up to before the same date
  next year (a day further away would close the same date this year) and resends the configuration
  once a day. The company administration does not accept days that do not exist (“2026-02-30”).
- The holidays of the chosen federal state come from `src/lib/holidays.ts` (see
  [Holidays](architecture-calendar.md#feiertage)).

### Voice menu

After the opening hours the box picks up (`kontext-menu`), plays the announcement with
`Background()` and waits for a key.

- A key sets `KONTEXT_CHOICE` and rings (Kontext rings the people of that key, all at once, and
  shows the topic on the call) or leads to voicemail (through `kontext-in,mailbox`, which reports
  “mailbox” with caller and key, so that Kontext creates the call the message belongs to); without a
  key it rings as usual.
- Because the call is already answered by then, the box plays the ringtone itself
  (`Playtones(ring)`).

### Presence

Whoever is in a phone room or talking on a desk phone is “on a call” – that goes
out to everyone as `phone-people` (chat shows it on the person).

Do not disturb and Away (until a
time) are stored in `phone_status`; whoever is unavailable drops out of the ring plan
(`withoutUnavailable`, also with “in order”), gets no Web Push, and their desk phone does not ring
(the box gets a new configuration, also when “Away until” expires: with every configuration the
service sets an alarm for the next end, at most six hours, and after a restart it sends it
anyway when the box connects).

### Block list

Checked by the box at the very start, before opening hours and ringing: the
blocked numbers in every form the phone system can deliver them in (national, `+49`, `0049`, `49`,
`numberForms`), and withheld numbers if wanted. It reports “blocked” and rejects (cause 21);
Kontext puts the call in the list as “Blocked”, without ringing. At most 1000 numbers
(`MAX_BLOCKED_NUMBERS`), so that the configuration with all forms fits into the protocol.

### Emergency calls and short numbers

The box dials 110, 112 and other short numbers (115, 116117, 11880) as they are, through the phone
system – the same line as the desk phones (`dialTarget`).

With a Fritzbox, the phones on it keep working if the internet goes down.

## During a call { #im-gesprach }

### Transferring

A call lives in its LiveKit room, so transferring means changing who is in the room
(`server/phone/transfer.ts`).

- **To a colleague:** the call rings for them (`offeredTo`). If they answer, it is theirs and they
  join the room; as soon as LiveKit's webhook reports them there, the person handing over leaves.
- **To a number or a phone on the Fritzbox** (`**610`): the box dials it into the same room, over a
  second line of the phone system (two free lines needed). After it is picked up all three talk,
  until the person handing over presses “Hand over”; the other two keep talking through the room.
- **When the room ends:** Kontext remembers who from Kontext is in which room. If only one side is
  left (people in the room plus connected lines, `roomIsOver`), it hangs up the remaining lines –
  also when the caller hangs up and only the colleague's mobile would still be on.

### Hold, consultation, three-way conference

“Hold” sends the box `hold`: it redirects the outside line to `kontext-hold` (hold music), which
takes it out of the room; “Resume” (`resume`) dials the room again (`kontext-resume`).

- A held line still counts as a side, so the room does not end.
- “Add to call” is an offer like a handover, except that the call stays with the person asking
  (`offeredJoin`); whoever is in the room may hold and hang up.
- If colleagues are still on the call, the red button says “Leave call” and hangs nothing up.

### Recording calls

If the company administration allows it, the call window has “Record”. Kontext sends `record`; the box takes
the outside line out of the room (`kontext-record-call`), plays the announcement if one is selected (for
example “Dieses Gespräch wird aufgezeichnet”, “This call is being recorded”), starts `MixMonitor` (both
directions, `a` appends on a restart) and dials it back into the room.

- **Consent** is required by § 201 StGB. The announcement is optional (“No announcement”): without one,
  whoever records must get the caller's consent themselves.
- “Stop recording” sends `record-stop` (`StopMixMonitor`).
- At the end of the call `kontext-ended` reports the file as `Talk`, the agent uploads it (`PUT
  /api/phone/box/files/recording/<anruf>`), Kontext stores it with the call (`phone/recordings/`);
  the list shows “Recording m:ss” with the voice message player from chat (`VoiceMessage`; the
  browser's built-in one rearranges itself on Android on every load).
- It is not mailed.

## Voicemail, fax and tasks { #mailbox }

### Voicemail

If it is on, a call rings for as long as set, then the box picks up (`kontext-mailbox`): event
“mailbox” (the card in Kontext disappears), announcement, beep, `Record()` for up to two minutes.

- When the caller hangs up, the agent uploads the recording (`PUT
  /api/phone/box/files/voicemail/<anruf>`), and only then reports the end.
- Kontext stores it with the call (`phone/voicemail/`, playable in the list) and puts a mail with
  the recording into the chosen mailbox: with `Email/import` through the session of someone who may
  write there (`server/jmap-server.ts`), just like the tasks from rules.

### Announcements

Recorded in the company administration (MediaRecorder) or uploaded; the browser turns them into WAV
at 8 kHz, mono, 16 bit (`src/lib/wav.ts`), the server only checks them
(`server/model/phone-sounds.ts`) and stores them under their checksum next to the database
(`phone/sounds/`).

- The configuration tells the box which announcements it needs; it downloads each once
  (`/api/phone/box/files/sounds/<id>`, with its token) before applying the rest.

### Fax

One of the box's lines is the fax number (ideally a number of its own, so another IP phone).

- The box answers calls to it like a fax machine (`kontext-fax`, `ReceiveFAX` with res_fax_spandsp),
  reports “fax” and, at the end, the path; the agent makes a PDF with `tiff2pdf` and uploads it
  (`PUT /api/phone/box/files/fax/<anruf>`).
- Kontext stores it with the call (`phone/fax/`) and puts a mail with the PDF into the chosen
  mailbox, as with voicemail.

### Missed calls as tasks

If a board is selected in the company administration (a person's own or a shared mailbox's), a
missed call creates “Zurückrufen: &lt;Nummer>” (“Call back: &lt;number>”) there, due today and
linked to the call (`callbackTask`).

- If someone then talks to the number – a callback from Kontext, or the number's next call is
  answered –, the server checks the task off (`answeredCallbacks`).
- Withheld numbers get no task.

## Devices in the office { #gerate }

### Desk phones (Snom)

Register with the box, not with the phone system (PJSIP endpoint `desk-<id>`, the box is their
registrar).

- They fetch their settings from the box (`http://<box>:8089/snom/<mac>.xml`, `box/agent/snom.ts`):
  account, language, tones, time zone.
- The SIP password goes out only once, on the first fetch after creation (`box/agent/handed-out.ts`)
  – otherwise anyone on the office network could fetch the address with the MAC; later the phone
  keeps its password.
- They ring together with Kontext (`Dial` instead of `Wait`, each line its phones: a person's phone
  for that person's numbers, a shared one for the first); whoever picks up reports through
  `kontext-answered-here` with their endpoint.
- They reach each other by speed dial; calls to the outside go through the phone system (with their
  person's direct line) and appear in the list. Kontext reaches them by speed dial, also when
  transferring.

### Door intercom (Fritzbox only)

The Fritzbox's door intercom calls its phones through an internal number (usually
`**11`). When a call comes from it, it rings for the people chosen for it, with “Open door”: Kontext
sends the box `door-open`, it redirects the line to `kontext-door-open`, picks up, sends the code as
DTMF (`SendDTMF`) and hangs up.

With “Talk” you answer as usual.

## Statistics { #auswertung }

`GET /api/phone/stats` computes from the calls you may see
(`server/phone/stats.ts`): calls, answered and how quickly, missed (by weekday and hour in
Europe/Berlin), outside hours, messages, who answered.
