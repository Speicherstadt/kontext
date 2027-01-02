---
title: "Invitations and event details"
description: >-
  How Kontext sends and answers event invitations, shows them in mail, suggests locations and keeps
  notes of an event.
---

# Invitations and event details

How invitations travel and are answered, how locations are suggested and how notes are shown.

## Invitations { #einladungen }

Kontext sends invitations itself, not Stalwart. Stalwart's own mail (iMIP,
`crates/services/src/task_manager/tasks/imip.rs`) carries its logo and buttons pointing to
`https://<STALWART_HOSTNAME>/calendar/rsvp` (`crates/common/src/config/groupware.rs`); Caddy answers there,
not Stalwart, and only the Enterprise Edition supports a custom logo
([Company logo](architecture-company-texts.md#firmenlogo)). That is why in Stalwart under
`x:CalendarScheduling` **`httpRsvpEnable` stays off**, but scheduling itself (`enable`) stays on: it reads
the replies (REPLY) that come back.

**Sending** (`src/jmap/invitations.ts`): an event with attendees goes to Stalwart with
`sendSchedulingMessages: false`. Afterward the app compares the stored event before and after
(`src/lib/invitation-plan.ts`) and sends each attendee a separate mail from the organizer – as from the
“New mail” window, with `Email/import` and `EmailSubmission/set`; the copy is in “Sent”:

| What                                    | Who gets what                                 | iCalendar                       |
| --------------------------------------- | --------------------------------------------- | ------------------------------- |
| new event                               | everyone: “… is inviting you”                 | `METHOD:REQUEST`                |
| time, location, title, note, series changed | everyone except those who declined: “… changed the event” | `REQUEST`, `SEQUENCE` + 1 |
| new attendee                            | them: the invitation                          | `REQUEST`, `SEQUENCE` + 1       |
| attendee removed                        | them: “… removed you from this event”         | `CANCEL` only with them, `SEQUENCE` + 1 |
| event deleted                           | everyone: “… canceled the event”              | `CANCEL`, `STATUS:CANCELLED`    |

**When no mail goes out, or Stalwart sends it:**

- Replies, or who else is coming, do not count as a change.
- Past events get no mail (like Stalwart's `EventInPast`).
- Kontext only sends if you may send as the organizer (an identity with their address in the calendar's
  account). If you change an event in the shared calendar of a colleague who organizes it, Stalwart keeps
  sending.
- Accepting in your own calendar goes through Stalwart (REPLY to the organizer). Since Stalwart 1.1.0 this also
  works for events that Kontext entered from a mail without scheduling (`unscheduled_update` in
  `crates/groupware/src/scheduling/event_create.rs`); before that, no reply went out there.

**Who invites** (`organizerFor` in `src/lib/event-form.ts`): an event keeps its organizer. A new one in the
calendar of a shared mailbox gets that mailbox's address, otherwise the user's. Stalwart schedules an event
with the addresses of the account it is in (`account_info.addresses()` in
`crates/groupware/src/calendar/event/scheduling.rs`), and the members have the info@ identity; so the
invitation goes out from info@ and the replies come back there.

JMAP's `ParticipantIdentity` does not help with this: for a shared mailbox too, Stalwart only returns and
changes the user's own addresses there (`participant_identity_view` in
`crates/jmap/src/participant_identity/get.rs`; `set.rs` rejects another account).

### The mail and the iCalendar { #einladungsmail }

**The mail** (`src/lib/invitation-mail.ts`):

- HTML in the Kontext look (zinc colors, tables and inline styles for mail programs), the same details as
  plain text.
- The iCalendar twice: as `text/calendar; method=…` in `multipart/alternative`, so that Gmail, Outlook and
  Apple show their own buttons (RFC 6047), and as `invite.ics`.

**The iCalendar** is built by `src/lib/itip.ts` from the JSCalendar event Stalwart returns, because JMAP has
no export (in `crates/jmap-proto/src/request/method.rs` there is only `CalendarEvent/parse`, the other
direction, and an event has no `blobId`). It contains:

- `UID`, `SEQUENCE`, `ORGANIZER`, each attendee as `ATTENDEE;PARTSTAT=…;RSVP=TRUE`
- series with `RRULE`, `EXDATE` and one `VEVENT` per changed occurrence (`RECURRENCE-ID`), and the rule of a
  series with everything other programs write (`BYSETPOS`, `BYMONTH` …)
- all-day events as `VALUE=DATE`
- a `VTIMEZONE` for the time zone (`src/lib/ical-zone.ts`, from the browser's time zone data), with a yearly
  rule where it fits; otherwise (Israel, Egypt, Chile, Morocco) every transition until the end of the
  series, at the latest around 2100, for a series without an end ten years

**`SEQUENCE`:** Kontext increments it, on a change and when attendees join or leave: the app writes
`sequence` + 1 into the event. Otherwise someone who was removed and invited again would get an invitation
under the number of their cancellation, and Stalwart as well as other programs discard it
(`OutOfSequence`).

**Export of a whole calendar:** the same `VEVENT`s (`toCalendarFile`, without `METHOD`, each time zone
once). `CalendarEvent/query` with `inCalendar` and without `expandRecurrences` returns each series once. A
download via CalDAV would not be possible: Stalwart answers `GET` on a calendar collection with 405
(`crates/dav/src/calendar/get.rs`).

### Colleagues and the answer page { #antworten }

**Colleagues on the same server** get the same mail. Stalwart reads the `text/calendar` part
of every mail it delivers if the sender was signed in (`crates/email/src/message/ingest.rs`,
`itip_ingest`), and enters the event into their calendar – exactly how Stalwart's own invitations used
to arrive. They then accept in the calendar as before.

**Yes / No / Maybe** in the mail lead to `/rsvp?t=<token>&r=<antwort>`, a Kontext page without sign-in
(`src/features/calendar/rsvp-page.tsx`). Caddy leaves the token out of its log (`deploy/Caddyfile`).

- **Token:** the server signs it (`/api/invitations/links`, only for the organizer, who can read the event
  with their own token): HMAC-SHA-256 with a key derived from `BETTER_AUTH_SECRET`, for one account, one
  event, its UID and one attendee. It is valid until 60 days after the event (for series after the last
  occurrence, without an end a good year; `server/invitations/`).
- **Answer:** the page shows the event and enters the answer with the server's key (`STALWART_ADMIN_KEY`,
  `impersonate` like the company admin) as `participationStatus` at the organizer's, and for colleagues also
  in their own copy. Afterward it says “You accepted.”, and the answer can be changed.
- **Protection:** the page sends the answer, not merely opening the link, so a virus scanner that opens links
  in mails does not accept anything. Attempts are counted per address like sign-ins (`SIGN_IN_PER_MINUTE`).
- Without `STALWART_ADMIN_KEY` the invitations go out without these buttons.

**Mail programs and phones** (CalDAV) stay with Stalwart's scheduling: whoever invites from an iPhone
sends Stalwart's mail.

### Invitations in mail { #einladungen-in-der-mail }

A mail with an invitation carries the iCalendar object as `text/calendar; method=…` (RFC 6047) or as an
`.ics` file. The bar above the text (`src/features/mail/invitation-bar.tsx`) has Stalwart read it
(`CalendarEvent/parse`, which returns JSCalendar with the iTIP method in `method`) and looks in the mail's
account for the event with the same `uid` (`CalendarEvent/query`).

What the bar shows (`src/lib/mail-invitation.ts`):

- **`request`:** Accept / Maybe / Decline (with the previous answer, from the calendar if the event is there)
  and “Add to calendar”.
- **`cancel`:** “Remove from calendar”.
    - If the organizer cancels only one day of a series, the cancellation carries `RECURRENCE-ID` and Kontext
      removes only that day, as an exception in `recurrenceOverrides`.
    - If the calendar has a higher `SEQUENCE` than the cancellation, the organizer has invited again since,
      and the button is missing.
- **`publish`, or an `.ics` without a method:** only “Add to calendar”.
- **`reply` and your own invitations:** nothing; Stalwart enters those itself.

Also:

- A missing participation status counts as `needs-action` (RFC 8984 §4.4.6), and so does an unknown one
  (RFC 5545 §3.2.12), here as in the calendar, the bell and on the `/rsvp` page
  (`src/lib/participation.ts`). An organizer without one is listed as “Organizer”.
- The unnamed `text/calendar` part is not shown as an attachment.
- Only an event with a start counts as an invitation, not a task (`VTODO`) or an entry without `DTSTART`
  (`isAppointment`, `src/lib/local-time.ts`; the same for “Import from a file”).
- If the bar cannot be drawn, a line says so in its place and the mail stays readable (`CatchBoundary` of
  TanStack Router).

**Entering the event:** Stalwart only enters an invitation from outside by itself if DMARC passes **and** the
sender is in the contacts or `autoAddInvitations` is on (`ItipIngestor` in
`crates/groupware/src/scheduling/ingest/ingestor.rs`, `crates/email/src/message/ingest.rs`). Otherwise Kontext
creates the event.

**Kontext sends the reply itself** (`src/jmap/mail-invitations.ts`):

1. It writes the answer into the event with `sendSchedulingMessages: false`. If the mail carries a newer
   version, that is a higher `SEQUENCE`, it takes it over completely in the process.
2. It sends a mail to the organizer from the identity with your own address among the invitees, with one line
   of text and the iTIP `REPLY` as `text/calendar; method=REPLY` (`src/lib/invitation-reply.ts`; only UID,
   SEQUENCE, ORGANIZER and your own ATTENDEE with PARTSTAT, RFC 5546 §3.2.3), subject as with Outlook
   (“Accepted: …”). The copy is in “Sent”.

If the organizer has set `RSVP=FALSE`, no reply goes out. This also applies to events Stalwart entered
itself: it then does not send a second reply.

Why not Stalwart: up to Stalwart 1.0.3, a change to an event that the attendee had created via JMAP (without
`schedule_tag`) counted as a new event, for which only the organizer may send (`itip_create` and
`NotOrganizer` in its `crates/jmap/src/calendar_event/set.rs`). Since 1.1.0 Stalwart sends the reply for this
itself (`unscheduled_update` in `crates/groupware/src/scheduling/event_create.rs`), but in English (“Accepted: …
at 10:00 AM”), without a copy in “Sent” and not from the chosen identity; so, as with invitations, Kontext sticks with its own mail.

## Locations in events { #orte-im-termin }

While you type, the “Location” field (`src/features/calendar/place-field.tsx`) suggests places, like the
“Attendees” field: arrow keys, Enter; Escape closes the list and not the event. Free text stays as it is; a
suggestion writes a single-line address into the field (JSCalendar `locations`, RFC 8984 – only the name, as
before).

- **Where from:** after a short typing pause (from three letters on) the app asks the Kontext server,
  `GET /api/places?q=…` (`server/places/routes.ts`, signed in only). It asks
  [Photon](https://github.com/komoot/photon), komoot's place search on OpenStreetMap
  (`https://photon.komoot.io/api/?q=…&limit=5&lang=de`), with its own user agent, a four-second timeout and
  at most 120 characters. From the GeoJSON response, `server/places/places.ts` builds the line “name, street
  house number, postal code city” (without duplicates, the country only outside Germany).
  If Photon does not answer or answers nonsense, there are no suggestions – the field stays a text field.
- **Privacy:** the browser only talks to Kontext (`connect-src 'self'` stays), so people's IP addresses do
  not go to komoot. The typed place, however, goes from the Kontext server to Photon – with the server's IP.
  If you do not want that, set `PLACES_URL=` (empty: no suggestions) or run your own Photon and enter its
  `/api/` ([Installation](installation-modules.md#ortsvorschlage)).
- **Open in Maps** (`src/lib/maps.ts`): a plain link, no map and no map library in the app. On iPhone, iPad
  and Mac `https://maps.apple.com/?q=…`, otherwise
  `https://www.google.com/maps/search/?api=1&query=…`; on the phone both open the maps app.
  It is not offered for meeting links and other web addresses in the location, nor for the name of a
  video meeting (“Microsoft Teams-Besprechung”, as Outlook writes it, “Zoom Meeting”, “Online”).

## Notes of an event { #notizen-eines-termins }

An event's notes are JSCalendar `description` (RFC 8984). With `descriptionContentType: "text/html"` they
are HTML. Such notes come from:

- iCalendar's `STYLED-DESCRIPTION`, which Stalwart reads that way (calcard, `jscalendar/import/convert.rs`).
- Outlook: from Stalwart 1.3, events it writes over EWS, MAPI or ActiveSync keep their HTML, such as a Teams
  invitation with its “Join” link and dial-in numbers (`src/lib/event-description.ts`).

Google Calendar writes HTML into a `DESCRIPTION` that counts as plain text, without `ALTREP` or
`X-ALT-DESC`. Such notes are taken for HTML when all of this holds:

- every `<` in them opens one of Google's tags (`<b>`, `<br>`, `<a href>`, `<ul>`, `<html-blob>` …)
- there are at least two
- one of them is `<html-blob>` or a link with an address

Their lines of text (the details of a Meet call) become `<br>`, and the addresses in them links. Text that
quotes tags (`with <b>bold</b>`, `with <br>`) or has angle brackets of its own (`<Name>`, `a < b`) stays
text; so does Google HTML with neither a wrapper nor a link, which then shows its tags.

**Shown** in the event and on the answer page of an invitation (`src/features/calendar/event-notes.tsx`):

- **HTML** like a mail: cleaned by the same sanitizer (`sanitizeMailHtml` in `src/lib/html.ts`), in a
  sandboxed frame without scripts and with the mail's CSP, links in a new tab (`rel="noopener noreferrer"`).
  The frame with its link guard (`MailFrame` in `src/components/mail-frame.tsx`) is the one normal,
  decrypted (PGP, S/MIME) and confidential mails use; the guard watches every document the frame loads.
  Pictures from the internet are not loaded and not shown.
- **Text:** web addresses are links, drawn in the page itself and watched by the same guard
  (`useLinkGuard`).
- **Text with labelled links** (`Text<https://…>` or `Text <https://…>`, from a Teams invitation that came by
  mail, or notes Kontext saved as text): a link with that text and without the long address. Such notes are
  shown in the frame, so the link guard asks before a link whose text names another domain than it leads to
  (`labelledLinksHtml`).
- **Long notes** (a Teams invitation with its dial-in numbers) are folded after about seven lines, with
  “Show more” / “Show less” (`aria-expanded`), so the buttons below them stay in reach on a phone
  (`src/features/calendar/collapsed-notes.tsx`); focus moving into them unfolds them.
- **Edited** as text: the form shows the HTML's text with each link's address behind its text
  (`Join <https://…>`). Saved with the notes unchanged, the HTML stays as it was; changed, the notes are
  saved as that text with `descriptionContentType: "text/plain"`. A duplicate keeps them the same way.
- **Sent:** the invitation mail and iCalendar's `DESCRIPTION` (plain text, RFC 5545) carry the text.
