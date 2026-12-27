---
description: >-
  How Kontext is built: the React app, the Kontext server (Bun, Hono, Better Auth, SQLite),
  Stalwart via JMAP, Caddy, LiveKit, the phone box and Schreibzeug – and how each feature
  is built on top of them.
---

# Architecture

```mermaid
flowchart LR
  Browser["Browser / phone<br>Kontext (React SPA)"] -->|HTTPS| Caddy
  Caddy -->|"App, /api, /jmap, /mcp, WKD"| Server["Kontext server<br>(Bun, Hono, Better Auth)"]
  Agenten["AI agents (MCP)"] -->|"/mcp, OAuth"| Caddy
  Server -->|"JMAP with token"| Stalwart
  Server --> SQLite[("Sessions, tasks, chat, telephony")]
  Caddy -->|"/rtc"| LiveKit["LiveKit<br>(calls)"]
  Browser -.->|"Audio and video<br>UDP 7882, TCP 7881"| LiveKit
  LiveKit -->|Webhooks| Server
  Box["Phone box in the office<br>(Asterisk + agent)"] -->|"WebSocket"| Server
  Box -->|"SIP, RTP"| SIP["LiveKit SIP"] --> LiveKit
  Caddy -->|"dokumente.firma.de"| Schreibzeug["Schreibzeug<br>(documents)"]
  Schreibzeug -->|"OpenID Connect"| Server
  Caddy -->|"/dav, /.well-known (except OAuth and WKD)"| Stalwart
  Clients["Mail programs, phones"] -->|"IMAP, SMTP, CalDAV, CardDAV"| Stalwart
  Internet["other mail servers"] -->|SMTP 25| Stalwart
  Stalwart --> Daten[("RocksDB volume")]
  Daten -->|Restic, nightly| S3[("S3 with Object Lock")]
```

## The parts { #die-teile }

- **Stalwart** (Community Edition, AGPL, version 1.2; Enterprise with a license works the same way, see
  [Company admin](#firmenverwaltung)) is mail, calendar and contacts server in
  one. Since 0.16 the whole configuration lives in its database; on disk there is only
  `config.json` with the storage location.
- **Kontext** is a single-page app. It speaks [JMAP](https://jmap.io): mail (RFC 8621),
  calendar (JSCalendar) and contacts (JSContact) over the same interface, push over the
  event stream.
- **The Kontext server** (Bun, Hono, Better Auth, SQLite) serves the app, handles
  sign-in and passes JMAP through to Stalwart. In doing so it inserts the session's Stalwart token;
  the browser knows neither password nor token. Because all sign-ins come from its single
  address, it throttles guessing itself (10 failed attempts per login name in 15 minutes, also
  for CalDAV; “jonas” and “jonas@firma.de” count together, and the same wrong password again
  does not count anew – so a phone with an old password does not lock out a whole office) and is on Stalwart's list of allowed IPs, otherwise Stalwart would ban it.
  A session ends only when Stalwart rejects the refresh token, not when it happens not to
  respond. Anything that changes something with the session cookie (POST, PUT, PATCH, DELETE) must come from
  Kontext's own pages (`Sec-Fetch-Site`, otherwise `Origin` or `Referer`; `server/csrf.ts` via
  `@speicherstadt/auth-security/origin`) – otherwise a page under the same domain, such as Schreibzeug,
  could send requests with the cookie. Better Auth checks the origin of the requests under `/api/auth` itself;
  signing out does more than Better Auth and checks it first (`server/wiring/sign-in.ts`). Client IP addresses for rate limits and `X-Forwarded-For` to
  Stalwart are resolved only through trusted proxies (`server/client-ip.ts` via
  `@speicherstadt/auth-security/client-ip`, configurable with `TRUSTED_PROXIES`), and Better Auth
  runs with the shared security baseline (`server/auth.ts` via `@speicherstadt/auth-baseline`:
  rate limits, blocked account routes, no implicit account linking or provider tokens in Better
  Auth's account table or cookies, single-line error logging).
  No foreign frame may show Kontext (`frame-ancestors 'self'`). `server/app.ts` assembles the
  server; the parts (sign-in, company admin, calls, tasks, agents …) are each wired up
  by one file in `server/wiring/`.
- **Caddy** gets the certificate and forwards everything to the server, CalDAV/CardDAV for
  mail programs directly to Stalwart (`/dav/cal`, `/dav/card` …, `/.well-known/caldav` and
  `carddav`); the rest of `/dav` is Kontext's task lists. Under `mta-sts.<domain>` it serves
  Stalwart's MTA-STS policy, under `openpgpkey.<domain>` Kontext's WKD.
- **LiveKit** (Apache 2.0, optional) carries the [calls](#anrufe) in the chat: an SFU that distributes audio, video
  and shared screens between the browsers.
- **The phone box** (optional, `box/`) sits in the customer's office: Asterisk and a small agent
  that register as a SIP device with the phone system (a Fritzbox or a cloud phone system) and bring
  calls into Kontext via **LiveKit SIP**
  (see [Telephony](#telefonie)).
- **Schreibzeug** (optional) is the [Documents](#dokumente) module, a separate service at its
  own address; Kontext is its identity provider.

## Shared mailboxes { #gemeinsame-postfacher }

In Stalwart a shared mailbox is a **group** with its own address. Every member sees
the group as an additional account in their JMAP session (`isPersonal: false`) – with folders,
mails and a sender address. Kontext shows these accounts under “Mailboxes”; whoever
replies there automatically writes as info@. The sender name then shows the person and the
mailbox, e.g. “Jonas Weber (Weber Haustechnik)” – so the customer, and every colleague in the shared
Sent folder, can see who replied.

The rights to a shared mailbox:

| Level                | In Stalwart                                                    | In Kontext                                                   |
| -------------------- | -------------------------------------------------------------- | ------------------------------------------------------------- |
| **Manage**           | Member of the group                                            | everything, send as info@                                     |
| **Read and send**    | Member of the group (Stalwart does not distinguish further)    | like Manage                                                   |
| **Read only**        | Folders shared via `shareWith` (`mayReadItems`, `maySetSeen`) | read; archive, delete, move are missing; replies from your own account |

Kontext adapts the toolbar to the folder's `myRights`. Anyone without a sender address
in the mailbox (Stalwart gives identities only to members) replies from their own account; the
reply then lands in their own Sent folder. The company admin sets both levels; “Read
only” shares all existing folders of the mailbox (not folders created later, except [Scheduled](#geplant) and
Snoozed, which Kontext creates with the shares of Sent and of the inbox, `src/jmap/role-folder.ts`).

Stalwart also lists the addresses of the groups you are a member of as identities of your
own account. Kontext nevertheless sends a mail written as info@ in your own mailbox
through the group's account (`src/lib/send-route.ts`): `EmailSubmission/set` reads
identity and mail from the request's account, and `onSuccessUpdateEmail` becomes an
`Email/set` in the same account (`crates/jmap/src/submission/set.rs`) – only a submission in info@,
with its identity, reaches info@'s Drafts and Sent. Members are allowed to do that
(`assert_is_member` in `crates/jmap/src/api/request.rs`). Uploaded files come along, because
Stalwart checks access to a blob against the signed-in user, not the account
(`crates/jmap/src/blob/download.rs`). A draft cannot move between accounts: if the
sender changes, the next save writes it in the new account and then deletes the old one
(`src/features/mail/draft-place.ts`). If the group's account returns no identities or lacks
Drafts or Sent, the mail stays in your own account.

“Keep sent mails” (`src/lib/sent-copy.ts`) is kept by the Kontext server per group in
`company_setting` (key `sentCopies`, only when different from the default `group`); every
signed-in user reads it via `GET /api/company/sent-copies`, the company admin sets it with
`PATCH /api/company/mailboxes/:id` (`sentCopy`). With `sender`, a mail from your own
mailbox goes through your own account and its identity – the sender name is then that of the
identity, because “Person (Mailbox)” belongs to mails that sit in the mailbox's Sent. In the
shared mailbox itself it stays with the group's account: whoever writes there is deliberately working
in the mailbox. With `both`, the app copies the mail right after submission with `Email/copy`
(RFC 8621 §4.7, `crates/jmap/src/email/copy.rs`) into your own Sent folder, marked read and
with a hidden keyword that points to the mail in the mailbox
(`src/jmap/sent-copy.ts`). Immediately rather than at actual sending, because a
held-back mail (“Undo”, “Schedule send”) already sits in the mailbox's Sent or Scheduled and
the app need not still be open hours later; if you take it back, `take-back.ts` deletes the
copy via this keyword, which Stalwart answers immediately from its cache (a search
for the Message-ID waits for the search index). If the copy fails, the mail is still
sent; the app just says so.

The server (tasks, categories, snippets, chat, DAV) does not read the level from the session's `isReadOnly`:
Stalwart (0.16 as well as 1.0) sends every additional account with `isReadOnly: false` and `isPersonal:
false`, even that of a colleague who only shares an address book. A member of a group is anyone
for whose account Stalwart sets `mayCreateCalendar` (or `mayCreateAddressBook`); for everyone else
`server/account-rights.ts` queries the folders via `Mailbox/get`: no folders, no mailbox;
write access goes to whoever the inbox gives `mayAddItems`.

### Own addresses { #eigene-adressen }

Stalwart creates one identity per address of an account, main address and aliases
(`crates/jmap/src/identity/get.rs`), and in doing so also lists all addresses of the groups you
are a member of (`build_account_info` in `crates/common/src/cache/principals.rs`). The own addresses
of a mailbox are therefore its identities without those of the shared mailboxes
(`src/lib/own-addresses.ts`, `src/mail-core/own-addresses.ts`). If your own mailbox has more than
one, it is named after the person (name of the main address's identity, in Stalwart the
account description).

The composer and the reply button take [who “I” am](mail.md#sicherheit) for `replyRecipients`
(`src/lib/addresses.ts`) from `useReplyAddresses` (`src/mail-core/reply-addresses.ts`). The composer
fills an answer only once the mailboxes, their identities, the own folders and the other mailboxes are loaded
or failed (`ready`).

Kontext reads which own address a mail went to from To and Cc; if none is there, from
`Delivered-To`, which Stalwart sets on delivery (`crates/email/src/message/ingest.rs`,
`addDeliveredToHeader`, on by default). An alias stays there as it is; Stalwart resolves a plus address
beforehand to the address before the plus (`rcpt_resolve` in `crates/common/src/network/mta.rs`); in To
and Cc Kontext cuts off the suffix itself (RFC 5233). For this the list also loads `cc` and
`header:Delivered-To:asText:all` (all, topmost first, RFC 8621 §4.1.3)
(`SUMMARY_PROPERTIES` in `src/jmap/mail.ts`). Reply and forward start with the
identity of this address (`startingIdentity` in `src/features/mail/composer-fill.ts`).

The badge alone also counts, for your own mailbox, the addresses of the
[other mailboxes](#weitere-postfacher) fetched into it, whatever their state: one whose sign-in
fails has still brought its mails (`badgeAddresses` in `src/lib/own-addresses.ts`,
`useBadgeAddresses` in `src/mail-core/own-addresses.ts`). They are no identities in Stalwart, so
the name in the sidebar, the identity of a reply and “First contact” keep to the own addresses. Until
the identities of your mailboxes have loaded, the badge has no addresses at all: otherwise the other
mailbox's address would count as the main one. `Email/import` keeps the fetched message as it is,
so a mail sent by Bcc carries the badge where the provider wrote `Delivered-To`.

### Assigning mails { #mails-zuweisen }

In a shared mailbox, “Assign” gives a mail to a person and checks it off as done.
This is stored on the mail itself, as shared **JMAP Object Metadata**
(draft-ietf-jmap-metadata, new in Stalwart 1.0): under Kontext's namespace
`kontext.firsttris.github.io` are `assignee` (the person's principal id, in Stalwart also
their account id) and `state: "done"`. Stalwart requires a vendor name in domain form for custom
namespaces (`crates/types/src/metadata/registry.rs`); it only patches into a namespace once
it exists, which is why Kontext always writes the whole one (`src/lib/assignment.ts`).

All members see the value (Email/get with `metadata/kontext.firsttris.github.io`), and
`Email/changes` reports it like any change, so it reaches the other windows via push. Stalwart
evaluates the filters itself (`crates/jmap/src/email/query.rs`): “Assigned to me” is
`metadataTextEquals` on `assignee` with your own id and not done, “Open” is everything not
done. The assignment lives with the mail, so also in the backup and when the mailbox is migrated;
Kontext needs no table of its own for it. In your own mailbox there is neither menu nor filter.
Resurfaced mails are not pinned to the top in these two filters, since they belong to
someone. Only those whose folder gives them `maySetMetadata` may write the assignment; “Read only”
does not give it, which is why the menu is missing there.

Archiving ticks off the open mails assigned to whoever archives them (`finishedByArchiving` in
`src/lib/assignment.ts`), in the same `Email/set` as the move, so both happen or neither. Mails
assigned to colleagues stay open; deleting a mail or marking it as spam leaves its assignment as it
is. Moving a mail into the Archive folder by “Move to …” or by dragging counts as archiving.
Archiving it while making a task from it does not tick it off (`keepAssigned`): the work is still to
be done. Stalwart wants `maySetMetadata` in every folder involved and otherwise refuses the move as
well (`crates/jmap/src/email/set.rs`), so without it Kontext only archives the mail. “Undo” opens
the assignment again, unless someone changed it since.

The menu offers only the members of the mailbox, plus whoever currently has the mail. JMAP does not name
the members of a group (the principal has none, `crates/jmap-proto/src/object/principal.rs`),
so the Kontext server reads them with its Stalwart key: `GET /api/company/mailbox-members`
gives every signed-in user the members of the mailboxes they are a member of themselves, without
disabled accounts (`server/company/mailbox-members.ts`). If the response is missing, e.g. without company admin, the
menu offers all people in the company.

### Internal notes { #interne-notizen }

Internal notes are stored like the [assignment](#mails-zuweisen), as shared JMAP Object Metadata on the mail
(`src/lib/mail-notes.ts`): author (principal id), time, time of the last change, text. The following was tried on
Stalwart 1.3.2:

- **One namespace per note** (`<id>.notes.kontext.firsttris.github.io`). A namespace can only be patched once it
  exists, so with one for all notes the first two written at the same moment overwrote each other, although
  Stalwart had confirmed both (8 of 20 attempts). With one namespace each, no confirmed note was lost,
  and an assignment and a note do not touch each other. Of several writes to the same mail at the same moment
  Stalwart turns some away (`forbidden`, “Another process modified this message”); Kontext repeats those
  (`src/jmap/mail-notes.ts`). As JMAP has no wildcard for namespaces, the app asks for all shared metadata of a mail.
- **Limits:** 8 KiB per namespace, 128 namespaces and 64 KiB per mail. Kontext allows 2,000 characters per note, so
  about 15 of the longest or well over 100 short ones fit; beyond that Stalwart refuses and the app says so.
- **Moving and copying:** within the mailbox the notes stay on the mail. `Email/copy` into another account takes the
  shared metadata along, so notes and assignment go with a mail moved from info@ to rechnung@ or into your own mailbox,
  where they can still be read. They are also in the backup.
- **Export:** the file of a mail (`.eml`, mbox, IMAP, forwarding as an attachment) does not contain metadata.
  Replying, forwarding and printing build on the mail's text and headers only, and the tools for AI agents
  hand on neither the assignment nor notes (`server/mcp/format.ts`).
- **Search:** the full text index does not contain metadata, and Stalwart offers only exact comparison for it
  (`metadataText` is “unsupported”).

**Who wrote it** is what the app stored, not something Stalwart vouches for: it does not record who set a metadata
value, and everyone who may write in the mailbox may write all of it. Kontext offers changing and deleting only for
your own notes, but a member with another JMAP program could change a note or write one under a colleague's name. So a note is
as trustworthy as the members of the mailbox, and no proof of who said what. Notes are shown as
text only, never as HTML. Writing needs `maySetMetadata` in every folder of the mail, as for the assignment.

### Mails open for too long { #offene-mails }

The period per mailbox is a company setting (`openDeadlines` in `company_setting`); every signed-in user
reads it with `GET /api/company/open-deadlines`, only the company admin changes it, and the audit log names the change.
Which mails are overdue is decided in one place for the app's mark and the server's reminder: `src/lib/open-deadline.ts`
turns “N working days ago” (Europe/Berlin, Monday to Friday, from eight) into a point in time, and
`overdueIn` in `src/lib/overdue.ts` takes the inbox mails of a conversation that arrived before it, unless they
or a later mail of the conversation were answered (`$answered`, or a mail in Sent) or done. A mail with `List-Id`,
`List-Unsubscribe`, `Precedence: bulk`, `list`, `junk` or `auto_reply`, or `Auto-Submitted` other than `no` does not count.
So a web form that marks its mails as automatic does not count either.

`server/overdue/reminder.ts` looks every five minutes. Like [Snoozed](#wiedervorlage) it reads with the
sign-in session of a member, not with the server's key, and it tells only people whose own session shows that they are
a member right now. The person in charge who is signed out or has lost the mailbox is therefore not
told, and nobody else is told in their place.

- **Once per mail:** instead of a list of mails told of, the server keeps one point in time per mailbox
  (`openDeadlinesTold`): every open mail that arrived before it has been told of. That limit only moves forward, so each
  run asks for what lies between the last and the new one. It survives a restart, and a new mail id after merged
  conversations does not matter. It is saved before the notifications go out: if the server stops in between, one is
  missing, but none comes twice. If nobody is signed in or Stalwart does not answer, it does not move, and
  the next run catches up. A mail that gets into the inbox later with an older date (moved, imported, back from Snoozed), is
  reopened or is given to someone else later only has the mark.
- **Load:** before eight and on weekends the limit does not move and nothing is asked. Otherwise a run asks for the few
  mails of the last minutes. One run reads at most the newest 500; with more, the notification says “at least”. Measured on
  Stalwart 1.3.2 with 5,000 mails in the inbox: 14 requests and about 25 ms for the first run,
  2 requests and about 1 ms for the ones after it.

### Moving between mailboxes { #verschieben-zwischen-postfachern }

“Move to …” shows the folders of all mailboxes, grouped by mailbox, the mail's own
first (`src/lib/move-targets.ts`); folders without `mayAddItems` are missing. Within one account
the app changes `mailboxIds` (`Email/set`). Into another account – e.g. from info@ into your own
folder “Steuerberater” (tax advisor) – it uses `Email/copy` with `onSuccessDestroyOriginal` (RFC 8620 §5.4,
RFC 8621 §4.7): Stalwart creates the mail there and deletes it here in the same request. The copy
only takes over keywords and date if you send them along; the app sends `keywords` and
`receivedAt` so that read and flagged state are preserved.

The mouse does the same: drag a row of the list onto a folder or a mailbox in the
sidebar (`src/features/mail/mail-drag.ts`, HTML drag and drop). Only mails from folders with
`mayRemoveItems` can be dragged; on the phone the menu remains.

Folders are reordered through `sortOrder` (RFC 8621 §2, `src/lib/reorder.ts`): the app numbers the
siblings and writes only what changed, in one `Mailbox/set`; where a dragged folder may land is
decided in `src/lib/folder-drop.ts`. Stalwart keeps the value on the folder, not per
person (`crates/email/src/mailbox/mod.rs`), and asks for `mayRename`; without it on every sibling
the menu does not offer it. JMAP has no order for accounts, so the order of the other mailboxes is
stored in Stalwart too, as **private** JMAP Object Metadata on the person's own inbox
(`mailboxOrder` in the namespace from [Assigning mails](#mails-zuweisen), `src/lib/mailbox-order.ts`):
only the person who wrote it sees it. It comes with the folders; `useMailAccounts` applies it, so what lists the mailboxes through it follows, such as the sidebar and “Move to”; calendar and
contacts sort by name.

So you can see where a mail lives, “Shared mailbox info@…” appears above the subject (for
handed-over mailboxes and those released via [deputy](#vertretung), “Mailbox of …”), the label in “All inboxes” carries the
group icon, and in the sidebar the folders of a shared mailbox unfold under its heading, below
“Mailboxes”, while your own mailbox's folders stay at the top. Every mailbox is one component,
`MailboxTree` in `src/features/mail/mailboxes-nav.tsx`, your own like the others; which folders it
shows and in which order ([Mail](mail.md#im-team)) is decided in `src/lib/mailbox-folders.ts`.
As in Bulwark
([`lib/compact-shared-mailbox.ts`](https://github.com/bulwarkmail/webmail/blob/e7657496eed6cff3e1d0b6a428143932594b0e44/lib/compact-shared-mailbox.ts)),
plus Snoozed; an empty Scheduled is hidden in your own mailbox too. Each mailbox and “Mailboxes” fold in and
out through one component (`src/features/mail/sidebar-section.tsx`), and folders with subfolders use the same state; it keeps per device (`localStorage`, until you sign out) only the parts
someone set differently from how they start, so one list covers those that start unfolded and
those that start folded in. The folder lists are the ones “All inboxes” loads anyway, so
unfolding costs no request.
Hairlines separate the combined folders, your mailbox, “Mailboxes” and the categories; inside a
mailbox, a fainter line separates the standard folders from its own folders. A mailbox's heading
is not a group: as large as the rows, in the text colour, as an account in Outlook or
Thunderbird; your own is a little bolder than the others, and “Mailboxes” stays small and grey.

## Images from the internet { #bilder-aus-dem-internet }

Images from the internet tell the sender that the mail was opened. The mail shows them
only on request (“Load”); “Always from …” remembers the sender on the Kontext server
(`image_senders`, `/api/image-senders`, per person on all devices). Allowed are addresses,
whole domains (`@firma.de`) and, on request, all senders from your own contacts
(`@contacts`), in the settings under “Password and security”. Images load immediately only if
the mail really comes from the sender (`src/lib/remote-images.ts`): a mail from outside must be verified for
the sender's domain (DMARC, or matching SPF/DKIM); one without any check
(imported, from colleagues) counts, one that failed never does – a forged sender
does not unlock images.

Blocked means: `sanitizeMailHtml` (`src/lib/html.ts`, CSS in `src/lib/mail-css.ts`) removes
every address the browser would fetch – `src`, `background`, `poster`, `href` of
SVG images, also `//host/…`, and in CSS `url(…)` and addresses in `image-set(…)` or in custom
properties (`--u: "…"`) in `style` attributes, in all other attributes that can be
CSS (SVG: `fill`, `mask` …), and in `<style>`; `@import` is dropped entirely – and counts them for
“Load”. For this the CSS is tokenized the way the browser reads it (CSS Syntax 3,
`src/lib/css-tokens.ts`: comments, escapes, open `url(` at the end), the addresses the way the
URL parser reads them (tabs and control characters are dropped). Whatever fetches nothing stays character for
character as it was: embedded images and fonts (`cid:`, `data:`), text such as
`content: "https://…"`; once the images are allowed, also all attributes except `style`. Behind that,
a Content Security Policy in the frame's document (`mailDocument`) forbids loading from
outside until the images are allowed; the print page (`src/lib/print.ts`) always forbids it.
The one exception is your own draft opened again: addresses that are in one of your own signatures stay
(`knownUrls`, `webAddressesIn` in `src/lib/signature-html.ts`), all others are blocked there too.

Every link of the mail – HTML's `<a>` and `<area>` and SVG's `<a>` alike – gets `target="_blank"` and
`rel="noopener noreferrer"`: SVG's `<a>` ignores the frame's `<base target="_blank">` and would
otherwise navigate the frame itself, or open a window that keeps `window.opener`.

## Delivery receipt { #zustellbestatigung }

A delivery status notification (DSN) comes from the mail server, not from the recipient (`src/lib/envelope.ts`,
`src/lib/dsn.ts`, `src/jmap/delivery-reports.ts`, `src/features/mail/delivery-reports.tsx`):

- **Requesting:** With the toggle in “New mail”, the `EmailSubmission` gets its own
  `envelope` (RFC 8621 §7): every recipient from To, Cc and Bcc with `NOTIFY=SUCCESS,FAILURE`,
  `mailFrom` with `RET=HDRS` (the report returns only the headers) and `ENVID` (RFC 3461).
  The mail gets its `Message-ID` from Kontext; its local part is the `ENVID`. Combined with
  “Undo” or “Schedule send”, `HOLDFOR`/`HOLDUNTIL` sits alongside.
- **Stalwart 0.16:** accepts the parameters and passes them to its SMTP session
  (`crates/jmap/src/submission/set.rs`); the queue writes the report
  (`crates/smtp/src/queue/dsn.rs`) – also for delivery within its own server, with
  `Original-Envelope-Id` and the mail's headers as `message/rfc822`. `dsnBlobIds` of the
  `EmailSubmission` stays empty; Kontext therefore looks for the reports among the mails.
- **Seeing:** Whether a sent mail requested a report is in its
  `EmailSubmission` (`EmailSubmission/query` with `emailIds`). The search looks for mails from the time of
  sending with its subject (Stalwart indexes the returned headers, not the
  status part), in pages of 50 up to 1000 mails – a failure report can come days later,
  after many mails with the same words; what is kept is whatever is a `multipart/report; report-type=delivery-status` and
  whose `Original-Envelope-Id` matches. A report itself shows its
  `message/delivery-status` part (RFC 3464) in readable form at the top: per recipient delivered, not delivered,
  delayed or relayed without confirmation, the time and the `Diagnostic-Code`; the part
  no longer appears among the attachments.
- **Limits:** Whether a foreign server sends a report is up to it; if it cannot do DSN,
  the last server that can reports “relayed without confirmation” (`relayed`).
  Encrypted and signed mails (which Kontext builds itself and sends via `Email/import`)
  do not request a report. A mail without a subject looks for its report among the first 50 mails
  after sending.

## Exchange and ActiveSync (beta) { #exchange-und-activesync-beta }

Besides JMAP, Stalwart 1.2 also offers EWS, MAPI over HTTP, ActiveSync and Autodiscover on
the same mailboxes, calendars and contacts (`x:Exchange` in
`crates/registry/src/schema/structs.rs`, routing in `crates/common/src/config/exchange.rs` and
`crates/http/src/request.rs`). The company admin toggles `x:Exchange.enable` and reloads the
settings with `ReloadSettings` (`server/company/exchange.ts`); when the switch is off,
Stalwart rejects EWS, MAPI, OAB and ActiveSync, while `/autodiscover` keeps answering classic
IMAP/SMTP autodiscover (`crates/http/src/request.rs`). Caddy passes `/autodiscover`,
`/EWS`, `/mapi`, `/oab` and `/Microsoft-Server-ActiveSync` through to Stalwart without buffering (`flush_interval -1`).

Rules that Outlook creates over Exchange are stored by Stalwart as `x:MailRule` in the script `managed`;
Kontext's own rules script includes `managed` (`server/rules/filters.ts`), so that both
rule sets can run side by side (still to be tested with real clients).

## Read receipt { #lesebestatigung }

Kontext uses JMAP MDN per RFC 9007 (Stalwart 1.2: `MDN/send` and `MDN/parse`, capability
`urn:ietf:params:jmap:mdn`; `src/lib/mdn.ts`, `src/jmap/receipts.ts`,
`src/features/mail/receipts.tsx`):

- **Requesting:** “Request read receipt” under “More actions” in the “New mail” window sets
  `Disposition-Notification-To` to your own address.
- **Answering:** A mail with the request shows “… is asking for a read receipt” with
  “Send” and “Don’t send” – never automatically. On sending, Kontext calls `MDN/send` with the
  matching sender identity (`identityId`) and `onSuccessUpdateEmail` for `$mdnsent`;
  Stalwart builds the `multipart/report` format and sends the receipt without a copy in
  “Sent” (`crates/jmap/src/mdn/send.rs`). On declining, Kontext sets `$MDNSent` directly.
  Stalwart returns keywords in lowercase; comparison is case-insensitive.
- **Seeing:** A sent mail with the request shows “Read by … · time”. A receipt
  names the mail in `In-Reply-To`/`References` – or, with some programs, only in the
  `Original-Message-ID` field of its report part (RFC 8098 §3.2.5), often under a different subject
  (“Read: …”, “Gelesen: …”, “Zur Kenntnis genommen”). Stalwart indexes neither these headers nor
  the report part (`crates/email/src/message/index/search.rs`: `Headers` only when specifically
  turned on). So the search looks, from the time of sending, for mails **from one of the recipients or
  with the subject** (up to 20 recipients, in pages up to 500 hits, like the delivery reports via
  `src/jmap/search-pages.ts`); what is kept is whatever is a receipt (`Content-Type`) and names this
  mail. If the headers do not name it, Kontext reads the reports in a batch via
  `MDN/parse`.
- **Filing quietly:** Incoming receipts for your own sent mails belong with the sent
  mail, not in the inbox. For every mailbox you may remove mails from (your own
  and shared ones), the app checks on every change for unread receipts from the last
  14 days in the inbox (`QuietReceipts`, `receiptsToFile`; the newest 100 first, so that
  other unread mails do not hide new receipts), reads their report part and
  compares with the newest 200 sent mails to their senders. Only a receipt that
  names a mail in “Sent” that itself asked for a receipt moves, marked read, to the
  archive (created as when archiving, if there is none yet). Everything else – a mail that
  merely looks like a receipt, one for an unknown mail – stays where it is. This
  happens in the open app, not on the server: Sieve could only go by appearance
  and could not check a sent mail.

## Unsubscribing from newsletters { #newsletter-abbestellen }

If a mail has `List-Unsubscribe` (RFC 2369), “Unsubscribe” appears next to “Show details”
(`src/features/mail/unsubscribe.tsx`, path: `server/unsubscribe/unsubscribe.ts`).
An entry that cannot be read, or a `mailto:` that does not name exactly one address, does not count; the
next usable one applies. The ways, best first:

- **With one click** (RFC 8058: an https address and `List-Unsubscribe-Post:
  List-Unsubscribe=One-Click`): The Kontext server sends the POST, because the browser may not post to
  foreign sites (`/api/unsubscribe`). It reads the address from the mail itself, with
  the signed-in person's access – so nobody can point it at other addresses. Only
  https, only addresses on the internet (none from internal networks, `private-address.ts`), one attempt,
  no redirects, ten seconds.
- **By mail** (`mailto:`): The app sends the unsubscribe mail from the address the
  newsletter went to (info@ for the newsletter to info@), with subject and body from the link.
- **On the website:** It opens in a new tab. The dialog names its host first, in red if the check
  for links (`checkLink`) finds it suspicious.

Afterwards the mail carries the keyword `kontext.unsubscribed` (“Unsubscribed”) and can, if you want,
go straight to the trash.

## Sender check { #prufung-des-absenders }

When a mail arrives from the internet (port 25), Stalwart checks the sender and writes the
result as `Authentication-Results` (RFC 8601) at the top of the mail, plus `X-Spam-Score`
(`crates/smtp/src/inbound/data.rs`, `crates/spam-filter/src/analysis/score.rs`). The app fetches these
headers with `header:…:asText:all` and takes the **topmost** one each time: without `:all` JMAP would return the
bottommost (RFC 8621 §4.1.3), and everything below Stalwart's header came with the mail and can
be forged by the sender. Mails without this header did not come from outside (from colleagues via
your own server, or from a migration); they are not rated.

With Stalwart Enterprise and the [AI spam filter](installation.md#ki-spamfilter) turned on, there is
also `X-Spam-AI` with the language model's verdict (`phishing; p=0.93; confidence=0.88; …`,
`crates/spam-filter/src/analysis/ai/verdict.rs`). Stalwart does not remove a header of the same name
that the sender sends along, and only asks the model for borderline mails – so “the topmost”
is not enough here. On delivery Stalwart puts a block above the mail
(`crates/smtp/src/inbound/data.rs`, `crates/smtp/src/queue/spool.rs`): its `Received`,
`Authentication-Results`, `Received-SPF`, then `X-Spam-Result`, `X-Spam-AI`, `X-Spam-Score`
(`crates/spam-filter/src/analysis/score.rs`). So the app fetches all headers in their order
(`headers`) and takes `X-Spam-AI` only if it sits between `X-Spam-Result` and the first
`X-Spam-Score`, below a `Received` with only these headers in between
(`src/lib/spam-ai.ts`); a copy from the sender always sits below Stalwart's `X-Spam-Score` and
does not count, not even in the details. Next to the sender the app only shows phishing,
malware, spam, advertising and “unsure”.

The rules are in `src/lib/sender-check.ts`:

| Warning                                           | When                                                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| “The domain … looks like …”                       | Sender or `Reply-To` under a domain that only looks like an own or partner domain (below); any mail   |
| “The name belongs to …”                           | The sender's name (or an address in it) is a colleague's, the address is not under an own domain; any mail |
| “claims to be from weber-haustechnik.de”          | Sender from your own company (domain of one of your own mailboxes), but from outside and not verified |
| “Sender not verified”                             | DMARC failed, or SPF hard-failed without a valid DKIM signature                                        |
| “Replies go to …”                                 | `Reply-To` is under a different registered domain than the sender – a pattern in invoice fraud         |

Lookalike domains (`src/lib/lookalike.ts`) are checked against the domains of the accounts in the JMAP session and,
from `/api/company/external-hint`, the company's own and partner domains, whether the hint “External” is on or not.
A domain that is one of them, lies below one or has the same registered name with ending (`shop.firma.de` for
`firma.de` or `mail.firma.de`; from the Public Suffix List as for links, see “Where a link leads” in [Mail](mail.md#sicherheit), so
`evil.github.io` is not `firma.github.io`) is never a lookalike, nor is a trusted domain or one below it, but only on
a mail whose verified sender lies under it (`trustedFor` in `src/lib/sender-check.ts`), so that nobody else can use it:
a `Reply-To` under a trusted domain still warns when the sender is under another. Otherwise it is
one when, compared as skeletons of UTS #39 §4
(characters that look alike count as the same, IDN labels decoded first, RFC 3492; a domain with an invalid `xn--`
label or longer than 253 characters is compared both as it stands and as it reads):

- the registered name with its ending is the same as a protected one's, or the whole domain contains that as labels
  (`firma.de.example.com`);
- or, if the protected name has five characters or more, the name is at most one edit away (two from nine on,
  Damerau-Levenshtein), the same without hyphens, or the same with a word before or after it
  (`firma-rechnung.de`), under any ending.

The table of lookalike characters (`src/lib/confusables.ts`) is generated by `dev/confusables.ts` from Unicode's
`confusables.txt`, only characters that look like ASCII letters or digits. The Public Suffix List
(`src/lib/public-suffix.ts`, ICANN and private sections) comes from `public_suffix_list.dat` and is updated with
`bun dev/public-suffix.ts && bun run format`. For the sender alone, the list and the
mail's header show the same check as a red “Lookalike domain” instead of “External”
(`src/features/mail/external-mark.tsx`).

A colleague's name from a foreign address (`src/lib/colleague-name.ts`) compares the sender's display name (RFC 5322
§3.4) with the full names of the JMAP principals of type `individual` (Stalwart's `description`), as sorted words
without case, accents and punctuation, with lookalike characters resolved (the skeleton above) and the name read as it
is drawn: compatibility forms such as a fullwidth `＠` in their base form (NFKC; a symbol it would turn into letters,
such as `™`, still separates words), invisible characters dropped and Hangul fillers as spaces. Bidi controls (LRE, RLE,
PDF, LRO, RLO, LRI, RLI, FSI, PDI, LRM, RLM, ALM) are neither drawn nor compared: wherever the app shows the name of a
sender or recipient (`displayName` and `fullAddress` in `src/lib/format.ts`, printing, push notifications), it leaves
them out (`withoutBidiControls` in `src/lib/bidi.ts`), so `‹RLO›rebew sanoj` appears and is compared as `rebew sanoj`
instead of being drawn as `jonas weber`. Umlauts count as both `ae`, `oe`, `ue` and `a`,
`o`, `u`, `ß` as `ss`; additions in round or square brackets and common titles and salutations at the start (Dr., Prof.,
Dipl.-Ing., Herr, Frau, Mr., Mrs., Ms.) don't count. Nothing beyond that: no typo distance, no `I` for `l`, no
nicknames. Names of one word, or of more than six, don't count. An address under the company's own domains (the
session's accounts and `x:Domain`, without partners) never counts as foreign: JMAP lists no aliases, and a forged own
address from outside already gets the warning “claims to be from”. The list and the mail's header show it as a red “Name
mismatch” instead of “External”; “Lookalike domain” comes first. A known limit: services that send in a colleague's name
from their own address (GitHub's `notifications@github.com` with “Jonas Weber”) match too, and nothing exempts them.

A sender is verified if DMARC did not fail and either DMARC passed or SPF or DKIM passed for a domain aligned with its
own: relaxed alignment (RFC 9989 §4.4, formerly RFC 7489 §3.1), the same organizational domain. Stalwart finds it for
DMARC by the DNS tree walk; without DNS, Kontext determines it from the Public Suffix List (`src/lib/public-suffix.ts`,
ICANN and private sections), as for lookalike domains above (`bounce.firma.de` verifies `news.firma.de`, `andere.co.uk`
does not verify `firma.co.uk`, nor `evil.waw.pl` `firma.waw.pl`, nor `evil.duckdns.org` `bank.duckdns.org`). Text longer
than 253 characters or an address literal is no domain and aligns with nothing. An SPF “softfail” alone does not warn,
because forwarded mails often have it; “not set up” is common for small companies and only appears in the details.

As in DMARC (RFC 9989 §4.4.2), SPF counts only for the MAIL FROM identity (`smtp.mailfrom`); a result for the HELO
name alone (`smtp.helo`) is ignored. Stalwart checks both by default and then always writes `smtp.mailfrom` too, so a
HELO result alone only appears with the MAIL FROM check turned off. For an empty MAIL FROM (a bounce) Stalwart checks
`postmaster@<HELO>` but writes `smtp.mailfrom=<>` (mail-auth, `src/auth_results.rs`), which names no domain: such a
mail is verified only by DMARC or an aligned DKIM signature, not by SPF.

“First contact” (`src/lib/first-contact.ts`) uses the same header: only a mail with
`Authentication-Results` on top, from no colleague (principal), own address or contact, can be
one. For each such sender among the loaded mails of the list the app asks once whether the account
has an older mail from or to the address: an `Email/query` with `from`/`to`/`cc`/`bcc` and
`before`, `limit: 1` (RFC 8621 §4.4), about the sender's oldest loaded mail; with
`inMailboxOtherThan` the spam folder, so a mail that lies only there is no contact (the trash still
is one). The rows ask together (`src/lib/batched.ts`), so loading a page costs one request, one more
for every further 16 senders (Stalwart's default `maxMethodCalls`), and the answers are cached per account, address and date;
the reading pane reuses them. Stalwart answers these filters from its full-text index
(`crates/email/src/message/query/filter.rs`), which it fills in the background: a reply sent
seconds ago may not count yet.

“Mark as spam” (`!`) moves the mail to the spam folder and sets `$junk`, “Not spam”
brings it back to the inbox and sets `$notjunk` (IANA keywords, RFC 8621 §2). Stalwart learns
from both, from the move and from the keyword (`crates/jmap/src/email/set.rs`).

Archiving, moving to the trash, spam/not spam and moving within a mailbox
are an `Email/set` that takes one folder out of `mailboxIds` and adds one. “Undo” in
the notice afterwards does the same in reverse
(`reverseMove` in `src/lib/undo-move.ts`): the mails go back to their folder, keywords that were set
are removed and removed ones set – so after spam, `$notjunk` as with “Not spam”.
Other folders of a mail stay untouched, and a mail that has since been moved elsewhere
or permanently deleted stays where it is (`stillMoved`, after an `Email/get` of its
`mailboxIds` and its assignment, which “Undo” [opens again](#mails-zuweisen)). Permanent deletion (in trash and spam) and moving to another
mailbox (a copy with new ids) cannot be undone.

“Report as phishing” creates a mail to the address from the company admin (`company_setting`
`phishingReport`, `GET /api/company/phishing-report`) in the drafts, with the reported mail
as a `message/rfc822` attachment via its blob, and sends it with `onSuccessDestroyEmail` (RFC 8621
§7.5): after sending it is deleted, nothing remains under “Sent”. Then the mail goes to spam as
with “Mark as spam” (`src/jmap/phishing-report.ts`).

“Show details” below the sender expands sender, recipients, reply-to, date, size,
attachments and message ID, alongside the individual checks (SPF, DKIM, DMARC, reverse DNS)
and the spam rating (`src/features/mail/message-details.tsx`).

## Company admin { #firmenverwaltung }

Under *Settings → Company* the boss manages employees and shared mailboxes. This does not go
through JMAP with the session's token, but through the Kontext server (`/api/company`,
`server/company/`): it talks to Stalwart's management objects (`x:Account`, `x:Role`, `x:Domain`)
with its own API key and allows only what the company admin needs.

- **Who may:** Accounts with the Stalwart role `Firmenverwaltung (Kontext)` in addition to the role
  *User*. The role has no rights in Stalwart, it is only the marker; Kontext creates it
  on first use. Your own account cannot take the right away from itself and cannot
  disable itself.
- **Whom it shows:** Users with the role *User* (with or without the marker) and groups with the
  default role. Stalwart's admins and accounts with other roles stay with the operator.
- **Creating:** Kontext generates an initial password (four groups of four without confusable
  characters, 80 bits) and shows it once. New accounts get German and Europe/Berlin.
- **Disabling** takes the `authenticate` right from the account: no more sign-in to Kontext, IMAP,
  SMTP or DAV, but mails to the address keep arriving. Kontext also ends all of the person's
  sessions, likewise after a new password.
- **Additional addresses** are Stalwart's aliases (`aliases`), only in the server's domains.
- **Stalwart edition:** Community and Enterprise are the same program; a license key in
  Stalwart unlocks Enterprise. Stalwart says which one is running in `GET /api/account` (`edition`:
  `enterprise` with a valid license, otherwise `community`; `crates/http/src/auth/permissions.rs`).
  The server asks with its key and remembers the answer for ten minutes, after an error
  for one (`server/company/edition.ts`); every signed-in user reads it at
  `GET /api/company/edition`, the company admin shows it under *Employees*. Kontext needs
  Enterprise for nothing; whatever only Stalwart Enterprise can do, the app offers only once the
  license is active (`useStalwartEdition`, `src/company-core/edition.ts`).
- **Masked addresses** are Stalwart's `x:MaskedEmail`
  (`crates/registry/src/schema/structs.rs`). The app asks Stalwart directly with the session's
  token, not with the server's key: the role *User* has `sysMaskedEmail*`
  (`crates/common/src/auth/permissions.rs`), and Kontext's scope `full` includes it
  (`SETTINGS` in `crates/common/src/auth/oauth/scope.rs`); so Stalwart sees only the addresses of
  your own account. Stalwart makes the address: prefix (random or `emailPrefix`), dot, a
  checked identifier, `@` and the account's domain
  (`crates/jmap/src/registry/mapping/masked_email.rs`, `crates/common/src/network/masked.rs`).
  Mail is delivered as long as `enable` is on and `expiresAt` has not passed; otherwise Stalwart rejects the
  recipient (`crates/common/src/network/mta.rs`). `expiresAt` is fixed from creation. Since
  Stalwart 1.1.1 they are part of every edition; before that they were Enterprise, and without a license
  Stalwart answers `forbidden` (`crates/jmap/src/registry/mod.rs`). The app always shows the item
  and says on the page what is missing when Stalwart answers that way
  (`src/features/settings/masked-email-section.tsx`).
- **License:** With Enterprise the company admin shows the license usage
  (`GET /api/company/license`, only for the company admin, without a license `{ license: null }`;
  `server/company/license.ts`). Stalwart has no route with the license data. The server counts
  used seats like Stalwart's `can_create_account` (`crates/common/src/enterprise/mod.rs`): every
  account, i.e. employees, shared mailboxes (groups) and the Kontext server's account, via
  `x:Account/query` with `calculateTotal`. Limit, expiry and domain are only in the key itself
  (`LicenseKey`, `crates/common/src/enterprise/license.rs`); `x:Enterprise/get` only reveals it with
  `sysEnterpriseGet` and `includeSecrets` turned on, otherwise as “****”. Then the
  company admin shows only the used mailboxes.
- **Server health** (Enterprise): `GET /api/company/server-health?period=day|week`
  (`server/company/server-health-routes.ts`) answers 403 as long as the edition is not Enterprise;
  Stalwart rejects `x:Metric` and `x:Trace` without a license anyway
  (`crates/jmap/src/registry/mod.rs`). Otherwise the server reads the metrics with its key
  since the start of the period (`x:Metric/query` by `timestamp` and name, then `x:Metric/get` in
  chunks of 500). Stalwart writes them every collection interval (hourly): counters as the increase
  since the last time, gauges such as `queue.count` as the current value
  (`crates/common/src/telemetry/metrics/store.rs`). `server/company/server-health.ts` sums
  `message-ingest.ham`, `message-ingest.spam`, `queue.authenticated-message-queued` and
  `queue.dsn-queued` per hour (24) or Berlin day (7), plus `auth.failed` and
  `security.authentication-ban`. The delivery problems come from the traces of the last 200
  delivery attempts (`x:Trace` with `event` `delivery.attempt-start`): `delivery-problems.ts` takes
  the last word per recipient – `delivery.failed`, `delivery.dsn-perm-fail`,
  `delivery.rcpt-to-rejected` (from code 500 permanent) and relatives – with `details` or `reason`
  and `hostname`. Whether Stalwart records anything at all is said by `x:MetricsStore` and `x:TracingStore`
  (`Disabled` is Stalwart's default). Rights: `sysMetricGet`, `sysMetricQuery`, `sysTraceGet`,
  `sysTraceQuery`, `sysMetricsStoreGet`, `sysTracingStoreGet`. Storage is the sum of
  `usedDiskQuota` of employees and shared mailboxes. Kontext does not set up email notifications
  (Stalwart's `x:Alert`): Stalwart checks them every five minutes and
  sends a mail every time the condition holds (`crates/common/src/enterprise/alerts.rs`).
- **Deleted items** (Enterprise only): Stalwart keeps permanently deleted items as
  `x:ArchivedItem` (variants Email, FileNode, CalendarEvent, ContactCard, SieveScript;
  `crates/registry/src/schema/structs.rs`). Mails are kept for as long as `archiveDeletedEmailsFor` of the
  singleton `x:DataRetention` says (milliseconds, nothing without a value;
  `crates/common/src/enterprise/config.rs`; until Stalwart 1.2.2 `archiveDeletedItemsFor`) and are restored
  into the inbox. Since 1.2.3 Stalwart also archives and restores the other kinds, each with its own setting
  (`archiveDeletedEventsFor` and so on, `crates/services/src/task_manager/tasks/restore_item.rs`); Kontext
  only sets the one for mails.
  Restoring is `x:ArchivedItem/set` with `status: "requestRestore"`: Stalwart removes the
  entry and schedules the task; `destroy` deletes permanently
  (`crates/jmap/src/registry/mapping/archived_item.rs`). Users' OAuth scopes do not include
  `sysArchivedItem…`, so the server asks with its key
  (`server/company/archive.ts`; filter `accountId` with `impersonate`) and decides itself whose
  items someone sees (`server/company/archive-routes.ts`): your own account and the shared
  mailboxes you are a member of; the company admin those of every employee and mailbox.
  Before restoring or deleting it reads the items and checks that they all belong to the account in the
  path. `GET /api/company/archive` (accounts, retention), `GET|POST
  /api/company/archive/accounts/:id[/restore|/destroy]`, `PUT /api/company/archive/retention`
  (company admin only; then `ReloadSettings`). In Community the routes answer 404, and the
  app does not request them (`src/features/deleted-items/`).
- **Deleting and deleted accounts** (`server/company/deleted-accounts.ts`): “Delete account” exists
  only with Stalwart Enterprise (otherwise `DELETE /api/company/employees/:id` answers 403, and the
  app does not show the button); in Community offboarding remains. It is `x:Account/set` destroy
  (right `sysAccountDestroy`). Stalwart removes the account immediately, revokes
  its shares and schedules a `DestroyAccount` task that deletes the data
  (`schedule_account_destruction`, `crates/jmap/src/registry/mapping/principal.rs`). Without a license,
  or without `archiveDeletedAccountsFor` in `x:DataRetention`, it is due immediately; with a license
  that much later (`deleted_accounts_retention`, `crates/common/src/enterprise/config.rs`). The
  still pending ones are the list of deleted accounts: `x:Task/query` with
  `{"@type": "DestroyAccount"}` and `x:Task/get` via back-reference, which adds `due` (task_query,
  task_get in `crates/jmap/src/registry/mapping/task.rs`). Restoring means destroying the
  task (`x:Task/set` destroy, rights `sysTaskDestroy` and `taskDestroyAccount`): Stalwart recreates
  the account under the old id with only name and domain and rebuilds the shares
  (branch `Task::DestroyAccount` in `task.rs`; without a license “Account recovery is not supported in
  this deployment”). Kontext then sets a new password and the shared mailboxes from
  the task (`memberGroupIds`). The company admin changes the retention with
  `x:DataRetention/set` and `ReloadSettings`. The routes under `/api/company/deleted-accounts`
  answer 403 without Enterprise, without asking Stalwart; the app only requests them with
  Enterprise.
- **Shared mailboxes** are groups; a member is anyone who has the group in `memberGroupIds`.
  “Read only” goes to whoever has all folders of the mailbox shared with them via `shareWith`
  (`mayReadItems`, `maySetSeen`); the app reads this off the inbox.
- **Out of office** of an employee (e.g. when sick) is their `VacationResponse`; the
  deputy appears as a separate line in the message. If they have rules, it runs in their script
  (see [Rules](#regeln)); the server uses the same code as the app for this.
- **Out-of-office templates:** a list of title and text as JSON in `company_setting`
  (key `vacationTemplates`), read by every signed-in user
  (`GET /api/company/vacation-templates`), changed as a whole only by the company admin
  (`PUT`). They are filled in by the app on selection (`src/lib/vacation-template.ts`); as always only
  the finished text of the `VacationResponse` is stored.

- **Company signature:** a template with `[Name]` and `[E-Mail]`, stored in Kontext's
  SQLite database (`company_setting`). “Apply to everyone” writes it into every sender address
  (`Identity`) of all active employees, filled in with the identity's name and address; new
  employees get it when created. `[Telefon]`, `[Mobil]`, `[Position]` and `[Abteilung]`
  each person enters themselves (*Settings → Profile*, `/api/signature-details`, table
  `signature_detail`; Stalwart's `x:Account` has no fields for this). Saving immediately rewrites the
  company signature into your own sender addresses. A line with a placeholder
  without a value is dropped (`server/company/signature.ts`): in plain text the line, in HTML its text including
  its icon, `<br>` and whatever it leaves empty (bold, a whole paragraph), in a table the whole row
  including its label (and the table if no row remains); intentional blank lines of the
  template stay. In a layout table, where a cell holds several lines or spans rows, only the line goes
  (`server/company/signature-rows.ts`). Its label in the column beside it goes too if both columns have the same number of
  lines, at least two, and the values are nothing but placeholders.
- **Signature with HTML and pictures:** Your own signature and the company signature applied to you are the
  `htmlSignature` of the JMAP `Identity`. One from HTML source is wrapped in `<div data-signature-html>`; the composer keeps
  that as one closed block (`src/mail-core/signature/block.ts`) and shows it in a shadow root, and in
  a quoted mail the mark is taken off. Rules from a `<style>` (Outlook) are written to the elements
  they apply to (`src/lib/signature-styles.ts`). The browser sanitizes it when it is saved, when it is shown and
  when a mail is written (`src/lib/signature-html.ts`); the server checks only the size of the company template.
  Uploaded and embedded pictures are stored inside it as `data:` URIs; one with a web address stays a
  link to the internet. While editing, one that cannot be loaded (`cid:`, a file path) is an `<img>` without `src` whose
  `data-picture` keeps its reference; preview and editor draw it as a placeholder (`src/lib/signature-gaps.ts`,
  `src/mail-core/signature/gap.ts`), and saving puts the alternative text there.
  Pictures embedded in a mail are shown from `blob:` URLs that end when it closes, so Kontext keeps those of the last
  copy in memory for a paste into a signature (`src/lib/copied-mail.ts`). It also remembers whether the mail was shown
  dark: the browser copies the colors it shows, and `lightColors` (`src/lib/mail-colors.ts`) turns them back for white
  paper, only roughly where a color had been raised further to be readable.
  The browser shrinks pictures, aiming for 40 KB each, because Stalwart by default takes
  at most 102,400 bytes per signature (`maxSignatureSize`); Kontext stops at 100,000. When a mail is
  written each embedded picture becomes a file of its own with a Content-ID. Unlike an attachment, which is uploaded at
  once, it stays in the browser until the draft is saved or the mail is sent, and goes out as an inline
  part (`cid:`), encrypted mails included.
- **The signature follows the sender** (`src/features/mail/composer-signature.ts`): a signature written in the editor
  stands in the mail in a `<div data-signature-text>` (`src/mail-core/signature/text.ts`), one from HTML in its closed block.
  Both marks go into drafts, so the composer finds the signature again. When the sender changes, it compares the marked
  block with the signature it put there: unchanged, it is replaced; changed by hand, only after a question; missing
  although the sender had one, it was deleted and nothing is inserted. A draft from before the mark keeps its
  signature. Stalwart gives the account of a shared mailbox identities of its own, usually without a signature; then the one of
  the own identity with the same address applies (`withOwnSignature` in `src/lib/compose.ts`, as for “Reply to”).
- **Several signatures** (`src/lib/signature-book.ts`, `src/jmap/signature-book.ts`): the default for new mails stays in the
  JMAP `Identity`, so that other programs see it. The others and the choices per address are in one JSON file,
  `kontext-signatures.json`, at the top level of the person's own file storage in Stalwart (`FileNode`). The private mailbox metadata
  in Stalwart 1.3 hold only 8,192 bytes, too few for a logo; a file may have 25 MB, and Kontext stops at 5 MB. Writes carry
  `ifInState` and are repeated on a conflict, so two devices do not overwrite each other. A file Kontext cannot
  read is never overwritten. Without the file everything is as with one signature; an older version ignores it.
  The mark in the mail (`data-signature-text`, `data-signature-html`) carries the id of the chosen signature, so a draft
  knows its choice (`src/mail-core/signature/choice.ts`). The company's templates are in `company_setting`:
  `signature` (the default for new mails, as before), `signatureTemplates` (the others and the default for
  replies) and `signaturePublished` (what was last applied; employees get only that, `/api/signature-details/templates`).
  “Apply to everyone” first puts a signature of their own into the person's file
  (`server/company/signature-apply.ts`); if that fails, the identity stays as it is.
- **“External” hint:** The switch is in `company_setting`, the partner domains in the
  table `partner_domain`, the trusted domains in `trusted_domain` (`server/company/external-hint.ts`).
  `GET /api/company/external-hint` may be read by every signed-in user – the app needs your own domains for it
  (`x:Domain`, read with Kontext's Stalwart key) –, changed only by the company admin: `PUT` for the switch and
  the partners, `PUT …/trusted` for the whole list of trusted domains, `POST …/trusted` for one more from the
  warning in the reading pane (exactly the sender's domain, `trustableDomain` in `src/lib/sender-check.ts`). Whether an address is
  outside is decided by the app itself (`src/lib/external-hint.ts`: domain including
  subdomains); the confirmation before sending follows “Forgot the attachment?”, for events only for
  attendees who were not invited before.
- **Legal footer:** plain text in `company_setting` (key `legalFooter`), read by
  every signed-in user (`GET /api/company/legal-footer`), changed only by the company admin
  (`PUT`). The app appends it only when sending (`src/lib/legal-footer.ts`: HTML-escaped,
  text part with a blank line) – to the normal mail, the encrypted and signed mail and to the mail
  with the link from “Send confidentially”; autosave and “Save as draft” take the text
  without it, so it does not appear twice after reopening a draft. A mail brought back with
  “Undo” was sent with it; when it is opened as a draft the
  composer takes it out (`withoutLegalFooter`, at the `data-legal-footer` block). It is appended
  by the app, not by the mail server; so it only applies to mails from Kontext.
- **Sign out after inactivity:** the time in minutes in `company_setting` (key
  `idleLogout`, 0 = off; allowed are 15, 30, 60, 240 and 480), read by every signed-in user
  (`GET /api/company/idle-logout`), changed only by the company admin (`PUT`,
  `server/company/idle-logout.ts`). The app counts itself: `src/lib/idle-logout.ts` is the state
  active → warning → expired over the time of the last input, `src/shell/idle-guard.tsx`
  feeds it with `pointerdown`, `pointermove`, `keydown`, `wheel`, `touchstart` and the tab
  becoming visible (which first catches up on a timer delayed in the background, then counts);
  an ongoing call counts as input every 20 seconds. While the question is shown, inputs do not count,
  only “Stay signed in”. When the time is up, every open composer saves what has changed since the
  last autosave (`src/lib/draft-flush.ts`, for at most 10 seconds,
  so that a hanging request does not hold up the sign-out), then the app signs out the
  usual way (`logout` in `src/auth/auth.tsx`). Even while the feature is off,
  the app writes the time of the last input: if the company admin turns it on, the time counts
  from there and not from sign-in, which may be hours ago.

  *Several tabs:* The time of the last input is in `localStorage`
  (`kontext.lastActive`, written at most once per second); the `storage` event notifies the
  other tabs. So typing in one tab keeps all of them signed in, all tabs ask at the same
  time, and a tab that is reopened after expiry (browser closed instead of signed out)
  signs out immediately. A sign-in resets the time. `BroadcastChannel` would have been the
  alternative, but only knows open tabs – not the closed browser. Where the browser
  refuses `localStorage`, each tab counts on its own.

  *Only in the browser, not on the server:* The server sees no inputs, only requests – and the
  app also makes requests without a human in front of it (live connection, push, updates). An expiry of the
  Better Auth session after inactivity would therefore need a “someone typed here” message from the
  browser, i.e. the same trust in the browser as signing out there, plus a separate
  count per session, and the sessions for IMAP, CalDAV and agents would have to be exempt.
  The feature protects against the next person at the same computer, not against a stolen
  cookie; for that the browser is enough. The session itself stays at 90 days.
- **Offboarding:** disable access, hand the mailbox over to a colleague (all folders via
  `shareWith` with all rights except sharing), forward new mails and reply automatically
  once a day. Forwarding and reply are one Sieve script
  (`kontext-austritt`, `redirect` and `vacation`), because Stalwart runs only one active script per
  account; it replaces out-of-office reply and rules until access is
  enabled again (see [Rules](#regeln)). Nothing is deleted.
- **Calendar availability:** as in Outlook, everyone sees when colleagues are busy (see
  [Availability](#verfugbarkeit)). New employees share their calendars with all
  colleagues for availability only when created, and whoever still shows their calendars to everyone also shows them to the
  newcomer; whoever has turned it off for a calendar keeps it that way. “Turn on for everyone” shares
  every calendar of every employee this way with everyone (`server/company/availability.ts`,
  `calendars.ts`, at most 16 accounts per request). If the sharing fails on creation, the
  account still exists and the initial password is shown anyway.
- In mail, Kontext shows handed-over mailboxes under “Mailboxes” like shared ones: a foreign
  account counts as a mailbox if it is a group or shows folders (someone who only shares a
  calendar shows none).

- **Backup:** Kontext does not back up itself and has no access to the host, to Restic
  or to the credentials. It talks to the host only through files in its own volume, under
  `/data/backup-control/` (`server/company/backup.ts`): Kontext writes `settings.json`
  (`{"enabled":true,"time":"03:00"}`, atomically via a file next to it) and, for “Back up now”,
  the marker `run-now`; the host writes `status.json` (state, last run, size,
  warning threshold, next run, target as display name without keys) and `log.txt` (the last
  200 lines of `backup.sh`). On the host `kontext-backup-control.path` watches both
  files and starts `deploy/backup-control.sh apply`: it takes from `settings.json` only `true`/`false`
  and a time that is exactly `HH:MM`, writes them as a drop-in into the timer
  (`kontext-backup.timer.d/time.conf`, time zone Europe/Berlin) and, for `run-now`, starts the
  backup. `kontext-backup.service` calls `backup.sh` (which takes a lock itself via `flock`, so even
  by hand or via cron two backups never run at the same time) and writes the status
  at the start and at the end, also after an abort (`ExecStopPost`). The script enters the directory
  in the volume once, checks that it really is there, and afterwards works only with names inside it;
  writing goes via a file next to it and `mv -T`. So Kontext cannot redirect it to
  other paths via a link, not even by swapping the directory during a run. If
  `status.json` is missing or the host does not pick up a request within three minutes (or a
  run is more than six hours overdue), the app shows “Control isn’t set up on the
  server” or “The server isn’t responding”. Not `/data/backup/`: that is where `backup.sh` puts
  the copy of the database, and that directory is backed up too.

For folders, out of office, signatures and Sieve the server works via JMAP *in the account* of the employee or the
group. Stalwart allows this with the right `impersonate`: then the key counts as a member of
every account (`AccessToken::is_member`). `server/company/management.ts` talks to the
management objects, `server/company/mailstore.ts` to the accounts.

Stalwart does not let the key grant roles or rights it does not have itself. The
role of the server account therefore inherits *User* (otherwise it could not give anyone the role *User*)
and additionally has only the rights for accounts, roles and domains (see [Installation](installation.md)).

### Activity log { #protokoll }

Who changed what in Company admin is in the table `audit_log` (`server/db/schema/company.ts`): time, actor, action,
affected accounts and details. Actor and accounts are copied in with id, name and address, so an entry stays
readable after the account is gone. Rows are only added; the one thing that deletes them is the retention.

- **One place writes:** the middleware in `server/company/audit.ts` runs before every route under `/api/company`,
  the telephony's included. After a successful change it looks up the route in `DESCRIPTIONS` (`audit-people.ts`,
  `audit-settings.ts`) and adds one entry. A description names each field it takes from the request, so
  a new or unknown field never gets in by itself. Where the path has only an internal id, the route says who or
  what it was (`c.set("about", …)`).
- **No route is forgotten:** `audit.test.ts` compares every registered route that is not a GET with `DESCRIPTIONS`
  and `NOT_LOGGED`, and fails for a new one without either. `NOT_LOGGED` holds the routes that are no change of
  their own, with the reason: the SSO test, and the pieces of an uploaded file, which belong to the entry of
  `POST /migrations`.
- **What counts as done:** a refused change leaves no entry. Routes with several steps call `noted` or `applied`
  (`context.ts`) once Stalwart has taken one; if a later step fails, the entry is still written, with the detail
  `partly`. It lists what was intended, because Kontext cannot tell how far Stalwart got. If Stalwart's answer to
  the first step is lost, there is no entry, although Stalwart may have carried it out. A new SCIM token is `partly`
  although the answer is 200: it carries the only copy of the new token, and `oldKept` says why the old one may
  still work.
- **If writing the entry fails** (disk full), the change and its answer stay as they are: Stalwart already has the
  change, and the answer may hold a password that is shown only once. An error would only make the admin repeat it.
  The complete entry goes to the server's output instead (`Protokoll nicht geschrieben`).
- **Deleted items:** restoring or deleting your own (or those of a mailbox you are a member of) is not Company
  admin and leaves no entry; doing it for another account does.
- **Reading:** `GET /api/company/audit` (`person`, `area`, `before`, `limit`), page by page from the newest entry by
  its number, so that new entries do not shift the pages. The texts are in the app
  (`src/features/company/audit-text.ts`), which also builds the CSV: UTF-8 with a BOM, and a cell that a spreadsheet
  would run as a formula gets an apostrophe in front (`toCsv` in `src/lib/csv.ts`). There is no route that changes
  or deletes an entry.
- **Retention:** `company_setting` `audit_retention_days`, 90 days to 10 years, 365 if unset or unreadable. The
  server deletes older entries on save, on startup and hourly (`server/wiring/company.ts`).

## Migration { #umzug }

Under *Settings → Company → Migration* the boss fetches an employee's data from the old
system, in two ways. Both write with the server key into the new mailbox
(`server/migration/importer.ts`) and skip duplicates: mails with a known Message-ID,
contacts with the same name and same first address, events with a known UID. A migration
can therefore be repeated safely.

**Categories** come along (`server/migration/categories.ts`): from Microsoft 365 the mails' Outlook
categories, with the color from `masterCategories` (for this the app additionally needs
`MailboxSettings.Read`; without it they get their own colors); via IMAP the keywords, Thunderbird's
`$label1`–`$label5` under their German names (“Wichtig”, “Arbeit”, …). If a category is missing in the
new mailbox, it is created, until the mailbox has 30: categories that were there before always stay, and
the migration names the first 100 without room (`categoriesLeftOut` in its numbers). Their mails still get the
keyword, so a category created later under the same name shows on them, unless the name has no Latin
letters or digits to build one from. The same goes for
[additional mailboxes](#weitere-postfacher). Not from Outlook files (PST): `readpst` writes out categories
only for contacts and events, not for mails.

**Stalwart's upload quota**: Stalwart counts uploads per account in fixed windows of `uploadTtl`
(one hour by default) and takes 1000 files or 50 MB per window (`x:Jmap.maxUploadCount`,
`x:Jmap.uploadQuota`; defaults in `crates/registry/src/schema/structs_impl.rs`, counted in
`crates/common/src/storage/blob.rs`, enforced in `crates/jmap/src/blob/upload.rs`). Refused uploads
count too, so retrying within the window does not help; there is room again in the next window,
with the default `uploadTtl` at the latest after an hour. A big first run reaches the quota after some batches; Kontext
imports the mails Stalwart took and stops there instead of failing the whole batch
(`server/migration/importer.ts`, `folder-sync.ts`, `upload-quota.ts`), also for a large mail
uploaded on its own (HTTP 429). A note says so, and:

- a migration via IMAP goes on in the next runs from the mail where it stopped;
- one from Microsoft 365 reads the interrupted folder again in the next run, contacts and events
  follow;
- an Outlook file import ends as failed and must be started again.

Raising the two limits and reloading the settings (`ReloadSettings`) lets such a run go through in
one go ([Installation](installation.md#umzug)).

### Connect a mailbox via IMAP (Gmail, GMX, WEB.DE, Telekom, IONOS, STRATO, your own server) { #postfach-verbinden-per-imap-gmail-gmx-webde-telekom-ionos-strato-eigener-server }

Kontext reads the old mailbox via IMAP (`imapflow` with mandatory TLS via `@speicherstadt/mail`), read-only, and syncs it in one direction:
the first run fetches everything, after that what is new every 15 minutes, until the boss completes the migration.
So the old mailbox keeps running in parallel as long as senders still use the old address. Kontext does not take over
mails over 50 MB (they count as failed); each one is fetched at most up
to this size, no matter what the server says about it.

- **Sign-in**: address and password – for Gmail an app password (2-Step Verification
  required). Kontext checks the sign-in immediately and stores the password encrypted (AES-GCM with
  the server secret, like the Stalwart tokens). If the provider rejects it later, the migration shows
  “Sign-in rejected” until a new password is entered. On completion it is
  deleted.
- **Folders** by their special use (RFC 6154), i.e. in any language: inbox,
  Sent, Drafts, Archive onto the standard folders. Gmail's labels become folders; a mail with
  several labels comes into the mailbox **once** and sits in all matching folders (JMAP allows
  several `mailboxIds`). “All Mail”, “Important”, “Starred”, spam and trash are left out;
  starred mails are flagged via `$flagged`.
- **State**: per folder `UIDVALIDITY` and the last imported UID (RFC 9051) in SQLite
  (`mail_sync`); a run fetches only higher UIDs. If `UIDVALIDITY` changes, the folder starts over
  from the beginning – duplicates drop out via the Message-ID.
- **Limits**: Gmail hands out about 2.5 GB a day via IMAP; a large mailbox takes
  several days, the sync continues on its own. With “Other server” only the IMAP ports
  993 (TLS) and 143 (STARTTLS) are allowed.
- **Not included**: sending as the old address and two-way sync. Anyone who wants to keep the old
  address permanently connects it themselves as an [additional mailbox](#weitere-postfacher).
  For Gmail, contacts and calendars come via the Google export (see below).

Migration and additional mailboxes share the sync of a folder
(`server/migration/folder-sync.ts`).

### Microsoft 365 { #microsoft-365 }

For Microsoft 365 there is no IMAP with password any more; Kontext reads via Microsoft Graph with
an app that the customer's admin registers and approves once in their tenant
(application permissions `Mail.Read`, `Contacts.Read`, `Calendars.Read`, `User.Read.All`,
optionally `MailboxSettings.Read` for the category colors,
token via client credentials). The credentials are stored encrypted in Kontext's SQLite database
(`company_setting`); then the boss assigns a mailbox from the tenant to each employee
(the one with the same name before the @ is suggested). `server/migration/m365/`:

- **Mails** per folder with Graph's delta query (`messages/delta`); the delta link is stored in the
  migration's state, a later run fetches only what is new. Every new mail comes as MIME
  (`messages/{id}/$value`) via `Email/import` into the same folder, with read and flagged state.
  Kontext recognizes the standard folders by Graph's fixed names (`inbox`, `sentitems`, `drafts`,
  `archive` – in any language); Deleted Items, Junk Email, Outbox and similar
  are left out.
- **Contacts** of the default folder become JSContact, **events** JSCalendar, series with their
  rule (`recurrence` → `recurrenceRule`), read in German time
  (`Prefer: outlook.timezone="W. Europe Standard Time"`). Individually changed occurrences of a series
  do not come along yet, only the series.
- If Graph throttles (429), Kontext waits the given time and tries again.

For development and tests, `dev/fake-graph.ts` plays Microsoft's sign-in and Graph
(`M365_LOGIN_URL`, `GRAPH_URL`).

### Upload a file (Outlook PST, contacts as vCard, calendar as iCalendar) { #datei-hochladen-outlook-pst-kontakte-als-vcard-kalender-als-icalendar }

The app sends the file in chunks of 8 MB (`PUT /api/company/migrations/:id/file`); if
the connection drops, the server says how much it has. Then the server processes the migrations
one after another (`server/migration/runner.ts`), even after a restart:

1. **PST**: `readpst` (libpst) splits the file into one file per mail, contact and event, with
   one directory per Outlook folder (without parallel workers: with them readpst sometimes finishes
   before all files are written). Inbox, Sent Items, Deleted Items,
   Drafts, Junk Email and Archive (German or English) land in the standard folders, everything
   else under the same path; tasks and notes are left out.
2. **Mails** go via `Email/import` (RFC 8621) into the matching folder, with original date and
   read status; up to 25 mails and 6 MB per request, the blobs via `Blob/upload` in the same
   request, larger mails individually via the upload.
3. **Contacts** (`.vcf`, also Google's export with many cards) and **events** (`.ics`, one
   file with many events) are read by Stalwart itself (`ContactCard/parse`, `CalendarEvent/parse`);
   they go into the default address book or the default calendar, events prepared as when
   [importing from a file](#termine-aus-einer-datei). readpst only numbers events
   (“0x1268”); then Kontext derives the UID from the content.

The progress is stored in SQLite (`migration_job`); the file sits next to the
database under `migrations/` until the end and is deleted after a successful migration.

## Other mailboxes { #weitere-postfacher }

Under *Settings → Other mailboxes*, each person connects their other addresses (Gmail, GMX,
WEB.DE, Telekom, IONOS, STRATO, 1&1 or a server of their own) to use them permanently from
Kontext – unlike the [migration](#umzug), which the boss sets up for a switch.
`server/external/`, table `external_account`, routes under `/api/external-accounts` (only the
person's own accounts, recognized by the personal account of the JMAP session).

Stalwart is a mail server, not a mail client: it does not fetch other mailboxes, and a mail
“from @gmail.com” must not leave through your own server, or it fails SPF and DMARC at the
recipient. So the Kontext server does both:

- **Receiving** (`fetcher.ts`): every two minutes (or “Fetch now”: per account in the settings, for all at
  once at the top of the mail list, `src/features/mail/fetch-now-button.tsx`, on the phone also by
  pulling the list down, `use-refresh-mails.ts`), via IMAP, read-only, with the
  same folder matching as the migration. Mails and push appear like any other mail, also on the
  phone and in the mail client.
  - *Which folders*: the provider's inbox; with “Also fetch the other folders” (`all_folders`,
    chosen when connecting) every real folder. Views, spam and trash stay out as in the migration,
    and so do drafts: one carries the Message-ID of the mail later sent from it (`folders.ts`). A
    folder the provider refuses to open is skipped and named in the account's note. A run takes
    the folders with the least new mail first (the inbox first among equals): a folder still
    bringing over its old mail would otherwise use up the upload quota run after run, and what was
    sent or arrived elsewhere since would wait behind it.
  - *From when*: only what arrives after connecting, on request also what is there now; a folder
    created later at the provider comes over completely. The state is kept per folder path
    (`state`; older accounts kept only the inbox's).
  - *Where to*: via `Email/import` (server key) into the person's own folders – the provider's
    special folders on their role, so its Sent goes to Sent – or into a folder of their own named
    after the address, with the provider's folders below it by name.
  - *Duplicates*: they drop out by Message-ID, and a mail in several folders comes in once, as in
    the migration. The comparison is against the mails from one day before the oldest new one,
    not against the whole account (`Email/query` with `after`; a search by Message-ID would need
    Stalwart's header index, which is off by default). On a folder's first run (also one created
    later at the provider) and when the provider has rebuilt a folder (new `UIDVALIDITY`, all
    mails show up again), Kontext compares against the whole account. Drafts are matched
    separately: a draft carries the Message-ID of the mail later sent from it, so that mail comes
    in as a mail of its own instead of being taken for the draft (a draft that is already there
    still drops out).
  - *Upload quota*: a big first run stops at [Stalwart's upload quota](#umzug) and continues in
    the next runs (the account shows a note).
- **Kontext leads**: read status, moving and deleting stay in Kontext; nothing is changed or
  deleted at the provider. That removes the need for two-way sync; anyone who wants to go back
  takes everything with them from the provider.
- **Sending** (`send.ts`): in the “New mail” window the addresses are listed under “From” (identity
  `external:<id>`, with the signature of your own address); when replying, the address the mail
  went to is chosen. The app saves the mail as a draft as usual and calls
  `POST /api/external-accounts/:id/send`. The server reads it with the session's token,
  checks that “From” is the account's address, removes the `Bcc` header (RFC 5322 §3.6.3),
  submits it to the provider's SMTP server (465 with TLS or 587 with mandatory STARTTLS via
  `@speicherstadt/mail`, nodemailer, `smtp.ts`) and then files it under Sent. If the provider rejects some recipients and
  accepts the others, the mail counts as sent (it has reached the others, and sending it a
  second time would arrive there twice); the app names the rejected addresses. Gmail puts a copy in its own
  Sent folder, the others do not.
- **Sign-in**: address and (app) password; Kontext checks IMAP and SMTP when connecting and
  stores the password encrypted (AES-GCM with the server secret). With “Other server”
  only IMAP 993/143 and SMTP 465/587, and only servers on the internet (no address in your own network,
  `server/internet-host.ts`); this also applies to the migration from another server and to every
  fetch and send. Kontext connects to exactly the checked address (TLS still checks the
  name), so the name cannot point inward between checking and connecting. Wrong
  passwords are counted per person (10 in 15 minutes): otherwise the form could be used against your own
  Stalwart, where Kontext is an allowed address, to guess a colleague's password.
- **Limits**: Undo, “Schedule send”, encrypting and signing do not work through another mailbox yet
  (the server sends immediately); read receipts and unsubscribe mails still go from your
  own address. Sending as this address only works in Kontext, not from Thunderbird or the
  phone's mail app, which connect directly to Stalwart. Gmail via OAuth (“Sign in with Google”)
  would need Google's review of the app; until then an app password. Rules run in Stalwart on
  SMTP delivery; fetched mails do not pass through them.

Without the Stalwart key (`STALWART_ADMIN_KEY`) the feature does not exist; the entry in
Settings is missing then (the route is missing, the server answers with 404 or, with `STATIC_DIR`,
with the app's `index.html` – both mean “not offered” to the app). The “New
mail” window only picks the sender once the other mailboxes are loaded too.

## Rules { #regeln }

Rules sort new mail on arrival, on the server: Kontext writes them as **one
Sieve script** (`kontext-regeln`, RFC 5228) and uploads it via JMAP (`SieveScript/set`, RFC 9661)
into the person's own account. So they work even when nobody is signed in, and on every device at once.

- **Conditions:** sender (`address "from"`), recipient (`address ["to", "cc"]`), subject
  (`header`), text (`body :text`), each with “contains”, “does not contain” or “is exactly”, for addresses
  also “has the domain” (`address :domain`: the domain itself or one below it, so not
  `angebote.example.net`); all of them or any one.
- **Actions:** move to a folder (`fileinto :mailboxid`, with the path as a fallback in case the id
  is missing), mark as read or flag (`addflag`), forward with a copy
  (`redirect :copy`; Stalwart forwards a mail at most once), no further rules,
  **Create task**: the script sets the keyword `kontext.task`; every minute the Kontext server searches
  all mailboxes that a signed-in person may write to for mails marked this way,
  removes the mark and creates the task – on the mailbox's board, linked
  to the mail, in the owner's own mailbox (`server/tasks/from-rules.ts`). Applied to
  existing mails, no task is created, just as nothing is forwarded.
- **Order:** all matching rules apply from top to bottom; the **first folder
  wins**, so a mail does not land as a copy in several folders. The script remembers
  the folder and “stop” in variables (RFC 5229) and files the mail once at the end.
- **Spam** leaves the script beforehand (`spamtest :percent` ≥ 50, like Stalwart's threshold): Stalwart
  only puts a mail in “Junk” if the script has not filed it anywhere (`is_spam &&
  !did_file_into`, `crates/email/src/sieve/ingest.rs`).
- **Out of office:** Stalwart runs only one active script per account, and `VacationResponse`
  is one itself, `managed` since Stalwart 1.2 (`crates/email/src/sieve/rules/managed.rs`), which
  replaces the active script when switched on. That's why (`server/rules/filters.ts`, used by app and
  server): without rules everything stays with `VacationResponse`; with rules the
  rules script includes it with `include :personal :optional "managed"`, and `VacationResponse` keeps
  the text, the period and whether out of office is on (Stalwart writes a switched-off one as
  `if false`). As long as the active script includes `managed`, Stalwart keeps it active. Before 1.2
  the script was called `vacation`; 1.2 does not take it over, it keeps replying as an ordinary script.
  As long as `VacationResponse` is empty, Kontext reads subject, period and text from the old
  script (`server/rules/legacy.ts`, MIME with postal-mime), shows out of office as on while
  it runs, and writes it to `VacationResponse` on the next save; the same save deletes the old
  script (switched off first, since Stalwart refuses to delete an active one).
- **Stored**: the rules are kept as JSON in a comment line of the script
  (`# kontext:{…}`); the app only reads this line, never Sieve. User texts are escaped
  for Sieve, including `${`, which would otherwise be read as a variable.
- **Own mailbox:** in Settings; “Create rule …” on a mail in your own
  mailbox pre-fills the sender.
- **Shared mailboxes** (info@, rechnung@): on delivery, Stalwart runs the active
  script of the recipient account, so also the group's (`crates/email/src/message/
  delivery.rs`). The boss maintains the rules in Company admin (“Rules” on the mailbox); the
  server writes them with its key into the group account (`/api/company/mailboxes/:id/rules`),
  with the same code as the app.
- **Employees:** the same, on the person's entry (`/api/company/employees/:id/rules`, both via
  `server/company/rules-routes.ts`): the server writes the script into the personal account, so
  the same one the person reads and writes via JMAP in their settings – there are no
  “boss's rules” separate from their own, and their out-of-office reply stays as
  it is. The routes sit behind the Company admin check (admins only, otherwise 403) and
  only accept accounts that count as employees of the company (`userOf`), otherwise 404.
- **Apply to existing mails** (checkbox in the dialog): the saved rule runs once
  over the newest 1,000 mails in the inbox, with the same logic as the script
  (`server/rules/match.ts`: substring, case-insensitive, first folder wins, “no further
  rules”), and moves and marks via `Email/set`. Nothing is forwarded in the process.
  Difference: Sieve ignores case only for ASCII (`i;ascii-casemap`), the app also for
  umlauts.
- **Departure:** it activates `kontext-austritt`. While that runs, Kontext activates neither
  rules nor out of office; at “Set out of office”, Company admin says that the
  person has left. If access is granted again, the departure ends: the script
  is switched off, rules and out of office run again as saved.

## Categories { #kategorien }

Colored markers on mails, several per mail, alongside the one folder the mail is in. A
mail can thus be “Angebot” (quote) and “Wartet auf Antwort” (waiting for reply) at the same time,
without sitting twice in two folders as with Gmail's labels.

- **On the mail**, a category is a JMAP keyword (RFC 8621 §4.1.1, a flag in IMAP), written
  readably like `wartet-auf-antwort`. Thunderbird shows it as a tag; phone apps
  skip custom keywords.
- **Name, color and order** belong to the mailbox and live in Kontext's SQLite database
  (`mail_categories`), because Stalwart has no place for them. Without a custom list, “In
  Bearbeitung” (in progress), “Wartet auf Antwort” (waiting for reply) and “Erledigt” (done) apply.
  `/api/categories` returns the categories of
  all mailboxes of the signed-in person; who may open which mailbox is determined by Stalwart's
  JMAP session with their token, and anyone who can do more than read may change them.
- **Renaming** keeps the keyword, so the mails keep their category. Removing only hides
  it; the keyword stays on the mails.
- **Shared mailboxes:** categories on a mail in info@ are seen by all members. This turns
  info@ into a small task list (“In Bearbeitung” → “Erledigt”). A change to the list itself
  [reaches the others without a reload](#geteilte-daten).
- **Saving** the dialog sends only what the person changed (`PATCH /api/categories/<account>`: new, renamed,
  recolored and removed categories), and the server applies it to the current list in one transaction
  (`server/categories/changes.ts`). So two people can edit at the same time: what the other one added or
  removed meanwhile stays that way. If both change the same category, the last change counts, separately
  for name and color; the same new name from both becomes one category.
- **Limits:** at most 30 per mailbox, each with its own keyword. A new one that no longer fits is refused; the
  dialog says so and keeps what was typed. A longer list, stored by a migration before this limit applied
  there, stays complete: categories can be renamed, recolored and removed, and new ones are possible again
  once the list has at most 30 with them.
- **Set** in the mail's “Category” menu (several in a row, the menu stays open);
  **find** via the sidebar, which searches `in:info@ kategorie:"…"`, or with
  `kategorie:`/`label:` in search; **automatically** via a rule (“Set category”: Sieve
  `addflag "<keyword>"`).

## App (PWA) { #app-pwa }

Kontext can be installed as an app (Chrome, Edge, Safari, Android, iPhone): its own window,
icon, shortcuts (New mail, Calendar, Contacts). Built with `vite-plugin-pwa` and Workbox;
the manifest is in `vite.config.ts`, the service worker in `src/sw/service-worker.ts`.

- **Updates arrive reliably.** The server always delivers `service-worker.js`, `index.html` and the
  manifest with `cache-control: no-cache`, and the building blocks under `/assets/` with a hash in the name
  as permanent. Every build is a new worker with a new list of the files and their hashes;
  Workbox only loads what changed and clears out the old cache (`cleanupOutdatedCaches`). The app
  checks for a new version every hour and every time it comes back to the foreground
  (`src/pwa/pwa-status.tsx`).
- **Reload on request.** A new version waits and announces itself with “A new version of
  Kontext is available. – Reload”; it only takes over after the click, so a mail you have started
  is not lost. Before reloading, the click saves every open mail as a draft
  (`flushDrafts`, as on sign-out after inactivity); if that fails, the page reloads anyway.
  Other open tabs, which the new worker also reloads, save their open mails beforehand
  in the same way (`onNeedReload`).
  After the click the page always reloads – even a tab that was loaded with
  Ctrl+Shift+R past the service worker, or when another tab has already taken over the
  new version (`src/pwa/activate-update.ts`). If all windows are closed, the new one starts on the next open
  anyway.
- **Which version is running:** *Settings → Appearance → App on this device* shows the
  version of the loaded app (“Kontext 0.1.5”, from `package.json` at build time). The server reports
  its own at `/api/version` (without sign-in like `/healthz`; the app's public files
  give it away anyway). If the two differ – the server is already running a new one, the device
  still has the old one in the service worker –, the server's version is shown below, and the app checks immediately
  for the new one, so that “Reload” appears right away (`src/features/settings/version-row.tsx`).
- **What is cached:** only the app itself (HTML, scripts, styles, fonts, icons). Mail,
  calendar and sign-in (`/jmap`, `/api`) never go through the service worker's cache. What the installed
  app keeps for reading is in IndexedDB, see the next point; a browser tab keeps nothing.
- **Reading without a network** (installed app only, `isInstalled` in `src/pwa/install.ts`; #421):
    - *What:* selected answers from the query cache, by an allowlist of query keys
      (`src/lib/offline-copy.ts`). A new query is not kept unless it is added there. It holds the
      session, folders, address books and calendars, the first page (50 rows) of the inboxes, opened mails
      with their conversation, events from yesterday to two weeks ahead (`calendar/device-events.ts`) and
      contacts without photos. An encrypted mail is never kept, only its row in the list as the server sends it.
      Limits: 100 opened mails, 7 days, 500,000 characters per mail, 25 million in total.
    - *Whose:* the copy belongs to one session id (`src/auth/device-copy.ts`) and is started only after the
      server confirmed that session. Every write checks this in the same IndexedDB transaction
      (`src/lib/offline-store.ts`), so a second window cannot write back what sign-out deleted. A 401, sign-out,
      the inactivity limit, another account and any read or write error delete it. If deleting no longer
      finishes, the copy is already unreadable and the next start, also in a browser tab, deletes it. A
      missing network or a 5xx deletes nothing. Accounts, folders, calendars and address books
      no longer shared take their content with them as soon as the server's new list arrives.
    - *Required second step:* the copy ends with the lock. The answer `second-step-required` (403 or 503) deletes it before
      the app goes to `/second-step`. The deadline is part of the copy, so a session without a second step
      also cannot be read past it without a network. A deadline set after the last contact is not known there.
    - *Starting:* if the server does not answer within five seconds, the app opens from the copy
      (`src/offline/device.ts`); without a copy it keeps waiting for the server. The inactivity limit is part of the copy; if it has passed, the app signs
      out instead, and the server learns of it on the next start with a network.
    - *While reading:* requests and mutations are refused at once (`src/offline/connection.ts`, `mutationCache`
      in `src/main.tsx`), so no view shows a change that did not happen. The app asks for the session every
      15 seconds and on the browser's `online` event; then it reloads the session first and
      invalidates every query. `navigator.storage.persist()` asks the browser not to clear the copy.
- **Small over mobile data.** The first load needs about 150 kB of script (Brotli); each page loads
  its part only when it is needed. Large libraries only come with their task:
  OpenPGP.js and node-forge with an encrypted or signed mail, tiptap with
  writing, LiveKit with a call, pdf.js with a PDF preview. That's why none of them is imported
  statically in code the lists need (`src/lib/fingerprint.ts` instead of `server/pgp/keys.ts`),
  and the texts only as `m.name` (`src/messages-usage.test.ts`): a computed `m[…]` would have brought all
  texts into every page. Everything needed offline is precached; LiveKit,
  node-forge, pdf.js and the font cuts for Cyrillic and Vietnamese are not (they sit
  in the browser cache after first use).
- **Brotli.** `bun run build` puts a `.br` and a `.gz` next to every text file
  (`dev/precompress.ts`); the server serves the one the browser accepts (`precompressed` in
  `server/wiring/static.ts`), Caddy passes it through unchanged. Caddy itself cannot do Brotli and
  Safari cannot do zstd; Caddy compresses JMAP responses with zstd or gzip as before.
- **As the mail program:** `mailto:` links open a new mail in Kontext – in the installed
  app via the manifest (`protocol_handlers`), in the browser via *Settings → Appearance →
  Use as email app* (`registerProtocolHandler`). `/compose?mailto=…` parses recipients,
  Cc, subject and body (`src/lib/mailto.ts`, RFC 6068).
- **Sharing to Kontext:** on the phone, Kontext appears in other apps' share menu (Web Share
  Target). The service worker accepts photos, files, texts and links, stores them briefly in a
  cache of its own and shows them first: only “Use in new mail” opens a new mail
  with them, the files are then already attachments (`shared-offer.tsx`). Because any page can send a
  form there; one with a foreign referrer goes straight to the inbox, without a
  referrer the confirmation step stops it.
- **Notifications** go through the service worker (`showNotification`), because installed apps
  on Android are only allowed to do it that way; a click opens the mail or the event, even with the window
  closed. With the app fully closed they arrive as Web Push from the Kontext server, see
  [Notifications](#benachrichtigungen).
- **Unread count on the app icon** (Badging API) as the sum of all inboxes.
- **Languages:** German (`messages/de.json`, the base language) and English (`messages/en.json`),
  via Paraglide's `m.*`. The language is fixed once per page load: the one chosen in settings
  (`kontext.language` in localStorage, a custom Paraglide strategy in
  `src/lib/locale.ts`, because Paraglide's localStorage strategy stores the detected language right
  away and “Same as device” could then no longer be told apart), otherwise the browser's,
  otherwise German. `LOCALE` formats dates and numbers (`de-DE` or `en-GB`). A test keeps
  both files in sync (`dev/messages.test.ts`); the unit tests run in German.
- **App icon:** a folded paper plane, drawn once in `dev/icons.ts` and written with
  `bun run icons` in all sizes to `public/` (favicon, manifest, Apple, maskable).
  In the maskable icon the plane is smaller: Android only shows its inner circle
  (72 of 108 dp), some home screens add a ring on top, and the tip should not touch
  the edge there.
  The small notification icon (`badge-96.png`) is a white plane on
  transparency: Android draws it in the status bar and notification only from the alpha channel,
  so an opaque image would become a white square there.
- **Keyboard on the phone:** on the iPhone it covers the lower part without making the page
  shorter, and Safari then pushes the whole page up. That's why the app is as tall as the
  visible part (`--app-height` from `visualViewport`, `src/components/use-visible-height.ts`)
  and stays at the top; message lists stay at the bottom if you were at the bottom
  (`use-scroll-place.ts`). Pulling the page down at its top does not count as a keyboard: a negative
  `offsetTop` hides nothing. In the installed app on iOS the page itself does not spring back either
  (`overscroll-behavior-y` in `src/styles.css`); in a Safari tab the gesture still reloads the page.
  On Android (Chrome, Brave, Edge, Samsung Internet, Firefox),
  `interactive-widget=resizes-content` (in `index.html`) makes the page itself shorter by the keyboard,
  and the app follows by CSS alone (`100dvh`) in the same frame, without a height from
  script. An earlier approach laid the keyboard over the page (VirtualKeyboard API,
  `overlaysContent`) and shortened the app by its height via script. But Chrome reports the
  final height before the keyboard opens, and briefly shrinks its view while doing so
  (`CompositorViewHolder.java`): the input field jumped up ahead of the keyboard and
  back again, however the heights were held. What shows under a shrinking page
  and behind the navigation bar is the app's background (`html`) in the browser, and in the installed app
  `background_color` from the manifest, the app's dark tone
  (`#09090b`, `vite.config.ts`); no white strip.
  Fixed elements are attached to the page, not the visible part: on the iPhone, a
  dialog at the bottom (bottom sheet) would sit under the keyboard. So it moves up by `--keyboard-height`
  and is at most as tall as the visible part (`src/components/ui/dialog.tsx`);
  from `md` (tablet) on it sits in the middle of `--app-height`, not of the whole page.
  Likewise, toasts (`toast.tsx`), the app banner (`pwa-status.tsx`) and the
  “New event” button in the calendar move up by `--keyboard-height`. When zoomed in with two fingers,
  the page stays as it is.
- **Short conversations sit at the bottom:** if a history is shorter than the screen, an empty
  element above it fills the height (`grow` in `conversation.tsx`), and the messages sit at the field as in a
  messenger, not at the top with a gap below.
- **Conversation opens at the bottom:** a chat opens at the newest message and stays there, even
  when images, previews or decrypted texts grow afterwards. Until you scroll yourself
  (finger, mouse wheel, keys), every scroll event pulls the list back to the bottom: Safari on the
  iPhone resets a just-set position of a freshly built list to the very top
  shortly afterwards (`use-scroll-place.ts`).
- **No zoom into fields on the iPhone:** Safari zooms into every field with text under 16 px and stays
  zoomed in afterwards; the page then sticks out on the right and slides under Safari's glass bar at the top.
  Fields, select lists and the mail editor therefore use 16 px there (`src/styles.css`, checked
  by `src/lib/ios-zoom.test.ts`).
- **Top edge of the installed app on the iPhone:** iOS 26 lays a blur (“Liquid Glass”) over the top
  roughly 40 pt below the status bar, above the page, which can be turned off neither by CSS nor
  by a meta tag. In the installed app in portrait mode the content therefore starts
  2.5 rem lower (`--safe-top` in `src/styles.css`, checked by `src/lib/ios-edge-blur.test.ts`);
  Safari tabs, landscape mode and other systems stay at the edge of the status bar.
- **Back on the phone:** a screen opened from another one (conversation from the
  list, thread from the conversation) carries `fromParent` in its history entry; its “Back” then goes
  back in the browser's history, so that a swipe afterwards does not land on it again. Without
  this mark (link, notification, reloaded), the parent screen takes its
  place (`src/components/use-back.ts`).

## Tasks { #aufgaben }

Tasks (`src/features/tasks/`, server `server/tasks/`) live in Kontext's SQLite (`tasks`,
`task_links`): Stalwart knows tasks only as CalDAV VTODO, without links to mails, columns
or order.

- **Who they belong to:** every task belongs to an account – your own mailbox or a
  shared one like info@. `/api/tasks` returns all tasks of the accounts in the signed-in
  person's JMAP session; anyone who can do more than read the mailbox may create, change and delete.
  Anyone assigned a task also sees and changes it on a colleague's own
  board; only she may move and delete it there. Done tasks stay in the lists for 30 days.
- **Views:** “My tasks” are those assigned to me and those in my own mailbox without an
  assignee; “Today” includes overdue ones, and tasks done today stay listed, crossed out. One
  board per mailbox (and project) with the columns Open, In progress, Waiting, Done (`status`);
  the order is `position`, and dragging places a task between its neighbors.
- **Boards for projects:** besides its board, an account has further ones (`task_projects`, id `p-…`,
  at most 50 per account); a task sits on one of them (`project_id`) or, without one, on the
  account's board. Anyone who sees the mailbox sees its projects; anyone who may write to it may create, rename and delete
  them (`/api/tasks/projects`). A board is named by its
  key everywhere (`boardKey`: project id, otherwise account id) – in the URL (`?board=`), for the columns
  and under `/dav/`. A project belongs to exactly one account: moved to another account,
  a task lands on that account's board unless a project there is named. When a project is deleted, its
  tasks go to the account's board, into the same column if it exists there,
  otherwise to “Open”.
- **Custom columns:** “Columns” on the board renames, adds (up to ten), reorders and deletes
  (`task_boards` for an account's board, `task_projects.columns` for a project; JSON). “Open” stays first, “Done” last, only “Done” counts as finished;
  custom columns are named `c-…`. Tasks of a deleted column and tasks that move to a board
  without their column land in “Open”.
- **Priority and card order:** `priority` is `high`, `medium`, `low` or null (none); CalDAV writes
  `PRIORITY` 1, 5 or 9 and reads 1–4 as high, 5 as medium, 6–9 as low, 0 or none as no priority
  (RFC 5545, 3.8.1.9). A board's card order is `manual` or `priority`
  (`sort` in `task_boards` and `task_projects`, null = manual), sent next to the columns as
  `sorts` in `GET /api/tasks` and set with `PUT /api/tasks/boards/:key/sort` under the same rights
  as the columns. Setting it leaves the columns as they are.
- **Repeat:** daily, on weekdays, weekly, monthly, yearly (`repeat`). Once it's done,
  the server immediately creates the next one – open, steps unchecked, due on the next date
  after the old due date, but never in the past (`nextDue`); the reminder keeps
  its offset in local time. The done one no longer repeats afterwards, so
  reopening it does not create a duplicate.
- **From a mail:** “Task” in the toolbar (key `t`): title from the subject without
  “AW:/Re:”, linked to the mail and its conversation (`threadId`); on request the
  mail is archived afterwards (the browser remembers this). The mail shows its task in the list and the
  reading pane.
- **From several mails:** “Create tasks” in the selection bar makes one task per
  mail, with a shared date, assignee and board. If the other party of the mail has a
  contact card, it is linked too (also for a single mail).
- **On the contact:** the tasks linked to the card or to a mail the
  person sent or received (From, To, Cc, any address on the card), no matter how old and in
  which mailbox – your own or a shared one you can open
  (`src/lib/task-context.ts`). Instead of searching the mails with the person, the app looks the other way round,
  at the mails tasks point to: one `Email/get` with `from`, `to`, `cc` per account
  (`participants` in `src/jmap/correspondence.ts`), at most 500 per account, those of the most recently
  changed tasks first; all contacts share the result. A mail is identified by account
  and id, not only by the conversation. “Task” creates a linked one.
- **On the event:** “Task for the appointment” in the event (desktop and phone) opens the dialog with the
  event's title and links it (`kind: "event"`, `eventLink`); the task shows the event
  with date and time, and a click opens it in the calendar. Because the calendar only finds what it is
  currently showing, the link carries the event's date in `threadId` (for mails, the
  conversation); for a series it is that one occurrence.
- **In the calendar:** my open tasks on their due date, overdue ones on today, in red;
  in week and day view at their time in the grid next to the events, without a time (and overdue)
  among the all-day ones. Checking off with “Undo” (the circle is small, the hit area around it
  larger, so a click next to it does not open the task); can be hidden under “My calendars”
  (the browser remembers this like hidden calendars).
- **In the bell:** “New for you” – what someone else has assigned to me in the last 7 days
  (`assigned_by`, `assigned_at`; unseen ones count toward the dot on the bell) – and “Tasks
  due” from today and before.
- **Push:** anyone who assigns a task to someone else sends them a notification. A
  reminder (`remind_at`, “Remind” in the task and already in the “New task” dialog, which sends it
  along on creation: at the due time, 15 minutes or an hour
  before, in the morning, the day before, or custom) is sent by the server every minute
  (`server/tasks/notices.ts`, `REMINDER_TICK_MS`) to the assignee, or without an assignee to
  the person who created it – even with the app closed, once (`reminded_at`). If the date
  is moved, the reminder moves along.
- **In other apps (CalDAV):** Kontext offers the boards under `/dav/` as task lists
  (RFC 4791, VTODO only; `server/dav/`), at the address from settings: one list
  per board you have, “Meine Aufgaben (Kontext)” and “Aufgaben info@”, a project as
  “Baustelle Hoffmann (Kontext)” or “… (info@)”. Sign-in is with
  mail address and password; Kontext queries Stalwart's JMAP session with them and caches the
  answer for one minute (so a locked account takes effect at most a minute later). Clients
  read via PROPFIND (with `getctag` and `sync-token`) and REPORT
  `calendar-multiget`/`calendar-query`/`sync-collection`, write with PUT (`If-Match` on the
  ETag) and delete with DELETE. Title, note, due date (times go out in UTC; come in in the
  zone of the `TZID`, without a zone or with an unknown one as Berlin time), done, repeat
  (`RRULE`, only what Kontext knows) and reminder (`VALARM`) go back and forth; “in progress” is
  `IN-PROCESS` in the client and in Kontext the first column after “Open”. Checklist and
  links stay in Kontext. Whatever a client creates keeps its file name and its UID
  (`dav_name`, `dav_uid`).
- **`sync-collection`** (RFC 6578, `server/dav/sync.ts`): the sync token is the board's ctag
  as a URI (`urn:kontext:sync:<ctag>`; the ctag is a hash over the ID and modification time of every
  listed task). Kontext keeps no change log; instead the
  server remembers in memory which tasks with which ETag a board had for the last 50 issued
  tokens. With one of them it compares that state with today's: new and changed
  tasks come with ETag (and with content on request), vanished ones – deleted or done for more than
  30 days – as 404. A token it does not know (any more), for example after a restart,
  it rejects with `DAV:valid-sync-token`; the client then does one full resync (RFC 6578
  §3.2), as it always would without `sync-collection`.
- **App passwords** (`server/dav/app-passwords.ts`, table `app_password`): with two-step
  verification, Thunderbird and the phone do not ask for a code. So under *Settings → Tasks in
  other apps* you create a password per app (`/api/app-passwords`): for this Kontext asks
  for password and code again, signs in to Stalwart with them and keeps the tokens in a
  session of its own (like an [access key for agents](#agenten-mcp)); the password is shown only
  once and stored only as SHA-256 (random, about 100 bits – a slow hash
  would gain nothing). `/dav` recognizes it by its form (five groups of four) and its hash, checks
  the mail address with it and fetches the session with that session's token; “last used”
  is updated at most once a minute. It does not work for signing in to Kontext – that goes to
  Stalwart, which does not know it. Revoking deletes the session along with the tokens; the check runs on
  every request, so a revoked password fails immediately. A wrong or revoked one goes
  to Stalwart like any other password and counts toward the failed attempts.
- **Quick entry** (`src/lib/tasks.ts`): a shortcut `!hoch`, `!mittel` or `!niedrig` (or `!high`, `!medium`,
  `!low`) anywhere sets the priority and is removed from the title. A last word “heute”/“today”, “morgen”/“tomorrow”,
  “übermorgen” (the day after tomorrow), a weekday in German or English or a date like “30.10.” becomes the due date.
  Words and shortcuts are tables (`DAY_WORDS`, `PRIORITY_SHORTCUTS`) with one lookup, independent of the interface
  language; a new word is an entry. A date that does not exist (“31.4.”,
  “29.2.” outside a leap year) stays part of the title; the server only accepts
  real calendar days as due dates.
- **Sync within the team:** after every change the server reports via the
  [live connection](#live-verbindung) which board has changed; everyone who can open this mailbox,
  and the assignees, reload the tasks. The app shows your own changes immediately and corrects
  them if the server says otherwise.

## Team chat { #team-chat }

The chat (`src/features/chat/`, server `server/chat/`) lives in Kontext's SQLite
(`chat_channels`, `chat_members`, `chat_messages`, `chat_reads`, `chat_reactions`); Stalwart has
no chat.
People are their personal account ID from the JMAP session (in Stalwart also the
principal ID); the app fetches the names via the principals, as with tasks.

- **Channels:** `#allgemein` for everyone in the company; one channel per shared mailbox (info@,
  rechnung@), seen by anyone who has the mailbox in their JMAP session – anyone who leaves info@
  also loses the channel; custom channels with selected members (names lowercase with
  hyphens, “Baustelle Hoffmann” becomes `#baustelle-hoffmann`); direct messages to one or
  several people – the same people always end up in the same conversation (`direct_key`).
  The server creates `#allgemein` and the mailbox channels on the first look at the chat.
- **Who sees what:** `canSee` in `server/chat/chat.ts` – every request and every live event
  only goes to people allowed to see the channel.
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
- **Links in messages** are drawn as `ForeignLink` (`src/components/foreign-link.tsx`), which marks
  itself if suspicious ([Where a link leads](mail.md#sicherheit)). One `ForeignLinkGuard` per list
  (channel, thread) listens for all of them, new, edited and older messages included, and holds the
  status line, the question and the menu, so that pointing at a link does not redraw the list. The
  app's own links beside them (files, cards, tasks) are left alone. A `ForeignLink` stands apart from
  the text around it and shows its text without characters that rearrange it (`linkLabel` in
  `src/lib/link-order.ts`), an address always from left to right (`unicode-bidi: isolate`), other
  text in the direction of its first letter (`plaintext`). In a mail's frame nothing is rearranged:
  `src/components/link-text.ts` only reads, and a link that may be shown in another order asks. The
  copy of a mail (`mail-copy.tsx`) shows in the same frame as every mail (`MailFrame`), in a box that scrolls.
- **Formatting** (migration `0044_green_stardust`): new messages carry the value `markdown` in the nullable
  column `chat_messages.format`; older ones have none and show their text
  as typed (`segments` in `src/lib/chat.ts`). The parser (`server/chat/format.ts`, pure, no
  package) knows `**fett**`, `_kursiv_` (only at word boundaries, `rechnung_2026_final.pdf` stays
  text), lines with `- ` as a list and `[Text](URL)` with `http`, `https` or `mailto`. It recognizes links and
  mentions first as fixed building blocks; bold and italic may enclose them, never
  cut them apart. From this the app builds `<strong>`, `<em>`, `<ul>` and `<a>` (`formatted-text.tsx`),
  no HTML from the sender. Channel list, notification, search (`folded`), “Replied to a
  thread” and the screen reader announcement show the text without markup characters (`plainText` and
  `messageSummary` in `server/chat/summary.ts`). An edit keeps the flag; an
  older message does not get it retroactively. In confidential channels the column stays
  empty, and the flag is inside the encrypted content (see
  [Encryption](encryption.md)). The bar above the field (`message-format-toolbar.tsx`)
  appears when text is selected and sits inside the field's frame, so on the phone above the keyboard.
- **Replying in a thread:** “Reply” on a message opens its thread – on wide
  screens next to the conversation, on the phone in its place (there without the keyboard, which only comes with
  a tap in the field). Replies carry `parent_id`, are
  not shown in the channel and do not count as unread there; under the message it says “3 replies ·
  last 10:42” with the avatars, and “New” if some came since the last read. Anyone who has
  written in the thread (including the first message) gets new replies on their device
  (`notifyWho`). There are no replies to replies.
- **Also send to channel:** under the field in the thread there is a checkbox “Also send to channel”
  (like Slack's “Also send to channel”); it applies to one reply. Such a reply carries
  `also_in_channel` (migration `0040_chat_also_in_channel`) and also appears in the channel's
  history, with the line “Replied to a thread: …” above it, which leads into the thread
  (`thread-note.tsx`); in the thread it says “Also sent to the channel” below it. It counts as
  unread in the channel, moves it up in the list and is its last message; the notification
  remains that of a reply. In confidential channels it is encrypted like every message; the
  flag itself is in the clear, and the line decrypts the thread's first message in the
  browser to show its text.
- **Actions on a message** (`src/features/chat/message-actions.tsx`): on the PC, hovering shows
  a small bar beside the bubble (left of your own, right of others'): React next to the bubble, Reply
  (not in a narrow column, `@container` in `message-run.tsx`) and “…”; it takes up no space, nothing
  shifts. Resting the mouse on React opens the quick reactions (`hover-open.ts`); until a click keeps
  them, they take no focus and let a click beside them through. On the phone
  there is nothing next to the bubbles: a long press (`use-long-press.ts`) opens a sheet from the bottom
  with the reactions in a row and below them Reply in thread, Copy text, Task,
  Edit and Delete, as in messengers. Text in bubbles cannot be selected there
  (the long press belongs to the message); “Copy text” is there instead. A screen reader
  reaches the sheet via an invisible “Message actions” button. A right-click on the message
  (`ui/context-menu.tsx`) opens the reactions and the sheet's actions as a menu (`MessageItems` in
  `message-menu.tsx`, also behind the bar's “…”); a photo has its own with open, copy and save
  (`photo-actions.ts`); a web link opens the link's menu (`link-menu.tsx`), also within marked text, while
  files in it (not voice messages), `mailto:` links, other marked text and a message being edited keep
  the browser's menu. A channel in the sidebar has the same right-click menu as “…” above the
  conversation (`ChannelItems` in `channel-menu.tsx`).
- **Reactions:** 👍 ❤️ 😂 🎉 👀 ✅ 🙏 via the smiley on every message (on the phone in the sheet), each
  emoji once per person (`chat_reactions`); a click on a reaction sets or removes your own, and the tooltip
  says who. Arrives for everyone immediately, without a notification.
- **Any emoji:** “+” after the seven (on the phone in the sheet) opens `emoji-picker.tsx`: a search
  by German and English words (“daumen”, “thumbs”, umlauts also as ae/oe/ue/ss), a
  row of categories and a good 430 emojis in a grid. The list is text in
  `src/lib/emoji-faces.ts` and `emoji-things.ts`, one line per emoji with its words, without a
  library: a complete Unicode list with names in two languages would be many times
  larger, and whatever is missing the device's keyboard provides. The server accepts any single emoji
  (`isOneEmoji` in `server/chat/chat.ts`): exactly one grapheme cluster (`Intl.Segmenter`, UAX #29)
  of emoji characters, with skin tone, ZWJ sequences, flags (two regional indicators or England's
  tag sequence) and keycaps (“1️⃣”); not words, digits or several emojis in a row,
  at most 32 characters.
- **Order of the emojis:** `GET /api/chat/emojis` gives the quick row and the frequently used ones,
  for oneself only. They come from one's own rows in `chat_reactions` of the last eight weeks; there
  is no counter, so a reaction taken back, deleted or past the retention no longer counts.
  `src/lib/emoji-ranking.ts` gives each use one point that halves every 7 days. The default emojis
  have at least one point, so a single use moves nothing. All places but the last are computed as of
  the start of the day (UTC); the last goes to the latest emoji used within a week that is not in
  the row. A picker takes both lists from `useEmojiRanking` (`src/chat-core/`), which holds them
  still while it is open.
- **Retention:** Company admin sets under “Team chat” how long messages
  are kept (unlimited, 30 days to 5 years; `company_setting` `chat_retention_days`). The server
  deletes older ones on save, on startup and hourly (`server/chat/retention.ts`), together with
  cards, reactions, photos and files; a thread only goes once its last reply is that
  old too. At the start of the history it says how long messages are kept.
- **Photos and files:** up to 10 per message, 25 MB per file; via paper clip, camera (phone),
  dragging onto the conversation or pasting. The app shrinks photos beforehand (longer side
  2048 px, JPEG) so they arrive quickly on the go too, and sends a preview image along
  (640 px, `<id>.thumb`), which the history loads instead of the photo; opened large, the photo
  itself comes. The server stores them under
  `chat-files/` next to the database (`chat_files`, `server/chat/files.ts`) and only hands them
  to people who see the channel; the browser displays photos (JPEG, PNG, WebP, GIF), everything else
  is downloaded (`Content-Security-Policy: sandbox`, never HTML or SVG from the same
  origin). Uploads that were never sent are deleted by the server after one day.
  “Download” on a photo opens the share menu on iPhone and iPad (“Save Image”,
  `use-shared-file.ts`): Safari's download page would have no way back in the installed app.
  Other files open there next to the app; Android and desktop download as usual.
- **Voice messages:** the app records with `MediaRecorder` (Opus in WebM, in Safari AAC in
  MP4; `src/lib/voice.ts`) and uploads the recording like a file, with `kind=voice`: Bun
  reads the type of a file in the form from its name (`.webm` would be `video/webm`), so the server
  sets it by extension (`voiceType` in `server/chat/chat.ts`). It serves audio (`AUDIO_TYPES`)
  like photos with its type, and with byte ranges (`Range`,
  `server/chat/range.ts`), without which Safari plays nothing. The app computes length and waveform
  from the decoded sound (`OfflineAudioContext`), because a browser's WebM recording does not state
  its length; for your own recording already from the local file while it uploads
  (`use-attachments.ts`, cached under the file ID), so the sent message appears with its
  waveform right away. Until then the recording bar stays, and the file does not appear as an
  attachment above the field. An `AnalyserNode` on the microphone reads the level during recording
  (`use-voice-recorder.ts`, `liveLevel` in `src/lib/voice.ts`); the app reads playback progress
  every frame (`requestAnimationFrame`), because `timeupdate` only comes about four times per
  second. On playback the app sets the audio session to “playback”
  (`src/lib/audio-session.ts`, Audio Session API): on the iPhone, decoding otherwise makes it
  “ambient” (muted by the silent switch), a recording leaves it at “play-and-record” (quiet,
  at the earpiece), and the first playback would stay silent. Under “playback”, however, Safari
  ends the microphone: as long as a recording or a call holds it (`holdMicrophone`), the
  session stays with the browser, and a new recording pauses playback first. In a
  confidential channel the recording is encrypted like any file.
- **Cards:** mails, tasks and contacts are attached to a message as a card (`chat_cards`).
  The card records what it is about (subject, sender, time; title; name, company, email) – only
  someone who may see the mail, task or contact anyway can open it. Everyone else sees that
  snapshot marked “No access · belongs to …”; nothing is copied. “No access” only shows when the
  account is not one of the person's mailboxes (own, shared, handed over), whose boards they see
  too; the JMAP session would not do, it also lists colleagues who shared just an address book or
  calendar. While the lists load, and for an own task or contact the list no longer has (done
  over 30 days ago, deleted), the card stays plain. A task card shows its current status.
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
- **Editing and deleting:** only your own messages; an edited one carries “(edited)”,
  a deleted one keeps its place (“Message deleted”), and text, cards, photos and files are
  then really gone. Both arrive for the others immediately.
- **Search:** across all channels you see – in the text and in the cards (subject, title, name),
  from two letters on; a hit leads to the spot in the history, a reply into its thread.
  Case does not matter, umlauts included: every message carries its text and the
  titles of its cards in lowercase (`folded`, filled in for older messages at startup), since
  SQLite only compares case-insensitively for ASCII.
- **Mute, leave, delete:** muted channels do not count toward the unread count on the chat
  and the app icon and do not notify. Any member can leave a custom channel (the
  last one takes it along, as with deleting); only whoever created it can delete it – with all
  messages and files.
  `#allgemein`, mailbox channels and direct messages can only be muted.
- **New members:** anyone who joins a channel has read it up to that point; in `#allgemein` and the
  mailbox channels, without a read marker only the last seven days count as unread.
- **Task from a message:** in every message's menu; the task is linked to the message
  (`kind: "chat"`), the message shows the task with its status, and the task leads
  back to the message. From the channel of a shared mailbox it lands on that mailbox's board.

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
- **Video layout** (`src/lib/call-layout.ts`): With two people, the other person fills the area and
  your own picture sits small in the corner (portrait on a phone). From three people on, a grid that
  fills the area; the number of columns follows the measured size so that the pictures get as big
  as possible – stacked on a phone held upright, side by side on a computer, scrollable with very
  many. A shared screen gets the area, the cameras a strip below it.
- **Connection:** Signaling goes through Caddy (`/rtc`, WebSocket on Kontext's address), audio and
  video directly to the server: UDP 7882 for all calls, TCP 7881 if UDP is blocked. Both are
  encrypted (WebRTC, DTLS-SRTP); LiveKit itself could record, Kontext does not.
- **Video meeting on an event:** “Add video meeting” in the event creates a link
  `https://kontext.firma.de/meet/<id>` (`/api/meet`, 128 random bits, nothing stored – the link is
  the key). It goes into the event as `virtualLocations` (in iCalendar `CONFERENCE`) and also as a
  line in the notes, because not every guest's mail program shows online locations. On the event,
  “Join” leads there; as the event may come from outside, the link is a `ForeignLink`, as is the
  video link on the [answer page](#einladungen) of an invitation.
- **Guests:** The page `/meet/<id>` works without signing in. Colleagues join as themselves, at any
  time; guests enter their name and only get in once someone from the company is there (until
  then the page asks every few seconds). So a forwarded link never opens an empty room for
  strangers. Guests appear on the tiles as “Name · Guest”.
- **Without LiveKit** (no `LIVEKIT_*` settings) calls are off: the app asks `/api/calls` and shows
  no buttons; events offer no video meeting.

## Telephony { #telefonie }

Kontext makes phone calls through a **phone box** in the customer's office: a container with
Asterisk and the box agent (`box/`), on a thin client, a Pi, the company server or a NAS. The box
registers as a SIP device (an IP phone) with the existing phone system: a Fritzbox on the office
network or a cloud phone system on the internet. The phone system stays on the line, and the
numbers and desk phones stay as they are. Kontext itself (server `server/phone/`, app
`src/features/phone/`) keeps running on the VPS.

```mermaid
flowchart LR
  PBX["Phone system<br>(Fritzbox or cloud)"] -->|"SIP/UDP (box as SIP device)"| Box["Phone box<br>(Asterisk + agent)"]
  Box -->|"WebSocket, from inside out"| Server["Kontext server"]
  Box -->|"SIP/TCP 5060, RTP"| SIP["LiveKit SIP"]
  SIP --> LiveKit
  Browser -->|WebRTC| LiveKit
```

- **No open ports at the customer's site:** The box opens a WebSocket connection to Kontext
  (`/api/phone/box`) and keeps it open. Kontext sends it the whole target state (registration
  with the phone system, access to LiveKit SIP) with a version; the box writes Asterisk's configuration from
  it (`box/agent/asterisk-config.ts`) and reports calls back: ringing, answered, ended (with a
  Q.850 cause). Events carry a sequence number; after a disconnect the box resends what Kontext has
  not confirmed. Without Kontext it keeps making calls with the last configuration
  (`/data/config.json`).
- **Applying the configuration:** The agent writes the files to `/etc/asterisk` and reloads
  Asterisk through the manager interface (AMI, 127.0.0.1 only) with `core reload`; for that its
  user needs the `command` permission (`box/entrypoint.sh`). If Asterisk refuses, the box reports
  an error for the configuration instead of reporting it as applied (`refusalOf`). Without “Cloud
  phone system” it resolves the registrar's name to IPv4 beforehand (`box/agent/registrar.ts`): `fritz.box` also points to the
  Fritzbox's IPv6 address, but the box's transports are IPv4 – otherwise Asterisk would never send
  the registration, and calls from the IPv4 address would match no endpoint.
- **Cloud phone system:** With “Cloud phone system” on, the box looks up `_sip._udp.<registrar>`
  (SRV) for a registrar without a port and sends to the target found there as the outbound proxy;
  the SIP URI keeps the provider's account domain (`cloudRegistrar`). Behind the office router it
  answers to where packets come from (`rtp_symmetric`, `force_rport`, `rewrite_contact`) and
  registers every 60 seconds instead of every 300, so the router keeps the way back open. SIP runs
  over UDP only (`transport-udp`); a provider whose SRV record switches UDP off gets an error.
- **Pairing:** In the company administration under Telephony there is a code (valid for 30
  minutes). The box exchanges it once for a token (`POST /api/phone/box/pair`); both are stored in
  the database only as SHA-256. After 10 wrong codes in 15 minutes Kontext accepts none from the
  same IP address for a while. You give the box the code on its first start or on its status page
  (`http://<box>:8089`), which otherwise only shows whether it is connected and registered with the
  phone system (once paired it reloads every 5 seconds). The company administration likewise checks
  every 3 seconds while a box is waiting, offline or not registered.
- **A call comes in:** The phone system rings the box (and the desk phones). The box reports “ringing”;
  Kontext creates the call but does not look into the address book – the app does that with the
  permissions of the signed-in person (`contactOfNumber`, numbers in E.164,
  `server/model/phone-numbers.ts`). The people selected under Telephony see a card: contact,
  company, last mail, next event, “Answer” – also as Web Push.
- **Answering in Kontext:** Kontext gives the call a room and tells the box “answer”. Only then does
  Asterisk dial LiveKit SIP (`<uuid>@…`, the dispatch rule turns it into the room
  `kontext-phone-_<uuid>`) and connect the caller – until then the desk phones keep ringing, and
  whoever picks up first has it. If someone picks up on a desk phone, the call shows in the list as
  “Answered on the phone” (cause 26), otherwise as “Missed”.
- **Calling out:** “Call” on the contact or on the Phone page: Kontext creates the call and room,
  the person joins the room, and the box first dials LiveKit SIP (that room) and then the number
  through the phone system (national with 0, abroad with 00). A keypad sends tones (DTMF) for voice
  menus.
- **Missed calls as tasks:** If a board is selected in the company administration (a person's own
  or a shared mailbox's), a missed call creates “Zurückrufen: <Nummer>” (“Call back: <number>”)
  there, due today and linked to the call (`callbackTask`). If someone then talks to the number –
  a callback from Kontext, or the number's next call is answered –, the server checks the task off
  (`answeredCallbacks`). Withheld numbers get no task.
- **Announcements:** Recorded in the company administration (MediaRecorder) or uploaded; the
  browser turns them into WAV at 8 kHz, mono, 16 bit (`src/lib/wav.ts`), the server only checks
  them (`server/model/phone-sounds.ts`) and stores them under their checksum next to the database
  (`phone/sounds/`). The configuration tells the box which announcements it needs; it downloads
  each once (`/api/phone/box/files/sounds/<id>`, with its token) before applying the rest.
- **Voicemail:** If it is on, a call rings for as long as set, then the box picks up
  (`kontext-mailbox`): event “mailbox” (the card in Kontext disappears), announcement, beep,
  `Record()` for up to two minutes. When the caller hangs up, the agent uploads the recording
  (`PUT /api/phone/box/files/voicemail/<anruf>`), and only then reports the end. Kontext stores it
  with the call (`phone/voicemail/`, playable in the list) and puts a mail with the recording into
  the chosen mailbox: with `Email/import` through the session of someone who may write there
  (`server/jmap-server.ts`), just like the tasks from rules.
- **Opening hours:** checked by the box itself, so that they apply even without Kontext: at the
  start of every call closed days, then the open periods, both with `GotoIfTime` in Europe/Berlin
  (`box/agent/dialplan.ts`). Outside them it reports “closed” instead of “ringing” – Kontext creates
  the call without ringing and without Web Push as “Outside opening hours” –, plays the
  announcement and, if voicemail is on, records a message. Asterisk knows no years for days; so
  Kontext only sends days from today up to before the same date next year (a day further away
  would close the same date this year) and resends the configuration once a day. The company
  administration does not accept days that do not exist (“2026-02-30”). The holidays of the chosen
  federal state come from `src/lib/holidays.ts` (see [Holidays](#feiertage)).
- **Direct lines:** Each additional number is another SIP device in the same phone system that
  only responds to that number there; the box registers with each (`fritzbox-<id>`). Calls come in over
  the first endpoint (matched by address) and reveal their line through the dialed number, the user
  name (`contact_user`, in the dialplan `${EXTEN}` → `Line`). Kontext then rings only the people of
  that direct line (all at once). Whoever is on a direct line calls out with it: the agent sets
  `KONTEXT_OUT=fritzbox-<id>` on the originate.
- **Desk phones (Snom):** register with the box, not with the phone system (PJSIP endpoint
  `desk-<id>`, the box is their registrar). They fetch their settings from the box
  (`http://<box>:8089/snom/<mac>.xml`, `box/agent/snom.ts`): account, language, tones, time zone.
  The SIP password goes out only once, on the first fetch after creation
  (`box/agent/handed-out.ts`) – otherwise anyone on the office network could fetch the address with
  the MAC; later the phone keeps its password. They
  ring together with Kontext (`Dial` instead of `Wait`, each line its phones: a person's phone for
  that person's numbers, a shared one for the first); whoever picks up reports through
  `kontext-answered-here` with their endpoint. They reach each other by speed dial; calls to the
  outside go through the phone system (with their person's direct line) and appear in the list. Kontext
  reaches them by speed dial, also when transferring.
- **Voice menu:** After the opening hours the box picks up (`kontext-menu`), plays the announcement
  with `Background()` and waits for a key. A key sets `KONTEXT_CHOICE` and rings (Kontext rings the
  people of that key, all at once, and shows the topic on the call) or leads to voicemail (through
  `kontext-in,mailbox`, which reports “mailbox” with caller and key, so that Kontext creates the
  call the message belongs to); without a key it rings as usual. Because the call is already answered
  by then, the box plays the ringtone itself (`Playtones(ring)`).
- **Block list:** checked by the box at the very start, before opening hours and ringing: the
  blocked numbers in every form the phone system can deliver them in (national, `+49`, `0049`, `49`,
  `numberForms`), and withheld numbers if wanted. It reports “blocked” and rejects (cause 21);
  Kontext puts the call in the list as “Blocked”, without ringing. At most 1000 numbers
  (`MAX_BLOCKED_NUMBERS`), so that the configuration with all forms fits into the protocol.
- **Statistics:** `GET /api/phone/stats` computes from the calls you may see
  (`server/phone/stats.ts`): calls, answered and how quickly, missed (by weekday and hour in
  Europe/Berlin), outside hours, messages, who answered.
- **Door intercom** (Fritzbox only): The Fritzbox's door intercom calls its phones through an internal number
  (usually `**11`). When a call comes from it, it rings for the people chosen for it, with
  “Open door”: Kontext sends the box `door-open`, it redirects the line to `kontext-door-open`,
  picks up, sends the code as DTMF (`SendDTMF`) and hangs up. With “Talk” you answer as usual.
- **Fax:** One of the box's lines is the fax number (ideally a number of its own, so another IP
  phone). The box answers calls to it like a fax machine (`kontext-fax`, `ReceiveFAX` with
  res_fax_spandsp), reports “fax” and, at the end, the path; the agent makes a PDF with `tiff2pdf`
  and uploads it (`PUT /api/phone/box/files/fax/<anruf>`). Kontext stores it with the call
  (`phone/fax/`) and puts a mail with the PDF into the chosen mailbox, as with voicemail.
- **Recording calls:** If the company administration allows it, the call window has “Record”.
  Kontext sends `record`; the box takes the outside line out of the room (`kontext-record-call`),
  plays the chosen announcement (“Dieses Gespräch wird aufgezeichnet”, “This call is being
  recorded”: the consent required by § 201 StGB), starts `MixMonitor` (both directions, `a` appends
  on a restart) and dials it back into the room. “Stop recording” sends `record-stop`
  (`StopMixMonitor`). At the end of the call `kontext-ended` reports the file as `Talk`, the agent
  uploads it (`PUT /api/phone/box/files/recording/<anruf>`), Kontext stores it with the call
  (`phone/recordings/`); the list shows “Recording m:ss” with the voice message player from chat
  (`VoiceMessage`; the browser's built-in one rearranges itself on Android on every load). It is
  not mailed.
- **Presence:** Whoever is in a phone room or talking on a desk phone is “on a call” – that goes
  out to everyone as `phone-people` (chat shows it on the person). Do not disturb and Away (until a
  time) are stored in `phone_status`; whoever is unavailable drops out of the ring plan
  (`withoutUnavailable`, also with “in order”), gets no Web Push, and their desk phone does not ring
  (the box gets a new configuration, also when “Away until” expires: with every configuration the
  service sets an alarm for the next end, at most six hours, and after a restart it sends it
  anyway when the box connects).
- **Who rings when:** Everyone at once or in order (each person for a while, then everyone,
  `ringingFor`). The app computes the order itself from the start time and the plan (the card
  appears when it is your turn); Web Push goes to whoever's turn it currently is. The box also rings
  a mobile phone through the phone system after the set time (`Dial` in `kontext-in`, second line; if
  the time is beyond the ringing duration, it does not ring); if it picks up, the box reports
  “answered” with `forwarded` and the call shows
  in the list as “Answered on mobile”. As long as it is ringing, you can still answer it in Kontext
  (a redirect ends the `Dial`).
- **Transferring:** A call lives in its LiveKit room, so transferring means changing who is in the
  room (`server/phone/transfer.ts`). To a colleague: the call rings for her (`offeredTo`); if she
  answers, it is hers and she joins the room; as soon as LiveKit's webhook reports her in the room,
  the person handing over leaves it. To a number or a phone on the Fritzbox (`**610`): the box
  dials it into the same room (second line through the phone system, which needs two free lines for
  that); once picked up, you leave, and both keep talking through the room. Kontext remembers who
  from Kontext is in which room; if only one side is left (people in the room plus connected lines,
  `roomIsOver`), it hangs up the remaining lines – also when the caller hangs up and only the
  colleague's mobile would still be on.
- **Hold, consultation, three-way conference:** “Hold” sends the box `hold`: it redirects the
  outside line to `kontext-hold` (hold music), which takes it out of the room; “Resume” (`resume`)
  dials the room again (`kontext-resume`). A held line still counts as a side, so the room does not
  end. “Add to call” is an offer like a handover, except that the call stays with the person asking
  (`offeredJoin`); whoever is in the room may hold and hang up. If colleagues are still on the call,
  the red button says “Leave call” and hangs nothing up.
- **End of a call:** the outside line reports it itself, wherever it currently is (ringing, in the
  room, on hold, on voicemail): a hangup handler (`kontext-ended`) instead of the `h` extension per
  context. An outgoing call that is not answered reports its end through the line into the room
  (`kontext-out-ended`, reason from `DIALSTATUS`). CI has Asterisk read the configuration with all
  features (`box/sample-config.ts`).
- **Hanging up:** in Kontext (the box hangs up, with all lines dialed in), by the caller (the box
  reports the end) or when the person leaves the room, say because the tab is closed (LiveKit's
  webhook) and nobody is left.
- **LiveKit SIP** needs Redis (to coordinate with LiveKit). On startup Kontext sets up an inbound
  trunk with a password (boxes only) and the dispatch rule (`server/phone/livekit-sip.ts`); the
  company administration shows whether that worked.
- **Emergency calls and short numbers:** The box dials 110, 112 and other short numbers (115,
  116117, 11880) as they are, through the phone system – the same line as the desk phones
  (`dialTarget`). With a Fritzbox, the phones on it keep working if the internet goes down.

## Live connection { #live-verbindung }

Every open app keeps a connection `/api/live` (server-sent events, `server/live/`). The server
only remembers who is connected (`hub.ts`) and sends each event to those who may see it: new
messages, “is typing …”, read markers, changed channels, who is online, changed task boards, calls,
phone calls, changed [shared data](#geteilte-daten) and [who is at a shared mail](#wer-ist-an-der-mail). Stalwart still reports mail itself (JMAP Push), except in accounts that are only
shared ([Deputy](#vertretung)).

- A comment every 25 seconds so that proxies do not close the quiet connection; Caddy does not
  compress the two streams (`deploy/Caddyfile`), otherwise events would arrive late.
- The server asks Stalwart who may see what (JMAP session) and remembers it per session for half a
  minute; a changed permission applies at the latest after that, and at once when the person's app
  fetches its JMAP session again ([Deputy](#vertretung)).
- The proxy puts a comment ahead of Stalwart's event stream (`server/jmap-proxy.ts`), because Bun sends
  the headers only with the first bytes and the app catches up once it is connected. The app
  requests the stream past the HTTP cache (`src/jmap/push.ts`); otherwise Chrome lets a second tab
  wait until the first has its answer.
- After 15 minutes the server ends the connection, and the browser reopens it right away – with the
  current permissions from the JMAP session. The app also reopens it when its accounts change.
  After an interruption the app reloads chat, tasks and shared data so that nothing is missing.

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

## Printing { #drucken }

“Print” in the mail's “…” menu, `p` or Ctrl+P (Cmd+P) prints the open mail, not the app around it:
`src/lib/print.ts` builds a page of its own (subject, from, to, cc, date, the mailbox for shared
mailboxes, the text, the names of the attachments; light, A4), `print-mail.ts` loads it into an
invisible frame without scripts and opens the browser's print dialog. The text is the same cleaned
text as in the reading pane, and embedded images come along. Images from the internet come along
exactly when the reading pane shows them: the sender is trusted and verified, or you clicked
“Load” on this mail. `src/features/mail/remote-images.ts` remembers that choice per mail for the
session, and the reading pane and printing both read it from there. Even then the frame stays
without scripts, and the page has its own Content Security Policy (`printPolicy` in `print.ts`):
only images may come from outside, no stylesheets, fonts or media. A slow image holds up the print
dialog for at most eight seconds (`print-frame.ts`).

The calendar prints the same way (`src/features/calendar/print-calendar.ts`): the printer in the
calendar's header, `p` or Ctrl+P. `src/lib/calendar-print.ts` works out what goes on the sheet –
per day the events of the calendars shown, all-day ones first, then by start; an event that starts
before the day or ends after it appears as “22:00–” or “–10:00”, and a day it fills from midnight
to midnight as all-day. In the month view, weeks without a day of the month are left out, and each day
gets as many lines as fit with four to six weeks on landscape A4 (`monthLines`); the rest appears
as “+2 more”. `src/lib/calendar-print-document.ts` builds the page from that (landscape A4, week as
seven columns with location, month as a grid with only start and title). Titles and locations come
from others (invitations, shared calendars) and are escaped; the calendars' colors go into the CSS
only as hex code or color name (`safeColor`), and the page has the same Content Security Policy as
the mail. You print the week from the week and day views (both have loaded the week); the list
prints its first seven days, because it has not loaded more – a week from Monday would need events
before its first day. Mail and calendar share the invisible frame
(`src/components/print-frame.ts`), and Ctrl+P as well (`src/components/use-print-key.ts`).

## Selecting several mails { #mehrere-mails-auswahlen }

On desktop every row has a column of its own on the left with the sender's picture, which turns into
a checkbox when the mouse is over the column; a click anywhere in the column selects without opening
the mail, because the column sits next to the link, not on top of it. Ctrl/⌘-click on the row
selects it, Shift-click adds the range from the mail clicked last, whether it was selected or opened
(`rangeStart` in `src/lib/selection.ts`), `x` the open mail. A plain click still opens the mail, as
in Gmail: list and reading pane are side by side, and the selection stays. On phones and
tablets, which cannot hover, selecting starts with “Select” beside the title or a long press on a
mail; while it is active, a tap on the row selects instead of opening the mail (`rowClick` in
`src/lib/selection.ts`, `src/components/use-long-press.ts`). While something is selected, a bar
lies over the list's title and search, so the rows do not move; it repeats the search term, and `/`
clears the selection before it focuses the search. Its actions: archive, delete, snooze, spam,
read/unread, flag, tasks, forward as attachment, category, move. They stay on one line: what has no
room goes behind “More actions” (`src/lib/fitting.ts`), next to replying when one mail is selected.
On the phone the list's header scrolls with the rows (`src/features/mail/list-scroll.ts`), and only
this bar stays at the top; the same goes for the bar in Contacts.

From `md` on, the list's right edge can be dragged between 320 and 640 px, or moved with the arrow
keys; a double-click brings back the default (`src/components/shell/list-column.tsx`). The width is
kept per device, and the reading pane always keeps at least 360 px,
from `xl` on 608 px, because the footer of a new mail is wide.

Selection is by account and mail (`src/lib/selection.ts`), because “All inboxes” and search mix
mailboxes. Actions run per account and folder the mails come from; category, move and
forward as attachment are only offered when all selected mails are in one mailbox, because categories
and folders belong to the mailbox and the new mail is sent from it. Whatever is no longer in the list
drops out of the selection; another folder or a new search starts with no selection.

## Search { #suche }

Search (`/mail/all/search?q=…`) covers all folders and mailboxes, trash and spam only with
`in:papierkorb` / `in:spam`. `src/lib/mail-search.ts` splits the text into words and operators
(German and English: `von:`/`from:`, `an:`, `betreff:`, `hat:anhang`, `ist:ungelesen`,
`ist:markiert`, `in:`, `nach:`, `vor:`, `kategorie:`/`label:`) and builds an `Email/query` filter
per account from them; the accounts' lists are merged as in “All inboxes”.

Stalwart searches with word stems, but finds a word that is already its own stem (“Angebot”) only
in exactly that form. So for every word the app also queries its base form (“Angebote” →
“Angebot”, “Rechnungen” → “Rechnung”). Stalwart does not find compound words (“Wartungsvertrag”
for “Wartung”).

**Attachments:** Since Stalwart 1.0 the `text` filter also searches the text in PDF, Word, Excel,
PowerPoint, OpenDocument, EPUB and RTF attachments (`crates/jmap/src/email/query/text.rs`, field
`Attachment`), so also in mails that Kontext files from additional mailboxes. With every search
page the app queries `SearchSnippet/get` (RFC 8621 §5, in the same request via a back-reference to
the ids). Stalwart only highlights subject and text there; a hit for a free word without
highlighting in a mail with an attachment, where the word also appears in no address (not in Cc or
Bcc either, which the filter searches too), was in the attachment and gets “in attachment”
(`src/lib/attachment-hit.ts`). A mail without an attachment never gets it: Stalwart also finds
word forms the snippet does not highlight (“Haus” in “Häuser”). If Stalwart refuses
`SearchSnippet/get`, the app queries the page without it and shows the hits without the note.
Operators like `von:` do not search attachments.

**Search index:** After the switch to 1.0 Stalwart rebuilds the index (`stalwart-migrate` does not
copy it); until then search does not find everything. The company administration then shows
“Search is still being built” with the number of waiting entries, from `x:IndexQueueStatus`
(`server/company/search-index.ts`, permission `sysIndexQueueStatusGet` of the role
`Kontext-Server`).

Suggestions while typing come from the contacts (for `von:`/`an:`), the folders (for `in:`), the
operators and the recent searches (per device in the browser, until you sign out).

### Searching everything { #suche-ueber-alles }

Ctrl+K (`src/features/search/`) has no index and no route of its own. `hits.ts` asks the hooks the areas use
themselves: `useContacts` and `useTasks` filter what is loaded, `useEventSearch` and `useMailHits` ask Stalwart 250 ms
after the last letter. `useMailHits` builds the same filter per account as the results page
(`useSearchSources`), but loads only the newest five and no snippets. Queries are keyed by the text, so a late answer
to an earlier text is never shown. A source that fails is named in the status line (`gaveNoAnswer` in
`src/lib/query-answer.ts`), the others stay. “All results in …” hands the text to the area as `?q=`; calendar, contacts
and tasks take it into their field and remove it from the address (`src/components/use-search-words.ts`).

Settings and areas are filtered in the browser, from the list the settings' navigation uses
(`useVisibleSections` in `src/features/settings/section-list.ts`); card titles are in `setting-hits.ts`.

The start loads the key, the dialog and the field (`global-search.tsx`, `search-panel.tsx`), so nothing typed is lost and
iOS opens its keyboard; where the results come from (`hit-source.ts`) is its own chunk, loaded when it is first opened.
Before a result opens, a mail being written is saved as a draft (`flushDrafts`). Ctrl+K is free in the editors: Tiptap's link extension has no key, and the chat uses only
Ctrl+B and Ctrl+I. Browsers use it for their own search but let the page take it. On Apple devices only Cmd+K
counts, because Ctrl+K deletes to the end of the line in every text field there. A received mail is shown in a frame of its own;
`mail-frame.tsx` passes the key on from there.

### Searching events and tasks { #termine-und-aufgaben-suchen }

**Events** are searched by Stalwart: `CalendarEvent/query` with the `text` filter per visible
calendar (`src/jmap/calendar.ts`, `searchEvents`), without `expandRecurrences`. That way Stalwart
searches all time instead of a window and returns a series as one hit; `text` covers title,
description, location, organizer and participants, names as well as addresses, and `start` is
allowed as a sort order (`TEXT_FIELDS` and `EventSortKey::Start` in
`crates/jmap/src/calendar_event/query.rs`, the participants including `CN` from
`crates/groupware/src/calendar/index.rs`). Each calendar returns at most 50 events, the latest
first; `src/lib/event-search.ts` merges them: upcoming ones by start, then past ones, most recent
first; a series counts with its first event. As in mail, Stalwart finds whole words and word stems,
not parts of words (“Hoffmann”, not “Hoff”). A hit opens `/calendar?event=…&account=…&date=…`; the
view finds the day's event via `baseEventId` (`findLinkedEvent`). Hidden calendars are left out,
because the view does not load their events.

**Tasks** are all loaded by the app anyway (`/api/tasks`); `taskMatches` in `src/lib/tasks.ts`
filters them in the browser by title, note, checklist and the name of the assigned person, each
word also as part of a word. The server gets no search of its own.

## Conversations { #unterhaltungen }

The list stays in the order the mails come in; the conversation is shown where it helps – when
reading (`src/features/mail/conversation-view.tsx`, `src/lib/conversation-cards.ts`,
`src/lib/conversation.ts`). The basis is JMAP's threads (RFC 8621 §3): Stalwart keeps every mail in
a conversation, across all folders of an account – including the replies in the Sent folder.
Drafts, trash and spam do not count; the mail being read always does.

- **When reading, as cards (default):**
  - Reading in Trash or Spam, the mails there count too.
  - Every mail is a card (`mail-card.tsx`). From ten mails on, all but the first and the three
    newest fold into one row, never the mail chosen in the list.
  - Copies of one mail in several folders (the same Message-ID, for example oneself in Cc) are one
    card: the copy being read, else the one in the Sent folder, else the first. Marking read or
    unread and deleting from the card apply to all copies.
  - Open at first are the newest card, the one of the mail chosen in the list and every unread one,
    also when only a copy is unread (`opensAtFirst`); the others are closed. That is decided when a
    card first appears and kept, so an unread card stays open once it has been read; after that
    the hand decides. Choosing another mail of the conversation in the list decides it anew for
    every card not opened or closed by hand; the card of the chosen mail opens in any case.
  - An open card loads its mail like the reading pane does for one mail and marks it read; a closed
    one is a single line and loads nothing.
  - “Last sent” is the newest mail with a copy in the Sent folder, “Last received” the newest
    without one; a mail waiting in [Scheduled](#geplant) is neither. Both only from two mails on.
  - “In reply to …” appears when the first `In-Reply-To` (RFC 5322 §3.6.4) names a mail of the
    conversation other than the one right before it; for that the thread is fetched with
    `messageId` and `inReplyTo` (RFC 8621 §4.1.3).
  - The head with subject and participants stays at the top; on the phone it scrolls away with the
    mails, so the text gets the room. Below the newest card,
    `reply-buttons.tsx` answers that mail (on the phone at the bottom of the screen), so where the
    answer goes follows `src/lib/reply-target.ts`; the keys `r`, `a` and `f` and the toolbar's
    “More” do the same. An answer from a card or below it names its mail in the search parameter `source`
    (`composeSource` in `src/features/mail/search-params.ts`), so `email`, the mail chosen in the
    list, stays.
    Archive, delete, move, spam, unread and snooze in the toolbar apply to the whole conversation in
    the folder, as when the list is grouped; the other actions (flag, assign, category, print and
    the rest of “More”) to the mail chosen in the list. The toolbar's own “Reply” is hidden.
- **As one mail:** “Single email” (Settings → Appearance, per device, like the order of the cards in
  `src/mail-core/conversation-settings.ts`) shows above the mail, collapsed, “3 earlier messages in
  this conversation”, below it the replies that came since. A row leads to that mail; replies from
  the mailbox itself carry “Sent”, in shared mailboxes with the colleague's name instead of
  “(Allgemeine Anfragen)”.
- **Quotes collapsed:** The quoted original under a reply is collapsed (“Show quoted text”) –
  recognized by Kontext's own quote (“On … wrote:” and `blockquote`), by Gmail's `.gmail_quote`,
  Outlook's `#divRplyFwdMsg`, Thunderbird's `.moz-cite-prefix`, and in plain-text mails by
  “> ” lines. If a mail consists only of the quote (a forward), it stays whole.
- **Who replied:** Mails with `$answered` show a small arrow in the list, in shared mailboxes with
  the name and time of the reply from the Sent folder (“Jonas · 14:02”) – so that two people do not
  reply to the same customer. The list fetches the threads for that in one request per mailbox.
- **Grouped, if wanted:** “Group emails into conversations” (Settings → Appearance, per device)
  shows one row per conversation (`collapseThreads`, RFC 8621 §4.4.3) with the participants and the
  number of mails; archive, delete, move and spam then apply to all mails of the conversation in the
  folder, flag to the one. Search still shows individual mails.
- **Sorting:** one choice per device for all lists (`src/features/mail/sort-setting.ts`, like the
  grouping in `localStorage`). `src/lib/mail-sort.ts` turns it into the `sort` of `Email/query`
  (RFC 8621 §4.4.2) with “newest first” as the second criterion; Stalwart (0.16.27 as well as
  1.0.1) supports `receivedAt`, `size`, `from`, `subject` and the keyword criteria
  (`crates/jmap/src/email/query.rs`). Unread is `hasKeyword $seen` ascending (without first), “with
  category” one criterion per category of the account in its order. When grouped,
  `someInThreadHaveKeyword` or `allInThreadHaveKeyword` apply, so that the whole conversation
  counts. The server sorts, so the order is also right when loading more; the query key contains
  the criteria.

## Undo send and send later { #senden-ruckgangig-und-spater-senden }

Stalwart does both itself: it holds a mail in its queue (FUTURERELEASE, RFC 4865 – `HOLDFOR` in
seconds, `HOLDUNTIL` with a point in time, up to 7 days ahead) and releases it as long as it is
there (`undoStatus: "canceled"`, RFC 8621 §7). It then takes the recipients from the headers
(`src/jmap/mail.ts` `sendEmail`, `src/jmap/submissions.ts`).

- **Undo:** Every mail waits a few seconds after “Send” (Settings → Appearance, per device: off, 5,
  10, 20 or 30 seconds; default 10). For that long the message shows “Undo”; after that it is on its
  way (“Too late – the email is already on its way”).
- **Send later:** the arrow next to “Send” – today at 1 pm or 5 pm (as long as that is still
  ahead), tomorrow at 8 am, Monday at 8 am (on Mondays before 8 am: today at 8 am, never more than
  the 7 days the server holds), or a time of your choice. Until then the mail sits in the
  folder [Scheduled](#geplant), with the time in the list and “Unsend” in the mail.
- **Taking it back:** one call stops the sending and, only if that worked, puts the mail back among the
  drafts (`onSuccessUpdateEmail`, RFC 8621 §7.5); then it opens for editing.
- **Refused:** If Stalwart refuses every recipient already at `RCPT TO` (an address in its own
  domain that does not exist, or its rate limit: by default 25 mails per hour from one sender
  domain to the same address), `EmailSubmission/set` still succeeds: Stalwart queues nothing and
  reports `undoStatus: "final"` right away. Kontext then reads the `deliveryStatus`. If no
  recipient answered with 2xx, the mail goes back to the drafts (if encrypted it is deleted and
  stays in the window), the window stays open, and the message gives Stalwart's answer per
  recipient (“Not sent – …”, `src/jmap/refused.ts`). Without this check the mail would sit under
  “Sent” or “Scheduled” and never go out.

### The Scheduled folder { #geplant }

A scheduled mail waits in a real folder with the JMAP role `scheduled` (IMAP `\Scheduled`,
[RFC 9979, 8.2](https://www.rfc-editor.org/rfc/rfc9979.html#section-8.2)), so it does not look sent in
Thunderbird or on the phone either. Kontext creates it the first time, with the shares of Sent.

- **Scheduling:** the mail is submitted right away and lands in Sent, because `onSuccessUpdateEmail`
  takes effect when the submission is created, not at the send time
  (`crates/jmap/src/submission/set.rs` in Stalwart 1.3.2). Then the app stores the send time in
  Kontext's SQLite (`scheduled_mails`, `PUT /api/scheduled`) and moves the mail
  (`fileScheduled` in `src/features/scheduled/queries.ts`). If a step fails, the mail stays in Sent
  with its “Scheduled · …” time and still goes out. Mails held for “Undo” stay in Sent.
- **After sending:** Stalwart does not move the mail. Every minute the server looks at what is past its
  time (`server/scheduled/mover.ts`): as long as `EmailSubmission/query` still reports it as `pending`
  (retried after a refusal), it waits; then the mail moves to Sent. It uses the session of whoever
  scheduled it, otherwise that of another member; only members get an answer about submissions.
  If nobody suitable is signed in, the mail goes out on time but stays in Scheduled until the next
  sign-in. A time without a mail in the folder expires five minutes after the send time (the app
  stores the time first and files the mail second, and the send time can pass in between).
- **Stopped but still there:** closing the tab right after “Unsend” or deleting does not leave the mail in
  Scheduled (`cancelSubmissions` in `src/jmap/submissions.ts`). It can stay if another program cancels the
  submission, or if the tab closes where a second call is needed: for your own copy and in a mailbox
  without Trash. At the send time the server puts the mail among the drafts and the copy into Trash, not
  into Sent: `release` in `server/scheduled/scheduled.ts` tells `final` from `canceled`. Stalwart forgets
  submissions three days after the send time (`expungeSubmissionsAfter`,
  `crates/email/src/message/delete.rs`); if no one is signed in until then, such a mail or copy counts
  as sent.
- **Merged conversation:** if Stalwart merges the conversation with another after scheduling, the mail gets
  a new id, while the submission and the stored time keep the old one. In Stalwart an id is made of the
  conversation and the mail (`crates/types/src/id.rs` in 1.3.2), and only the mail's part lasts, so server
  and app compare that part, always within one account (`src/lib/mail-id.ts`); ids of any other form count
  only as a whole. If the server does not find the mail under the stored id, it looks for it in Scheduled
  (`findMerged` in `server/merged-mail.ts`); if that fails, it keeps the time and tries again.
  “Unsend” and deleting then need a second call to move the mail; if the tab closes before it, the server
  puts the mail among the drafts at the send time. After deleting, your own copy goes to Trash only then,
  too.
- **Time:** `GET /api/scheduled` gives it to everyone who can see the Scheduled folder, including deputies
  and read-only access. “Unsend” is only offered to members, as Stalwart shows only them the submission;
  the notice in the mail tells the others why. If Kontext does not deliver the times, members see
  those of the submissions.
- **Deleting** stops the sending and moves the mail to Trash in the same call (`stopSending` in
  `src/jmap/scheduled.ts`), and “Undo” then brings the mail back as a draft and says so. If the sending cannot be stopped, or the mail is
  already out, it stays. Archive, move, spam and snooze are not offered there: the mail would go out
  from another folder without showing it. `src/mail-core/scheduled-mails.ts` asks the server where the
  mails lie before the app moves, snoozes or deletes them, as a scheduled reply can also be opened from the inbox's
  conversation.
- **One by one:** each mail is a row of its own and the toolbar applies to that mail only, also when
  the list is grouped into conversations, as two mails of one conversation go out at their own times.
- **Your own copy** (“Keep sent mails”: `both`) waits in your own Scheduled and cannot be deleted
  there, as that would not stop the mail. Whoever deletes the original or takes it back removes their
  own copy with it; a colleague's copy stays until the send time, when the server looks at the
  original's submission (`copyOrigin` in `src/lib/copy-mark.ts`) and moves the copy to Trash if it
  never went out. People with read-only access can set keywords, too, so the mark only counts for a mail
  without a submission of its own.
- **Folder name:** if there already is a folder called “Geplant”, Kontext names its own “Geplant
  (Kontext)”; the app shows it by its role either way.
- **Other programs** show the folder but not the time. Moving or deleting the mail there does not stop
  it: the submission is separate from the mail, so it still goes out (tested with Stalwart 1.3.2 over
  IMAP and JMAP).

## Snippets { #textbausteine }

Canned replies are stored in Kontext's SQLite (`snippets`, `server/snippets/`), per account: your
own only for yourself, those of a shared mailbox for everyone who works in it – anyone who may do
more than read the mailbox may create and edit them, and the others see it
[without a reload](#geteilte-daten). They are managed under Settings → Snippets;
in the compose window, “Insert snippet” (at the end of the formatting bar) offers your own and
those of the sending mailbox. The text goes in at the cursor. `src/lib/snippet-fill.ts` (pure, with
tests) fills the placeholders: `{Vorname}` and `{Name}` from the first recipient, `{Datum}`
(today, `dateStyle: "medium"` in `LOCALE`) and `{Absender}` (your own name as it appears in From)
– for these four the case does not matter. Every other `{Wort}` (a letter first, up to 40
characters, spaces allowed) is a field of its own: `snippetFields` lists them, and “Fill in the
snippet” asks for all of them at once. The snippet's HTML is filled first (`textToHtml`), and the
values are escaped in the process – so paragraphs and links stay, and a `<` in an answer is text.
Unanswered fields stay as they are. The dialog only opens once the menu is closed: otherwise the
menu's focus trap would pull focus back out of the first field.

## Snooze { #wiedervorlage }

A mail “out of the way until …”: the button with the alarm clock above the mail or `w` – today at
1 pm or 5 pm, tomorrow or Monday at 8 am, in a week, or a time of your choice (up to a year).

- **Folder:** the mail moves to the folder with the JMAP role `snoozed` (“Snoozed”, in IMAP
  `\Snoozed`, so also visible in Thunderbird); Kontext creates it the first time, with the shares of the
  inbox (`src/jmap/role-folder.ts`): the mail comes back there, so whoever sees it here would see it anyway.
  A folder that already exists keeps its shares. There every mail
  shows “Back …”, the next one first, and inside the mail “Bring back now”.
- **Time:** JMAP has no snooze; the times are stored in Kontext's SQLite (`snoozes`,
  `server/snooze/`), per account – in info@ the team sees when a mail comes back, also when
  only the time changes ([shared data](#geteilte-daten)). The time is saved
  first, then the mail is moved; a time without a mail in the folder expires.
- **Back:** every minute the server brings back what is due (`waker.ts`), with the token of the
  newest session of whoever snoozed the mail – if they are signed out, with that of a colleague
  who may write to the mailbox. The mail comes back unread to the inbox, with the keyword
  `kontext.resurfaced`, and the person who snoozed it gets a notification – if it came back via a
  colleague's session, without sender and subject (they might have lost access to the mailbox in
  the meantime). No background job uses expired sessions.
  If someone has moved the mail elsewhere in the meantime, it stays where it is, and its time is
  forgotten. An error or a missing answer from Stalwart is not taken for that: the time stays, and the
  server tries again a minute later.
- **Who can tell:** Stalwart shows a [deputy](#vertretung) only the folders shared with them and answers for a mail
  in any other as if it did not exist. Snoozed may be one of these: earlier versions created it without
  shares, and shares can be taken back per folder. So a mail that is not found is forgotten only with a session that is sure of it
  (`Sees` in `server/snooze/snooze.ts`): that of the owner or a member of the shared mailbox, who see
  everything, even if Snoozed no longer exists, or one that may read Snoozed. Any other, and one that fails
  (a deputy who may only read), leaves the mail to the next session; if none is left, the time stays and the
  server tries again a minute later. As such mails can wait for weeks and are always first in line, a run asks
  each session only once which accounts it sees, and does not log that the right session is missing.
- **Merged conversation:** if Stalwart merges the conversation with another, the mail gets a new id, as
  [described for scheduled mails](#geplant), while the time is stored under the old one. The server then looks
  for the mail in Snoozed by the part of the id that lasts and brings it back under the new id, which the
  notification links to as well. The list and the open mail find the time the same way; a new time and
  “Bring back now” replace or remove the old entry (`server/snooze/store.ts`).
- **Several at once:** the bar above selected mails offers the alarm clock if every mail is in a
  folder it may leave (not drafts, Scheduled, Sent or a read-only folder; `snoozeTargets` in
  `src/lib/selection.ts`) – otherwise not at all, rather than snoozing only some. One call per
  account and folder, each mail into the snooze folder of its account; one “Undo” brings all of
  them back. If one account fails, the other accounts' mails come back right away (all or nothing),
  and the message names the error. In “All inboxes”, mails are distinguished by account and ID:
  Stalwart counts IDs per account.
- **Resurfaced:** the inbox shows such mails at the top in a group of their own as long as they
  are unread – by date they would be far down. Once read, Kontext removes the keyword again, and the
  mail sits in its place. For this, “All inboxes” queries each inbox separately (`resurfacedFilter`,
  `pinResurfaced` in `src/lib/inboxes.ts`) and shows the mails of all accounts together at the top.
- **No reply:** “Remind me if there’s no reply” in the compose window is a snooze for a sent mail
  (`no_reply` in `snoozes`, `server/snooze/follow-up.ts`). After sending, Kontext stores the time
  for the mail in Sent; the mail itself stays there. When it is due, the server looks at the mail's
  conversation (`Thread/get`, RFC 8621 §3): a mail that names the sent one's Message-ID in
  `In-Reply-To` or `References`, does not come from the sender's address, is no draft and has no
  `Auto-Submitted` other than `no` (RFC 3834 §5: an out-of-office reply names the Message-ID too)
  counts as the answer, and the reminder expires. Stalwart only puts mails with a shared Message-ID and
  the same subject into one conversation (`find_thread_id` in `crates/email/src/message/ingest.rs`),
  so an answer that keeps the subject is in it; an `Email/query` with a `header` filter would leave
  the matching to the server. Without an answer the mail gets the inbox as a second folder, unread
  and with `kontext.resurfaced`, and a notification as above. If the mail was taken back or moved
  out of Sent, nothing happens; while it still waits in Scheduled, the server tries again. A deputy's
  session has to see both Sent and Scheduled before a mail it does not find counts as gone.
  If its conversation was merged with another, the server looks for it only among the mails that arrived
  within an hour of storing the reminder, as Sent can be very large: the app stores the reminder right
  after creating the mail, also for a scheduled one, and neither filing nor merging changes `receivedAt`.
  A reminder before a scheduled send time is refused; through another
  mailbox (Gmail, GMX, …) there is none, as Kontext does not learn which mail in Sent it became;
  nor with a shared mailbox's address that goes out through the own account (`groupViaOwn`), as
  the answer lands in the shared mailbox (`followUpRefused` in `composer-send.ts`).

## Combined folders { #alle-posteingange }

At the top of the sidebar, lists over all mailboxes: All inboxes (`/mail/all/inbox`), All assigned
to me (`/mail/all/assigned`), All flagged (`/mail/all/flagged`), All snoozed (`/mail/all/snoozed`),
All scheduled (`/mail/all/scheduled`) and All sent (`/mail/all/sent`). They are one table of filters, `COMBINED_FOLDERS` in
`src/features/mail/combined-folders.ts`; the sidebar, the route and the list read only that table.
Each entry says:

- which mails of a mailbox belong to it: the folder with a JMAP role (RFC 8621, `Mailbox/role`)
  such as `inbox`, `snoozed`, `scheduled` or `sent`, or a condition over the whole mailbox without Trash and
  Spam – `hasKeyword: $flagged`, or the conditions of the filter “Assigned to me” in a folder
  (`assignmentConditions` in `src/lib/assignment.ts`, only in shared mailboxes);
- how the sidebar counts: unread mails of the inboxes, all mails on Snoozed and Scheduled, the matches of the
  condition (one `Email/query` per mailbox with `calculateTotal`), or nothing for Sent;
- when it shows: from two contributing mailboxes on, All assigned to me from one shared mailbox; All
  scheduled only while a mail waits in a mailbox other than your own, or while it is open.

Rows from another mailbox than your own name it, and in the lists by condition every row also
names its folder; All snoozed is in the order the mails come back, as the single Snoozed folder,
and All scheduled in the order they go out.
In All sent a mail the server still holds (“Undo”) carries its “Scheduled · …” time, from
the same query as in the single Sent folder (`heldQuery`, `useHeldMailsOf` in
`src/features/mail/queries.ts`); a mailbox whose submissions one may not see (shared, not a member) stays without it.
An opened mail is shown with the toolbar of the folder it lies in
(`src/features/mail/mail-reader.tsx`, as in search). An address under `/mail/all/` that names no
combined folder (and is not the search) opens All inboxes. Each account loads its pages as in the
folder view (the same cache, so that read, move and delete arrive the same everywhere); the app merges the already sorted lists in the chosen order
(`mergeFeeds`, `src/lib/inboxes.ts`) without changing any account's order. As long as an account
can still load more mails, the list ends where that account's loaded mails end, so that the order
is right. An opened mail carries its account in the URL (`account`); replies therefore go out from
the right mailbox.

“Flagged” below the inbox of a mailbox (`/mail/<account>/flagged`, `FLAGGED` in the same file; when
it shows: [Mail](mail.md#im-team), decided in `FlaggedLink`, `mail-sidebar-nav.tsx`)
is All flagged with that one mailbox: the same page, list and count, only that a shared mailbox is
named next to the title instead of in every row. It is no folder: `$flagged` is a keyword (RFC 8621,
section 4.1.1).

## Reading view on wide screens { #leseansicht-auf-breiten-bildschirmen }

The text column stays at most 780 px wide (about 80 characters per line, easy to read) and sits in
the middle of the reading pane; left-aligned it left an empty half next to it on wide screens. From
1536 px (`2xl`) a column on the right fills the space (`src/features/mail/sender-panel.tsx`): the
person the mail is with – the sender, or for your own mails (also from info@) the first other
recipient (`src/lib/correspondent.ts`) –, their contact card if there is one, otherwise “Save as
contact” to your own address book; plus mail, event and call, the next events (`useEventsWith`)
and the latest mails with them from the mailbox of the opened mail.

The content of the mail is shown in a frame with its own style (`mailDocument` in `src/lib/html.ts`).
It adjusts these things for other people's mails:

- **Wide mails:** Newsletters are usually built 600 px wide and bring rules for small screens in
  the `<head>` (`@media (max-width: 600px)`). `sanitizeMailHtml` keeps these stylesheets with
  `headStyles` (cleaned like those in the body); the quote in the compose window and the printout
  go without them, as their rules would apply to the whole page there (in the printout also to the
  subject and header above the mail). If the mail is still wider than the frame after that,
  `useFittedFrame` (`src/components/use-fitted-frame.ts`) scales it down to the frame's width with
  `zoom`, like Gmail and Apple Mail; otherwise it would be cut off on the right on a phone. The
  frame is as tall as the mail and adjusts when images load or it gets wider.

- **Outlook lines:** Outlook writes each line as a paragraph `MsoNormal` and removes its spacing in
  a `<style>` that gets lost on forwarding (Gmail). Kontext sets the spacing of these paragraphs to
  0 itself; otherwise each line would stand on its own.
- **Dark theme:** Fixed colors meant for white paper (Outlook: `color:black;background:white`, its
  dark blue `#1F497D`) would be unreadable on a dark background or appear as a white bar.
  `sanitizeMailHtml` inverts them with `dark` (`src/lib/mail-colors.ts`), like Gmail and Outlook on
  the web: the lightness is inverted, hue and saturation stay. A light background becomes as dark
  as the page – also saturated colors whose lightness is in the middle (Outlook's yellow
  highlight) –, dark text becomes light until it stands out on both at 4.5:1. Darker colors (a blue
  button) stay; black text, now white, is readable on them too. This applies to `style`,
  `<font color>`, `bgcolor` and the colors in the mail's `<style>`. Reply quote and printout keep
  the mail's colors.

## Attachments { #anhange }

Every attachment is a card (`src/features/mail/attachments.tsx`): a preview at the top, type, name,
size and download at the bottom. Photos (PNG, JPEG, GIF, WebP, AVIF, BMP, SVG; up to 15 MB) are
shown by the browser itself; for PDFs (up to 25 MB) pdf.js draws the first page as an image. pdf.js
is only loaded when a PDF is visible and does its work in its worker (same origin, the CSP allows
`'self'`); as a pure build dependency it does not go into the server image. Everything else gets a
colored tile by file type (`src/lib/attachment-kind.ts`).

A click on the preview opens PDFs and photos in a new tab, at their download address with `view=1`.
Its path ends in the file's name, and the server answers `Content-Disposition: inline` with it
(`showInTab` in `server/headers.ts`), so a file saved from the tab keeps its name. The name always
gets the extension of what the tab shows (`attachmentViewUrl`): a `Rechnung.pdf.exe` shown as a PDF
must not be saved as a program past the question before risky downloads. A `blob:` address would
name the saved file after its UUID. Only the demo, which has no server, opens the blob the preview
has already loaded. Everything else is only downloaded: as a page, SVG and HTML would run with the
app's permissions. What opens is decided by the type the file really has, never by its name (an
“Rechnung.pdf” can be HTML). Every blob from a mail gets its type from Kontext
(`src/lib/safe-blob.ts`): download links (PGP, “Send confidentially”, confidential chat files) are
`application/octet-stream`, embedded images (`cid:`) only raster images as `blob:` (also without an
image type, recognized by their first bytes) or SVG as a `data:` address, which no tab opens as a
page; other parts get no address. The server sends downloads through `/jmap/download/…` with
`Content-Security-Policy: sandbox` (except for a PDF opened in a tab, where it could stop the
browser's viewer) and `nosniff`, and whatever is not an image or PDF as `application/octet-stream`,
always with a single type – so no `<script src>` loads an attachment as a script either
(`server/headers.ts`). The server sets the app's Content Security Policy itself; Caddy only adds it
where a response has none of its own. It does not allow `'unsafe-eval'`; that is why Zod runs
without JIT (`z.config({ jitless: true })` in `src/lib/zod.ts`, the app takes `z` only from there),
otherwise the browser would log a violation in the console on Zod's probe with `new Function`. The
test data has real PDFs (`dev/pdf.ts`) and a floor plan as SVG.

### Risky attachments { #riskante-anhange }

In a mail from outside, recognized by Stalwart's `Authentication-Results` on top (mails from
colleagues have none, see [Sender check](#prufung-des-absenders)), the cards warn about
attachments that malware usually comes as, and ask once before the download
(`src/features/mail/risky-attachments.tsx`). The check is a pure function
(`src/lib/risky-attachment.ts`): the extensions marked BAD in Stalwart's spam filter
([file_extensions.txt](https://github.com/stalwartlabs/spam-filter/blob/v3.0.5/lists/file_extensions.txt)),
grouped into programs, Office with macros, HTML and disk images. Office with macros goes beyond
Stalwart: besides `docm`, `xlsm` and `pptm` it counts the other extensions that Microsoft's
[Security notes for Office solution developers](https://learn.microsoft.com/en-us/office/vba/library-reference/concepts/security-notes-for-microsoft-office-solution-developers)
name as macro-enabled (`dotm`, `xltm`, `xlam`, `potm`, `ppam`, `ppsm`). Also risky: a BAD extension behind a document
extension (`rechnung.pdf.exe`); characters that change the direction of text (U+202E and the other
controls of UAX #9); a declared type that does not fit `pdf` or `txt`, as Stalwart's
`MIME_BAD_ATTACHMENT` does.

A name counts as it is saved (`savedNames` in `src/lib/saved-name.ts`): without control characters and line separators,
without dots, white space and U+180E at the end, without white space in the extension (Firefox), without a version number
such as `;1` at the end (UnZip), whole and up to a NUL byte (in a ZIP file only up to it), and of a path the last part that remains. This goes for attachments, for the
entries of a ZIP file and for the names in a `winmail.dat`; a `winmail.dat` itself is recognized the same way.

A generic type (`application/octet-stream`, `application/x-download`, `application/download`,
`application/force-download`, `binary/octet-stream`) says nothing about the file, so for a document
(by its extension) the first 1,024 bytes decide instead (`src/lib/file-signature.ts`). Stalwart
compares type and first bytes only for other types and skips `application/octet-stream`
(`MIME_GOOD`/`MIME_BAD`,
[mime.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/spam-filter/src/analysis/mime.rs#L345-L362)).
A Windows program (`MZ` and `PE\0\0` at the offset stored at 0x3c,
[PE Format](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#ms-dos-stub-image-only))
or HTML (the patterns of [MIME Sniffing §7.1](https://mimesniff.spec.whatwg.org/#identifying-a-resource-with-an-unknown-mime-type),
such as `<!DOCTYPE HTML`, `<html` or `<script` after leading whitespace) is risky under any of
these extensions, also as `.txt` or `.csv`; a program whose `PE\0\0` lies behind the bytes read is
not recognised. Otherwise the start has to fit the extension, or the reason is “Content does not
match extension”:

- `pdf`: `%PDF-` within the first 1,024 bytes
  ([ISO 32000-1 §7.5.2](https://opensource.adobe.com/dc-acrobat-sdk-docs/pdfstandards/PDF32000_2008.pdf);
  Acrobat accepts the header anywhere there,
  [PDF Reference 1.7](https://opensource.adobe.com/dc-acrobat-sdk-docs/pdfstandards/pdfreference1.7old.pdf),
  Appendix H, note 13);
- `png`, `jpg`/`jpeg`, `gif`: the start of the signatures of
  [PNG §5.2](https://www.w3.org/TR/png-3/#5PNG-file-signature) and
  [MIME Sniffing §6.1](https://mimesniff.spec.whatwg.org/#matching-an-image-type-pattern)
  (`\x89PNG`, `FF D8 FF`, `GIF8`; `sniffRaster` in `src/lib/safe-blob.ts`);
- `zip`, `docx`, `xlsx`, `pptx`: a local file header `PK\3\4` (APPNOTE 4.3.7); for the last three
  also the header of a compound file (MS-CFB §2.2), in which Office keeps them with a password
  (MS-OFFCRYPTO §2.3.4);
- extensions without a signature (`txt`, `csv`, `doc` …) pass.

The bytes come from the file in the cache (thumbnail, ZIP check); otherwise only they are fetched,
with `Range: bytes=0-1023`, which the server passes on to Stalwart
([request.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/http/src/request.rs#L207-L262)),
and the stream is dropped after them. If they cannot be read, the declared type decides. A
concrete type (`application/pdf` with a program inside) is not checked against the content.

A ZIP file up to 25 MB is fetched and only its central directory and
the local file headers it points to are read
(`src/lib/zip-listing.ts`, APPNOTE.TXT 4.3.12 and 4.3.16): every offset is checked against the file's
length, the directory must end where the end record begins and its entries must fill it exactly, at most 10,000 entries, no ZIP64. Names are
read up to a NUL byte and judged as they are saved (see above), and an Info-ZIP Unicode Path (APPNOTE 4.6.9) counts as a name of its own. A name with direction
controls is shown with them spelled out (`⟨U+202E⟩`). Each entry's local file header (APPNOTE 4.3.7), found
through its “relative offset of local header” (4.4.16), is read as well, because unpackers that
read the archive as a stream from the front, such as libarchive's streaming reader
([libarchive-formats(5)](https://github.com/libarchive/libarchive/blob/v3.7.7/libarchive/libarchive-formats.5#L341-L351)),
take the name from there: it must lie before the
central directory, carry its signature and fit its name and extra field in, and all local headers
together must fit before the directory, so entries that share one cannot have it read again and
again; otherwise the archive is unreadable. Its name is read like the central one (up to a NUL byte, encoding by its own bit 11,
a Unicode Path in its own extra field) and checked as well. If the local name differs from the
central one, the archive is risky by itself (“Names in the archive contradict each other”); Python's
`zipfile` refuses such an entry too
([zipfile/\_\_init\_\_.py](https://github.com/python/cpython/blob/v3.13.1/Lib/zipfile/__init__.py#L1676-L1679)).
It is risky when an entry is encrypted (general purpose bit 0), risky by its name or another
archive (a `winmail.dat` counts as one), or when it cannot be read. Larger ZIP
files and other archives are not opened.
A `winmail.dat` that stays packed, because the mailbox takes no upload or the mail is encrypted, is
checked like a ZIP file: by the names of the files in it, and as an archive that cannot be read if
Kontext cannot read it. Every name it gives an attachment counts (`tnefNames` in `src/lib/tnef-names.ts`: short,
long, display and transport name; one in a MAPI property also with the bytes that pad it to four, as tnefparse reads it), also of the attachments Kontext does not list and
of those in a `winmail.dat` or an Outlook item inside, because programs that unpack it choose differently.
Only the display name of an attachment that is nothing but an Outlook item does not, it is the item's subject; an attachment
begins at each attAttachRendData ([MS-OXTNEF] 2.1.3). For an item
that has no title or short name before its display name, or lies more than 16 items deep, that name counts too.
If an attachment has a MAPI property that these programs read differently, the file counts as one that cannot be
read (`readAlike`): `PT_CURRENCY` and `PT_APPTIME`, any number of values other than one, a property with several
names, text in the reverse byte order. The same goes for a code page (attOemCodepage) in which ASCII characters have other
bytes, EBCDIC or UTF-7 (`NOT_ASCII`).
Once unpacked, each file carries its own warning instead.
A `winmail.dat` with more than 200 files (`MAX_TNEF_FILES` in `src/lib/tnef.ts`) counts as an archive that
cannot be read (`tnefRisk`), whatever type the mail declares for it. Several in one mail count together
(`winmailCountQuery` in `src/features/mail/winmail.ts`).

The attachments of encrypted and S/MIME-wrapped mails are decrypted or unwrapped in the browser and listed by
`Files` (`src/features/pgp/pgp-mail.tsx`). `loadedFileRisk` checks them by the same rules, with
the first bytes of a document with a generic type and a ZIP file of any size, as their bytes are
already there. Whether such a mail is from outside is told by
the `Authentication-Results` of the outer mail. Stalwart writes it on receipt
([data.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/smtp/src/inbound/data.rs#L580-L583))
and encrypts at rest only when it stores the mail
([ingest.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/email/src/message/ingest.rs#L683-L695)).
The header stays outside, as Stalwart counts it as unprotected
([entity.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/crypto/src/mime/entity.rs#L39-L66),
[#L170-L180](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/crypto/src/mime/entity.rs#L170-L180)).
Headers in the decrypted part are the sender's and do not count. The red line and the question
(`src/mail-core/risky-files.tsx`) are the same as on the cards.

Stalwart has no built-in virus scanner; one can be attached through a milter or an MTA hook
([data.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/smtp/src/inbound/data.rs#L665-L683)).
Its spam filter judges attachments by name, type and first bytes, without looking into archives
([mime.rs](https://github.com/stalwartlabs/stalwart/blob/v1.2.3/crates/spam-filter/src/analysis/mime.rs#L366-L403)),
and a BAD extension adds 2 points (`MIME_BAD_EXTENSION`,
[scores.txt](https://github.com/stalwartlabs/spam-filter/blob/v3.0.5/lists/scores.txt#L195-L209)), far below
the usual spam threshold, so a mail with an `.exe` can still land in the inbox. Blocking
attachments or scanning them is set up on the server, not in Kontext.

## Start page { #startseite }

`/start` (`src/features/start/`) shows what other parts of the app already hold: new mails, appointments and
invitations from the feed of the bell (`useNotificationFeed`), tasks, chats and calls from their own queries, and
so also their live updates. Only one thing is asked for in addition: the first five mails assigned to me per shared
mailbox (`assigned.ts`), with the condition of the folder “All assigned to me”, and not when that tile is hidden.
What a tile shows is worked out in `src/lib/start-day.ts` (pure functions with the time passed in), choice and order
in `src/lib/start-tiles.ts`.

- **What the feed limits, the tile limits too:** new mails go back three days and up to 20 per inbox; then the tile
  says “20+”.
- **No doubles:** an unread mail assigned to me leaves “New mails”, but only while “Assigned to me” is shown and has
  answered; otherwise it would be nowhere.
- **Errors per tile:** every source has its own state (`SourceState`). Whoever does not answer gets a note and
  “Try again” in that tile only. Telephony is the exception: until it answers, nobody knows whether there is any, so
  its tile stays away. “All done” only appears once every source not hidden has answered with nothing.
- **Encrypted mails** show the lock and the subject the mail list shows; nothing is decrypted for the page.
- **Columns:** tiles go round in turn into one, two (from 768 px) or three (from 1280 px) columns and keep their own
  height, so a short tile leaves no hole. The tab order runs down each column.
- **Storage:** choice, order (`kontext.start.tiles`) and last visit (`kontext.start.visit`, with the account it
  belongs to) are in the browser, like the tab bar. Unknown tiles drop out, new ones are added at the end.

`/` leads to Start or Mail (`kontext.openwith`, `src/components/shell/open-with.ts`); the installed app starts at
`/`. Links, the way back after signing in and notifications name their target and are not affected. The picture
before the first load (`src/shell/start-screen.tsx`) follows the same choice.

## Appearance and keyboard shortcuts { #darstellung-und-tastaturkurzel }

Light or dark is a class on `<html>`: `public/theme.js` sets it before the first paint from the
choice in the settings (stored per device in the browser) or from the device's setting; as a
separate file so that the Content Security Policy does not have to allow inline scripts.

The sidebar next to the app bar has the same width in mail, calendar, tasks, chat and settings
(`w-sidebar`, 236 px, in `src/styles.css`), so that nothing jumps when switching between the
modules. Contacts has no sidebar: the column there is the contact list, always 320 px
wide – the default of the mail list below `xl`.

The look sticks to a few steps so that no view falls out of line with values of its own (checked
by `src/design-rules.test.ts`; the guideline is the skill
[unslop](https://github.com/heydamir/unslop)):

- **Font sizes** 11, 12, 13, 14, 16, 18, 22 and 30 px; 16 is body text on a phone, 18 the title of
  a column on a PC, 22 that of a mail, task or contact, 30 the page title on a phone. Weights 400
  and 500; 600 only for titles, the logo and unread items.
- **Labels** in normal case, no all caps and no wide or tight letter spacing, nothing in italics.
  Capitals only for codes in monospace and file extensions.
- **Colors** only from the tokens in `src/styles.css`, never from Tailwind's palette (`red-600`).
  Categories, calendars, task columns and file types share the nine `--hue-…` colors.
- **Icons** (lucide) 12, 14, 16, 20 px, 24 and 32 for empty states and large tiles, 10 only inside
  a dot or box. The stroke width is set once in `styles.css`: 1.25 px on screen, the same at every
  size (`vector-effect: non-scaling-stroke`), and no icon sets its own. Icons take the color of
  their text; AI gets no sparkle.
- **Dimensions** on the 4 px grid, 2 px steps only below 20 px. Nested radii: inner = outer − gap,
  for example a toggle with 10 px outside, 4 px gap and 6 px inside.
- **Motion** only on color, opacity and `transform`, never on width, height or position; nothing
  grows on hover. Pulsing only for things that are live right now (call, recording, typing,
  loading).
- **Short messages** (toasts, empty lists) end without a period; full sentences and notes that are
  combined with others keep it.

On a phone the tab bar shows four apps next to “More”, initially Start, Mail, Calendar and Chat.
Under Settings → Appearance → “Tab bar on phone” you choose an app per slot; choosing an app that
already has a slot swaps the two. Only apps you have are offered (Documents with Schreibzeug,
Phone with a phone box and permission); all others are under “More”. The choice applies per device
(stored in the browser, `kontext.tabbar`); an app that no longer exists drops out, and the slots
fill up with the default (`src/lib/tab-bar.ts`). “Reset” restores it.

The introduction on first start (`src/features/tour/`) is a dialog of its own without a library:
Radix Dialog (already in the project) keeps focus in the card and ends it with Esc; a darkened
frame with a cutout highlights the spot. The steps per screen (bar on a PC, tab bar on a phone with
“More” as a fallback, shared mailboxes only for those who have them, “New mail” and shared mailboxes on a PC only
with the sidebar from `lg`; for these two it opens the mail), the
paging and where the card sits next to its target are pure functions in `src/lib/tour.ts`. The
targets carry `data-tour` (bar, tab bar, “New mail”, the first shared mailbox); if none is visible
or the card fits nowhere next to it, it sits in the middle. “Seen” is stored in the browser
(`kontext.tour.seen`, the addresses of those who have seen it), so per person and device: the
server has no storage for personal settings, a table plus migration is not worth it for one flag,
and on a phone the introduction points to different places than on a PC. The e2e tests mark it as
seen in `login()` (`e2e/helpers.ts`), except with `{ tour: true }`.

Keyboard shortcuts are single keys as in Gmail (and Ctrl+K, [Searching everything](#suche-ueber-alles)) and are listed in `src/lib/shortcuts.ts`; the help
(`?` or the keyboard icon at the bottom of the bar) and the settings show the same list. While an
input field or a dialog has focus, no key does anything. A checkbox counts as an input field, except
for the keys of the calendar, of the contacts (not while editing), of the app bar and for `/`, `j` and `k` in the mail list (`onCheckbox` in
`src/components/use-shortcuts.ts`): closing the context menu of a calendar or a task leaves the focus
on its checkbox. The same goes for Esc in mail and contacts: it first clears the selection; the open mail
closes only with the next press (`last`), not while the key is held.

`z` and Ctrl+Z belong to the notices, not to a page: `ToastProvider` (`src/components/ui/toast.tsx`) sits
above the router, so they work in every area and only while a notice offers it. An action to be taken back is
passed as `undo` (`toast.show(text, "info", { undo })`), which brings the button, the keys, the hint for screen
readers and the error message; `action` is for any other button and gets no key. `onGone` runs when the notice
has expired or made room for newer ones, so that something can wait for it.

## Notifications { #benachrichtigungen }

The bell in the sidebar (`src/features/notifications/`) shows what follows from the state on the server:
unread mail from the last three days in all inboxes (your own and shared ones), invitations in your own
calendar that are still waiting for an answer (the same check as in the calendar, `isInvitation`), and the
rest of today's events. An event the organizer canceled is in neither list. Push keeps this up to date like
any other view; if you read a mail on your phone, you see it disappear here. Nothing is stored on the
server: the dot on the bell appears for mail that arrived after you last opened it and for invitations that
were not there yet back then – the browser remembers both.

On top of that comes what Stalwart itself reports, under “Shares and changes”
(`src/features/notifications/notices.ts`, rules in `src/lib/stalwart-notices.ts`):

- **Shares** (`ShareNotification`, RFC 9670): if someone shares a calendar or an address book with you or
  takes the share back, Stalwart creates an entry in that person's account
  (`crates/common/src/storage/index/build.rs`) and keeps it for 30 days
  (`expungeShareNotifyAfter`). The bell only shows whether you may now read the content or no longer may
  (`mayReadItems`, for address books `mayRead`). Left out are the free/busy times the Kontext server shares
  with every colleague (`server/company/availability.ts`), other changed rights, and mail folders – a deputy
  would get one entry per folder.
- **Changed events** (`CalendarEventNotification`, draft-ietf-jmap-calendars): if someone else changes an
  event in a calendar you can see – for example in info@'s calendar – or a change comes from an organizer,
  the entry is in the calendar's account; everyone except the person who made the change can see it
  (`can_view` in `crates/groupware/src/calendar/notification.rs`). The bell shows moves (start, duration,
  recurrence), cancellations (deleted or `status: cancelled`) and other changes; new events are already
  listed under “Invitations”, and replies from attendees come as mail. Stalwart only reports calendars shared
  by colleagues with `isSubscribed`, which Kontext does not set. Also left out is what the Kontext server
  writes into subscribed calendars (`server/subscriptions/`): with its key, the change is made by the account
  `kontext-server@…`, in development by the admin without an address. For each account, Kontext fetches the
  50 newest entries excluding new events (`CalendarEventNotification/query`): those stay unread for 30 days
  (`expungeSchedulingInboxAfter`), in a busy info@ calendar more than a `…/get` without ids answers (500,
  `maxGetResults`).

A click opens the calendar or contacts and deletes the entry with `…/set` `destroy`; Stalwart then hides it
only for you, on all devices. Both kinds live under their account's key, so push keeps them up to date like
mail; new ones count toward the dot on the bell.

There is no bell on the phone; so that you know where the new thing is after a push notification, the apps
in the tab bar (and on the PC in the sidebar) carry a number from the same state
(`app-badges.ts`, `appBadges` in `src/lib/notifications.ts`): Mail shows all unread mail in the inboxes
(your own and shared ones), the same number as “All inboxes” in the sidebar and on the app icon – so the
sidebar leads to the mailbox where it is; Calendar shows invitations without an answer whose event is within
the next 14 days (ones further away would otherwise pile up into a number nobody pays attention to); Tasks
shows those assigned to me that I have not seen yet, Chat the unread messages. Reading, replying or opening
the tasks makes the number go away; tasks count as seen as soon as you open the app or the bell
(`kontext.notifications.seen` in the browser). If an app sits under “More”, “More” adds up its numbers.

“Notify me on this device” (in the bell and under Settings → Appearance) asks the browser for permission and
registers the device for **Web Push**. The app checks via the Permissions API whether the permission still
exists; if you revoke it in the browser, the switch turns off.

So that nobody has to hunt for the switch and the browser menu, a card sits at the top of the mail list
(`src/features/notifications/device-offer.tsx`, rules in `offer.ts`) – only one at a time:

1. **Install as app**, on the phone, as long as Kontext is not installed. On Android (Chromium), “Install”
   opens the browser's dialog (`beforeinstallprompt`); declining there counts as “Later”. Safari on iPhone
   and iPad has no such button; the card shows the steps via “Share” → “Add to Home Screen”; newer iOS
   versions only show “Share” after a long tap on the address bar or under “•••”. There is no such card on a
   computer; installing is in the settings there.
2. **Notifications**, on every device where the switch has never been set. Only its “Turn on” button asks the
   browser – Safari and Firefox only ask after a tap anyway, and if you decline in the browser's dialog, the
   page cannot ask again. On iPhone and iPad it only appears in the installed app, which has its own storage.

“Later” hides a card (then the next one comes); a week later it comes back one last time (“No, thanks”).
This is remembered in the browser, per device.

- **When the app is closed:** new mail in all inboxes, chat messages to you (direct messages, @mentions, not
  from muted channels) and incoming [calls](#anrufe) arrive as push, even when Kontext is fully closed. The
  push is sent by the Kontext server (`server/push/`): with its
  VAPID key (RFC 8292, generated on first start and stored sealed in the database) and end-to-end encrypted
  for that one device (RFC 8291) – the push service of Google, Apple, Mozilla or Microsoft does not see the
  content. For mail, the server listens to Stalwart's JMAP event stream, per person with the token of their
  most recent session. (Stalwart could send push itself, but a browser has only one sender key, and that is
  already the chat's.)
- **Right away or not at all:** every push goes out with `Urgency: high` (RFC 8030 §5.3). With “normal”,
  Android holds it back while the phone is asleep and delivers it hours later. A new mail is valid at the
  push service for only one hour (`TTL`), other pushes for 24 hours. If it does not reach the device by then,
  it expires instead of reminding you hours later of a mail you read elsewhere long ago.
- **Which mailboxes:** under the switch you can deselect mailboxes (for example info@ for someone who only
  helps out there); this applies to all of the person's devices (`push_mailboxes_off`).
- **Where to:** only to the browsers' push services (no arbitrary address – the server should not be able to
  be pointed inward). A device's registration belongs to its session: if you sign out, you get no more pushes
  there; the next time the device is opened, it registers again.
- **In front:** if Kontext is open and in front, the service worker shows nothing; the app shows it itself.
  Mail and chat carry the same `tag` as the open app's notifications, so nothing appears twice.
- **Read:** on opening, and whenever the unread mail changes, the app asks Stalwart about the notifications
  of individual mails on the device (`getNotifications`) (`Email/get` with `keywords`). If a mail has been
  read or is gone (`notFound`), it closes its notification
  (`src/features/notifications/read-mail-notices.ts`). The summary “4 neue Mails” (4 new mails) stays.
- **iPhone and iPad:** Web Push is only available there for the installed app (“Add to Home Screen”).
- **Event reminders** also arrive as push when the app is closed, if the event reminds by notification; see
  [Event reminders](#erinnerungen-an-termine).

## Storage { #speicherplatz }

The ring around your own picture (sidebar, on the phone the tab bar) shows the storage of your own mailbox
from `Quota/get` (RFC 9425, `octets`; with the mail capability in `using`, without which Stalwart 1.2.3 lists
no quota): yellow from 80 %, red from 95 % (`src/lib/storage.ts`); the tooltip
and the user menu give the numbers. Shared mailboxes have their own quota; it is shown as a bar at the bottom
of their folder list. The test data gives every user 5 GB.

## Photos { #fotos }

A picture appears wherever a person appears (`src/components/ui/avatar.tsx`); without a photo it shows the
initials. Two sources:

- **Colleagues' profile photos.** Under *Settings → Profile* everyone picks a photo; the app crops the center
  to a square, rotates it upright according to EXIF and scales it down to 256 px as JPEG
  (`src/features/photos/make-photo.ts`). Stalwart has no picture field for people (neither `x:Account` nor
  JMAP `Principal`, RFC 9670), so it lives with the Kontext server: `photos/<Konto-ID>.jpg` next to the
  database (`server/photos/`), at most 200 KB, JPEG only (checked by the first bytes). `GET /api/photos`
  lists the photos with their version (the file's modification time) for everyone signed in; the app loads
  `/api/photos/<id>?v=<Version>`, which the browser may keep permanently. Everyone can change and delete only
  their own. It shows up in chat, in calls, on tasks, in the employee list, when sharing and next to mail from
  colleagues (found via the account ID or the email address, `src/lib/photo.ts`). A new photo reaches
  the open apps [without a reload](#geteilte-daten).
- **Photos in contacts.** JSContact keeps them in `media` with `kind: "photo"` (RFC 9553 §2.6.4). Stalwart
  only accepts `uri` there, no `blobId` (`crates/jmap/src/contact/set.rs`), so the app writes the photo into
  the card as a `data:` URI; via CardDAV it reaches the phone as `PHOTO`. The app only shows photos embedded
  in the card: a link to a picture elsewhere would tell that server when you look at the contact. From an
  iPhone or Mac (vCard 3.0, `PHOTO;ENCODING=b;TYPE=JPEG`), Stalwart returns the photo without an image type
  as `data:;base64,…` (calcard 0.3.14, `src/vcard/utils.rs`); the app then recognizes JPEG, PNG, GIF and WebP
  by the first bytes, never SVG. Logos and sounds in `media` are kept on save. Stalwart 1.0 only returns a
  stored photo as a `blobId`; `listContacts` fetches the bytes with `Blob/get` (RFC 9404, `data:asBase64`)
  and puts them back as a `data:` URI (`src/jmap/contacts.ts`). In an address book shared by a colleague,
  Stalwart 1.0.1 rejects `Blob/get` (`accountNotSupportedByMethod`); the contacts then appear without those
  photos.

A mail itself carries no photo: Gmail shows profile pictures from Google's own accounts, not from the mail.
Next to a mail, Kontext shows the photo of the colleague or contact with the sender's address, but only if
the mail may count as theirs (`fromSender`, see
[sender check](#prufung-des-absenders)): a forged “chef@firma.de” from outside gets no face. The mail list
shows the same picture on every row (`src/lib/row-face.ts`): for this it loads
`header:Authentication-Results:asText:all` with every mail (`SUMMARY_PROPERTIES`) and checks like the
reading view. In “Sent” and “Drafts” it is the first recipient; for a conversation shown as one row, its
last sender. `usePictureOf()` runs once for the whole list, not per row, because it loads the address books.
None of this asks an outside server.

### Company logos { #logos }

Without a photo, a sender gets the logo of their company (`src/lib/sender-logo.ts`, `server/logos/`), once Company admin
has turned it on. **Off is the default**, also for installations that update: the switch is `senderLogos` in
`company_setting`, and only `on` counts; never set, unknown or unreadable means off. While it is off, the server
contacts no website, notes no domain and serves no logo, not even a stored one. Turning it on works at once: the open
apps hear it over the [live connection](#geteilte-daten) and ask. Turning it off aborts the running round with its open
connections (`stop` in `runner.ts`) and empties the table. Without Company admin (`STALWART_ADMIN_KEY`) nobody could
turn it off again, so there are no logos.

**Fetching is independent of reading.** Only the server contacts the company's website, on its own schedule and for all
known domains. Opening, listing or searching mail never triggers a request to the outside; the browser loads logos only
from Kontext. So a logo cannot reveal who looks at which mail when.

- **For whom:** SPF, DKIM and DMARC only prove that a mail comes from a domain, not whose domain it is; a lookalike
  domain passes them too and can serve a copy of the real icon. So a logo needs all of this: the check confirms the
  sender (`confirmedCheck`; a mail nobody checked, such as a migrated one, is not enough), the registered domain belongs
  to a contact in a shared address book or the sender lies under a partner or trusted domain, and neither “Lookalike
  domain” nor “Name mismatch” applies. The opened mail also knows the reply address and drops the logo next to any
  warning (`useSenderPicture`); the list does not load it. The common mail providers, where anyone gets a mailbox, have
  none. “Sent” and “Drafts” show no logos.
- **Asking:** when it loads, the app sends `POST /api/logos` with all domains it knows from the shared address books and
  the company's lists, never the domain of the mail being read. The answer names the logos the server has, with a
  version; the app loads them from `/api/logos/<domain>?v=<version>`. What is missing, the server fetches afterwards,
  and the [live connection](#geteilte-daten) tells the open apps. A domain without a logo gets the same answer as an
  unknown one.
- **What colleagues can find out:** the logos are the same for everyone, so whoever is signed in can ask for a domain
  and see whether the server already has its logo. That would tell that someone in the company knows it. So the app
  leaves out the domains of an address book its owner shares with nobody (`isShared` in
  `src/features/photos/queries.ts`): what shows is only that the domain is in some shared address book or in the
  company's lists, not in which one.
- **Fetching** (`fetch-logo.ts`, `runner.ts`): from the domain's own website, without a service in between: the icon the
  start page names (`icon-links.ts`), else `/apple-touch-icon.png` and `/favicon.ico`. Only registered domains and only
  addresses on the internet (`server/internet-get.ts`, as for [calendars](#kalender-abonnieren)), only port 443, 20
  seconds per domain, including DNS and all redirects. The first time is when a domain becomes known, such as with a new
  contact; the server looks again after 30 days, after 7 where there was no logo. If the website is away, the old logo
  stays.
- **What counts as a logo** (`image.ts`): PNG and ICO by their first bytes, at most 100 KB and 512 px per side according
  to the file's header. No SVG, which can carry scripts and links, and so no BIMI, whose logos are SVG. The answer
  carries `nosniff` and a `sandbox` policy.
- **Storage:** table `domain_logo`, one row per domain for the whole company, at most 3,000; a domain no app has asked
  for in 90 days goes.

## Contact form { #kontaktformular }

The form (`src/lib/contact-form.ts`) shows first name, last name, company with department
(`organizations` with `units`, RFC 9553 §2.2.3), position (`titles` of kind `title`, §2.2.5), all email
addresses (`emails`, §2.3.1), all numbers (`phones`, §2.3.3) with their kind, the first address with street,
postal code, city and country (`addresses`, components `name`, `postcode`, `locality`,
`country`, §2.5.1), the website (the first link that is neither a document nor a contact link of kind `contact`, §2.6.3), the birthday
(`anniversaries` of kind `birth`, §2.8.1, which the [birthday calendar](#geburtstage) reads) and the note.
In JSContact the kind of a number is stored in two fields: mobile and fax as `features` (`mobile`, `fax`),
work and home as `voice` with the context `work` or `private`.

A card from an iPhone, from a vCard or from merging holds more than the form shows. So that nothing is lost
on save, `formToCard` only writes the properties whose fields have changed (JMAP always replaces a property
as a whole), and keeps within them what the form does not know: keys of the entries, a second address,
region, roles, further departments, titles and middle names in the name, documents among the links, other
anniversaries. Only what would be wrong after a change is dropped: `full` of name and address, `countryCode`
for a different country. The form shows older contacts with “77815 Bühl” in one field as postal code and
city separately. A birthday without a year (vCard `BDAY:--0504`) fits no date field; the form leaves it
empty and unchanged, and the contact view shows it. The same mapping is used by “Save as contact” and by the
tools `create_contact` and `update_contact` of the [AI agents](agents.md), whose `email` and `phone` stand
for the first address and number.

## Contact groups { #kontaktgruppen }

A group is a JSContact card with `kind: "group"`; its `members` holds the members' `uid`s (RFC 9553).
Stalwart stores it like any contact. Members always come from the same account, because a `uid` is only
unique there.

## vCard import and export { #vcard-import-und-export }

On import, Stalwart reads the file (`ContactCard/parse`, mapping per RFC 9555). The app splits the file into
individual cards and creates them as blobs with `Blob/upload` (RFC 9404) in the same request, 10 per request
(Stalwart's `parseLimitContact`), so that every result belongs to its card; Stalwart 1.2 answers with a list
per blob, older versions with the card itself. Cards that already exist in the
address book (same `uid`, or same name and same email address) are skipped; before creating, the app shows
how many are new. The export writes vCard 4.0 (RFC 6350) from the fields the app edits, including groups with
`MEMBER`.

## Sharing address books and calendars { #adressbucher-und-kalender-teilen }

Address books and calendars are shared via their `shareWith` (draft-ietf-jmap-contacts and
-calendars): the rights per colleague (principal ID, which in Stalwart is also the account ID). Kontext
offers two levels, and a third for calendars:

| Level                  | Address book                       | Calendar                                                                              |
| ---------------------- | ---------------------------------- | ------------------------------------------------------------------------------------- |
| **Availability only**  | –                                  | `mayReadFreeBusy` (see [availability](#verfugbarkeit))                                |
| **View**               | `mayRead`                          | `mayReadFreeBusy`, `mayReadItems`                                                     |
| **Edit**               | `mayRead`, `mayWrite`, `mayDelete` | plus `mayWriteAll`, `mayWriteOwn`, `mayUpdatePrivate`, `mayRSVP`                      |

For address books, Stalwart only allows creating and changing with `mayWrite`; deleting contacts needs
`mayDelete`. For calendars, `mayWriteAll` already includes deleting. Sharing further (`mayShare`) and
deleting the whole calendar stay with the owner.

Anyone who gets something shared sees the colleague's account as another account in their JMAP session.
That is why in mail only accounts of **groups** count as shared mailboxes (via `Principal/get`). Contacts
and events are always queried per address book or calendar (`inAddressBook`, `inCalendar`), including your
own; this way the app shows exactly what is in the visible address books and calendars. Every event carries
the account it comes from; changing, moving and deleting go to that account.

The name and color of a calendar belong to each person (draft-ietf-jmap-calendars, “per-user
properties”; Stalwart puts them in the person's settings, `crates/jmap/src/calendar/set.rs`), and so does
the name of an address book (`crates/jmap/src/addressbook/set.rs`). Kontext still only offers renaming and
the color for your own calendars and address books. Moving a contact to another address book means
replacing its `addressBookIds` with the new one; that only works within one account and only where you may
write in all the old address books and in the new one (`mayWrite`: “move them to or from this AddressBook”).
Kontext only offers such targets (`src/lib/contact-selection.ts`, `moveTargets`); Stalwart checks the same
(`crates/jmap/src/contact/set.rs`).

With “Edit” you may change an event in someone else's calendar if you or the calendar's owner organizes it.
Accepting and declining are only available in your own calendar.

### Deputy { #vertretung }

*Settings → Deputy* shares all folders of your own mailbox, all your own calendars and address books with a
colleague in one step (`src/lib/deputy.ts` computes, `src/jmap/deputy.ts` sends one `…/set` per kind in a
single request). Only the path `shareWith/<Principal-ID>` is written, so shares with others stay untouched;
before each write the app reloads the objects so that folders created in the meantime are included.

| Level          | Folders (RFC 8621 §2)                                                          | Calendars, address books            |
| -------------- | ------------------------------------------------------------------------------ | ----------------------------------- |
| **View**       | `mayReadItems`, `maySetSeen`, `maySetKeywords` (like “View only”; one ACL)     | “View” as above                     |
| **Edit**       | plus `mayAddItems`, `mayRemoveItems`                                           | “Edit” as above                     |

Creating, renaming, deleting and sharing folders further, and `maySubmit`, stay off: Stalwart only gives
sender addresses (`Identity/get`) to owners of the account anyway (“You are not an owner of
account”), so the deputy replies from their own account. The colleague then sees the account in her session
(`isPersonal: false`); mail shows it under “Mailboxes” because it has folders. Someone who only gets
calendars sees no mailbox; Stalwart then rejects `AddressBook/get` for the account entirely (checked against
0.16.27).

What comes and goes shows in the colleague's open app without a reload. Stalwart pushes a
`ShareNotification` in her own account, so the app fetches the own data and, as the rights stand on the
others' folders and calendars, that of the other accounts (`src/features/live/use-push.ts`). Every JMAP
answer carries `sessionState` (RFC 8620 §3.4), which Stalwart changes when an account comes or goes or
shares another kind or level; if it differs from the known one, the client fetches the session again
(`src/jmap/client.ts`). For an account that is gone, `applySession` (`src/auth/session.ts`) removes
every query that names it, and asks again for the senders and for what Kontext keeps per mailbox.
Encrypted mails opened from it stay in the tab's memory until reload (`src/mail-core/opened-mails.ts`).
If an account only stops sharing one kind, Stalwart's refusal counts as an empty list
(`src/jmap/shared-kind.ts`). A folder open in a mailbox that is gone gives way to the own inbox
(`src/features/mail/use-leave-gone-account.ts`). A mail being written there, or in the own mailbox as
that one's address, stays open, takes the own address (`use-sender-after-move.ts`) and is saved in the
own mailbox; a file that only lay in the mailbox that is gone cannot be saved along, and the mail then
stays open.

Stalwart pushes nothing when someone joins or leaves a shared mailbox (a group). The app learns it from
the answer to its next JMAP request, else when Stalwart's stream notices it at its next ping and ends
(`PING_SECONDS` in `src/jmap/push.ts`) and the app connects anew, so within a minute.

Nor does Stalwart push what happens inside an account that is only shared: it subscribes a person to the own
account and those of their groups (`member_ids` in `crates/common/src/auth/access_token.rs`, checked against
1.3.2). For the others the app asks (`src/features/live/use-shared-accounts.ts`), so new mails, events and
contacts there show after up to 30 seconds:

- It asks only for the states of mails, folders, events, calendars, contacts and address books
  (`…/get` with `ids: []`, `src/jmap/shared-states.ts`) and loads an account again only when one changed.
- An account counts as only shared if it lacks a capability the own account has: Stalwart leaves out sending,
  rules and quota for accounts one is no member of (`crates/jmap/src/api/session.rs`). Without such an account
  there is no request.
- It asks every 30 seconds while the tab shows, and at once on coming back to it if the last answer is older
  than 5 seconds. A hidden tab rests.
- Many accounts go in requests of at most 16 calls, one after the other. A kind the account does not share or
  the person may not use is not asked for again until the session changes, and an account taken back leaves with
  the session.
- After a failure the app waits 30 seconds, then twice as long each time, up to 5 minutes.

“Share” sets exactly the chosen level; someone who already had more gets the chosen one.
“Who has access” lists every colleague with read or write rights on one of the objects, including from the
share dialogs, with the highest level per kind and “2 of 3” if not everything is shared.
“Revoke all” takes away **all** these rights, not only those from the deputy setup: a list that still left
something open after being emptied would be misleading, and Kontext does not record anywhere where a share
came from. The exception is availability: if all other colleagues see a calendar's free and busy times (the
company default), she keeps that; otherwise the entry goes away entirely. The list does not show shares with
groups (shared mailboxes) and leaves them in place.
Which calendars are shown is stored in their `isVisible` (draft-ietf-jmap-calendars), which Stalwart saves
per person: a hidden calendar is thus hidden on every device, including a colleague's calendar you may only
read (since Stalwart 1.0; 0.16 only allowed this with write rights, so until then the app kept the choice
per device in the browser). Whatever a device had hidden that way before, the app sets once on the server
on first load and forgets in the browser (`src/lib/calendar-visibility.ts`); whatever fails stays in the
browser and is retried on the next load. Birthdays and Tasks due are not calendars and
stay per device. For the calendars of shared mailboxes, Stalwart 1.0.1 takes over one member's settings on
another member's next `Calendar/set`
(`inherit_owner_preferences`): if Anna changes the color, sharing or reminder of info@'s calendar, which
Jonas has hidden, it would be hidden for her too. That is why every change sends along your own
`isVisible` (`withOwnVisibility`).

### Private events { #private-termine }

“Private” in the editor sets `privacy: "private"` (RFC 8984 §4.4.3), offered only in your own calendars and
those of shared mailboxes: Stalwart only lets the owner set anything other than `public`
(`assert_privacy_allowed` in `crates/jmap/src/calendar_event/privacy.rs`). The hiding is done by the server,
not the app: whoever sees the event through a share (deputy, colleagues with read rights) only gets times,
recurrence and `privacy` from `CalendarEvent/get` – no title, location, notes, attendees or reminders
(`into_private_view` in `crates/groupware/src/calendar/privacy.rs`, `crates/jmap/src/calendar_event/get.rs`).
Text search does not find private events for them (`crates/jmap/src/calendar_event/query.rs`), and they may
not change or delete them (`assert_privacy_access`); the same applies via CalDAV. So even someone who queries
the JMAP API directly reads nothing more. For members of a shared mailbox, its calendar counts as their own
(`AccessToken::is_member`): they see everything, may change private events in it and mark events as private
(`isOwner` in `src/features/calendar/queries.ts`). `secret` (Outlook's “confidential”) is hidden from others
entirely by Stalwart; the app keeps it on save.
“Private” applies to the whole series: in the patch of a single occurrence Stalwart discards
`privacy` (`is_forbidden_override_patch` in `crates/calcard/src/jscalendar/types.rs`), so the app writes a
“Private” changed with “This event only” into the series.

The app shows an event without a title but with `privacy` as “Private” (`eventTitle` in
`src/lib/jscalendar.ts`), private events with a small lock, and leaves out “Edit”, “Duplicate”, “Task for the
appointment” and “Delete” for other people's private events
(`isOthersPrivate` in `src/features/calendar/queries.ts`). “Who's free?” never shows titles anyway.

## Availability { #verfugbarkeit }

While you type, the “Attendees” field first suggests the people in the company (`Principal/get`, the same
list in which availability finds its colleagues), then contact groups and contacts
(`src/lib/suggestions.ts`); the “To” field when writing a mail does the same.

If you invite colleagues to an event, the editor shows whether they are free at that time, and the next
times when everyone is free (like Outlook's Scheduling Assistant). The basis is
`Principal/getAvailability` (draft-ietf-jmap-calendars, capability
`urn:ietf:params:jmap:principals:availability`): per colleague the busy periods without titles, with
`busyStatus` (confirmed, tentative, unavailable). Kontext asks about all attendees in one request (up to 16
calls, Stalwart's `maxCallsInRequest`), for the day shown and the two weeks in which the suggestions search
(from the day shown, or from today for a past day). Stalwart merges adjacent and overlapping periods into
one (the IDs of the events are only available with `showDetails` and read rights on the events). When
changing an event, the editor therefore cuts its old time out of the period that contains it, for everyone
it was sent to; an event right before or after it thus stays busy (`withoutEvent` in
`src/lib/availability.ts`).

Stalwart only answers from calendars whose availability you may read (`mayReadFreeBusy` or
`mayReadItems` in `shareWith`), and leaves out events set to “Free”
(`freeBusyStatus: "free"`, “Show as” in the editor), secret or cancelled ones
(crates/jmap/src/principal/availability.rs). Calendars with `includeInAvailability: "none"` do not count.
If you may read the availability of none of the calendars someone can access, their shared mailboxes
included, Stalwart 1.3.2 answers `forbidden` and the editor shows “No info”. Someone who shares nothing but
is in a shared mailbox with you still gets an empty list and looks free, as does everyone who shares nothing
on older versions; the editor says so. Stalwart 1.2 shows everyone's
availability without a share via `shareFreeBusy` (in `x:Calendar`, on by default); that defeats
“No access”, so the setup command turns it off (`server/stalwart-setup.ts`). External attendees
(no person of the company under `Principal/get`) are shown as “No info”.

A share for availability only does not attach the colleague's account to the JMAP session (unlike View);
their events stay invisible. That is why the company can turn this on for everyone without calendars
showing up under “Shared with me”.

- **Sharing:** the level “Availability only” (`mayReadFreeBusy`) per colleague, plus “All colleagues” for
  everyone at once and “Include in availability” (`includeInAvailability`) per calendar.
- **Suggestions** (`src/lib/availability.ts`): on the half hour, Mon–Fri 7 am–6 pm, in the length of the
  event; tentative events count as busy. When changing an event, its old time is left out for those who
  already received it; someone who is only just being added has a real other event at the same time.
- **Working hours** (`src/jmap/calendar-settings.ts`, `src/lib/working-hours.ts`): each person maintains
  their working hours in Stalwart's singleton `x:CalendarSettings.workingHours` (days, several time blocks
  per day as a `List` object, times as `HH:MM`, time zone). Stalwart reports times outside them in
  `Principal/getAvailability` as `busyStatus: "unavailable"`, and an invitation the person has declined or not answered
  yet the same way, without saying which it is. Kontext shows both hatched as “Unavailable”, suggests no events there and derives the visible hour range of day and week views from them. If the
  default role lacks the permissions `sysCalendarSettingsGet` / `sysCalendarSettingsUpdate` (servers before
  1.2), the card shows a hint about `STALWART_UPDATE_ROLE_PERMISSIONS=true`.
- **Rooms and equipment** (`server/company/resources.ts`, `src/features/calendar/resource-field.tsx`):
  Stalwart 1.2 keeps them as `x:Account` with `@type: "Resource"` (`kind: "room" | "equipment"`,
  `booking: Automatic | Manual`, `Duration` in JMAP as milliseconds). `Principal/get` returns rooms as
  `type: "location"` and equipment as `type: "resource"` (`crates/jmap/src/principal/get.rs`);
  `Principal/getAvailability` works directly for them (`principal/availability.rs`). In the event they are
  entered per RFC 8984 §4.4.6 with `kind: "location"` or `"resource"`; Stalwart answers invitations
  automatically via iTIP, and managers (`delegateIds`) see the resource's calendar in their JMAP session.
- **View:** on the desktop one row per attendee with bars across the day, the chosen time framed; on the
  phone the status per attendee and a schedule with time running downward.

## Recurring events { #wiederkehrende-termine }

In Stalwart a series is **one** event with `recurrenceRule` (JSCalendar, RFC 8984; Stalwart
0.16 and 1.0 take the singular). The calendar views query with `expandRecurrences` and get every single
occurrence with its own ID, `baseEventId` and `recurrenceId`. Since Stalwart 1.0 such a query may span at
most 365 days (`maxExpandedQueryDuration`); `queryEvents` queries longer periods (two years of public
holidays, splitting a long series, agents) in sections. The single occurrences come with `utcStart`/`utcEnd`,
a series with `recurrenceOverrides`: Stalwart 1.0 rejects both together (`src/jmap/calendar.ts`).

- **This event only**: change or delete via the ID of the single occurrence; Stalwart records this in the
  series' `recurrenceOverrides` (as `excluded` when deleting).
- **Whole series**: change or delete via the `baseEventId`. If the time of day is changed, the start of the
  series shifts by the same amount.
- **This and all following** (`src/lib/series-split.ts`, `src/features/calendar/split-series.ts`):
  the series gets `until` one minute before the occurrence (instead of `count`), and changed occurrences from
  there on drop out of `recurrenceOverrides`. When changing, Kontext creates a new series from the occurrence
  on with the form's details (new `uid`); if the old one ended after a number of occurrences, the new one gets
  what is left of it, so that the total stays the same (skipped and moved occurrences count too, RFC 8984
  §4.3.3). The new series is created first and the old one is ended only afterward: if creating fails, the
  old one stays whole. Both go through `saveEvent`: attendees get the changed old series and an invitation to
  the new one, as with Outlook. If the occurrence is the first of the series, this is the same as “All events
  in the series”.
- Rules the form cannot represent (such as “last Friday of the month” from another program) stay unchanged
  on save.

Dragging in the week grid always changes only that one occurrence.

**Times and zones from other programs** (`src/lib/local-time.ts`, for the app, the server and CalDAV):

- A calendar can hold entries without a start, such as tasks from other programs; the views, the search,
  the export and the reminders leave them out.
- Stalwart names a fixed offset `Etc/GMT-15` (UTC+15), also beyond the names of the IANA database; Kontext
  reads it as that offset (`intlZone`).
- In a zone `Intl` does not know, the time stands as written with the zone's name behind it, for example
  “12:00–13:00 (Example/Zone)”: which instant it means is not known. The calendar views take the instant from
  Stalwart (`utcStart`); where there is none, it counts as a time without a zone. An invitation or export
  names the zone without a `VTIMEZONE`.
- Stalwart accepts only names of the IANA database when an event is written. Dragging an event whose
  zone has no such name writes it in Berlin time.
- An event ends on 31 December 9999 at the latest, because a `LocalDateTime` has four-digit years.

Deleting waits for the “Undo” notice to go (`src/features/calendar/pending-delete.ts`), however long the mouse
or the focus keeps it: until then the app only hides the appointment, and nothing reaches the server or the attendees. Waiting deletions run one after
another, and “this and all following” reads the series only then, so that none overwrites another's change.
Closing or reloading the tab asks first; when the sign-in ends on its own, the waiting deletions are dropped.

## Event reminders { #erinnerungen-an-termine }

Each event has at most one reminder, stored as a JSCalendar alert (RFC 8984 §4.5.2, in iCalendar a
`VALARM`): an offset before the start (`OffsetTrigger`, `relativeTo: "start"`) and `action` “display”
(notification) or “email” (mail). The form does not offer more than one because Stalwart only triggers the
first reminder of an event (`next_alarm` in `crates/groupware/src/calendar/alarm.rs`). The choices range
from “At the start” to “1 week before”; for all-day events from “On the day” to “1 week before”, each at
9 am (`src/lib/reminders.ts`). Reminders from other programs that the form cannot represent (several, after
the end, at a fixed time) are shown as “Own” and left unchanged on save. New events with a time remind
15 minutes before by notification, as Kontext used to do for every event; events without a reminder do not
remind.

Stalwart triggers both, even when Kontext is closed (`crates/services/src/task_manager/alarm.rs`):

- **Email:** Stalwart sends it to your own address, sender “Stalwart Calendar” (configurable under
  `x:CalendarAlarm`, `fromName`), with its own English text. For this the account needs the permission
  `calendarAlarmsSend`, which users in Stalwart have by default.
- **Notification:** Stalwart puts a `calendarAlert` into the JMAP event stream
  (`crates/jmap/src/api/event_source.rs`). The Kontext server already listens there for new mail for everyone
  with a push registration (`server/push/mail-watch.ts`, types `Email,CalendarAlert`), fetches the event and
  sends the push “Reminder: <title>” with day, time and location (`server/push/reminders.ts`). The open app
  shows the same reminder itself (`src/features/notifications/announcements.ts`, not for a canceled event)
  under the same `tag` (`reminder-<Konto>/<Termin>[/<Datum der Serie>]`), so it appears only once. A click
  opens the event; because the views load single occurrences of a series with their own ID, the calendar page
  also searches via the ID of the stored event and the day (`findLinkedEvent`).

All-day events have no time zone; Stalwart computes their reminder in UTC
(`next_alarm(now, Tz::Floating)`), so email and push arrive at 10 am (11 am in summer time) instead of
9 am. Reminders for events in calendars of shared mailboxes go to everyone who sees the mailbox.

## Public holidays { #feiertage }

`src/lib/holidays.ts` computes the statutory public holidays of the 16 German states: the nine nationwide
ones and each state's own (Epiphany, International Women's Day, Easter Sunday and Whit Sunday in Brandenburg
and Hesse, Corpus Christi, Assumption Day in Saarland, World Children's Day, Reformation Day, All Saints'
Day, Day of Repentance and Prayer in Saxony); Easter by Gauss's method. Days that only some municipalities
observe (Assumption Day in Bavaria, Corpus Christi in parts of Saxony and Thuringia, the Augsburg Peace
Festival) are missing.

The same choice of state is available in the telephony opening hours: there the button enters the public
holidays from today for about a year as closed days (`comingHolidays`).

“Add public holidays” (`src/features/calendar/holiday-queries.ts`) looks in your own account for the
calendar “Feiertage <state>” or creates it, reads its events for the current and next year and creates the
missing ones (same day, same name) with one `CalendarEvent/set`: all-day (`showWithoutTime`, without time
zone), `freeBusyStatus: "free"` and without invitations (`sendSchedulingMessages: false`). This is not a
subscription that updates itself; in return, the calendar sits in Stalwart like any other and reaches the
phone via CalDAV.

## Birthdays { #geburtstage }

The “Birthdays” calendar is created in the browser, not in Stalwart: `src/lib/birthdays.ts` reads the
anniversary of kind `birth` (JSContact `anniversaries`, RFC 9553 §2.8.1) from the contacts of all address
books you can see (your own, shared ones, those of info@ & co.) and turns it into all-day, “free” events for
the days of the open view. The date is a `PartialDate` with or without a year (a vCard with `BDAY:--0504`
yields none) or a `Timestamp` whose date counts in UTC. If the year is known, the age the person turns on
that day follows the name (“Petra Keller (52)”), and nothing appears before the year of birth; without a
year, just the name. Someone born on 29 February appears on 28 February in years without that day. If the
same person is in two address books, they appear once (same name on the same day; case and spaces do not
count).

Why not a calendar on the server: a created calendar would have to be updated every time a contact changes,
and would be another pile of events per account. In the browser it is always as current as the contacts,
needs no storage and cannot get anything wrong; in return it does not reach the phone via CalDAV and does
not count for availability. The events carry the contact (`contact`); a click opens it
(`src/features/calendar/event-link.tsx`) instead of an event. Showing and hiding works as for tasks, via the
hidden calendars in the browser (key `birthdays`, `src/features/calendar/hidden-calendars.ts`).

## Subscribing to calendars { #kalender-abonnieren }

Stalwart has no subscribed calendars (JMAP Calendars has none), so the Kontext server fetches the file
(`server/subscriptions/`) and writes it with its key (`impersonate`) into a separate calendar in the person's
account, with `includeInAvailability: "none"`. The subscription itself (address, calendar, state) is stored
in the table `calendar_subscription`.

- **Fetching** (`fetch-calendar.ts`, `server/internet-get.ts`): `webcal://` counts as `https://`; only https on the
  internet (`internet-host.ts`); the connection goes to exactly the checked address (`pinned-get.ts`, no
  DNS rebinding), redirects are followed by hand and each one is checked, at most 5 MB and 15 seconds,
  and the response must start with `BEGIN:VCALENDAR`. This way the server cannot be pointed at Stalwart,
  the cloud's metadata or other machines on the network. When creating, the server fetches the file first:
  it reports a wrong address right away, and nothing is created.
- **Reading:** `CalendarEvent/parse` (as in migration). Stalwart sorts changed occurrences of a series into
  the series' `recurrenceOverrides` itself. One only comes as a separate entry (the date only under
  `iCalendar.properties`, `recurrence-id`) if its series is not in the file; then Kontext takes it over as a
  single event (`sync-plan.ts`).
- **Syncing:** one event per `uid`. What was added is created; what the file no longer has is deleted; what
  has changed since the last write is changed. The comparison is with the fingerprint of what Kontext last
  wrote (`written` per subscription), not with what Stalwart returns – Stalwart adds default values, otherwise
  every event would look changed on every run. A change sets everything the file no longer has (description,
  location, …) to `null`, because Stalwart keeps whatever a patch leaves out. Without invitations
  (`sendSchedulingMessages: false`).
- **When:** on creation, on “Update now” and every six hours (checked every 15 minutes, one subscription
  after another; only one run at a time per subscription, otherwise events would be created twice). Errors
  are shown on the subscription; a failing subscription does not hold up the others, and an event Stalwart
  refuses does not hold up the rest of its calendar. If someone deletes the
  calendar like any other, the subscription ends on the next run; “End subscription” deletes the calendar too.
  At most 20 subscriptions per person; without `STALWART_ADMIN_KEY` there are none.

## Events from a file { #termine-aus-einer-datei }

“Import from a file” (`src/features/calendar/ics-import.tsx`) runs entirely in the browser with the person's
token, without the server's key:

- **Reading:** the file is uploaded as a blob into your own account, and `CalendarEvent/parse` turns it into
  JSCalendar (`src/jmap/ics-import.ts`) – the same parser as for migration and subscriptions, not a separate
  one. Changed occurrences of a series are then already in its `recurrenceOverrides`; one without its series
  becomes an event of its own (`src/lib/ics-import.ts`). An event without a UID gets one derived from its
  content, so that importing a second time recognizes it.
- **Comparing:** Stalwart allows a UID only once per account, not per calendar
  (`crates/jmap/src/calendar_event/mod.rs`, `assert_is_unique_uid`). So anything that has the same UID
  anywhere in the target account counts as “already there”; if it is in a calendar the person cannot see,
  Stalwart rejects the creation, and that also counts as already there.
- **Writing:** `CalendarEvent/set` in the account of the target calendar, 100 events at a time, with
  `sendSchedulingMessages: false`. `method` (Google's export carries `METHOD:PUBLISH`) is dropped:
  Stalwart rejects it on creation as immutable (`crates/jmap/src/calendar_event/set.rs`).
  Migration uses the same preparation (`prepareEvent`).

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
  `/api/` ([Installation](installation.md#ortsvorschlage)).
- **Open in Maps** (`src/lib/maps.ts`): a plain link, no map and no map library in the app. On iPhone, iPad
  and Mac `https://maps.apple.com/?q=…`, otherwise
  `https://www.google.com/maps/search/?api=1&query=…`; on the phone both open the maps app.
  It is not offered for meeting links and other web addresses in the location, nor for the name of a
  video meeting (“Microsoft Teams-Besprechung”, as Outlook writes it, “Zoom Meeting”, “Online”).

## Notes of an event { #notizen-eines-termins }

An event's notes are JSCalendar `description` (RFC 8984). With `descriptionContentType: "text/html"` they
are HTML: Stalwart reads iCalendar's `STYLED-DESCRIPTION` that way (calcard,
`jscalendar/import/convert.rs`), and from Stalwart 1.3 events that Outlook writes over EWS, MAPI or
ActiveSync keep their HTML, such as a Teams invitation with its “Join” link and dial-in numbers
(`src/lib/event-description.ts`). Google Calendar writes HTML into a `DESCRIPTION` that counts as
plain text, without `ALTREP` or `X-ALT-DESC`; such notes come as text and are taken for HTML when
every `<` in them opens one of Google's tags (`<b>`, `<br>`, `<a href>`, `<ul>`, `<html-blob>` …),
there are at least two, and one of them is `<html-blob>` or a link with an address. Their lines of text
(the details of a Meet call) become `<br>`, and the addresses in them links. Text that quotes tags
(`with <b>bold</b>`, `with <br>`) or has angle brackets of its own (`<Name>`, `a < b`) stays text;
so does Google HTML with neither a wrapper nor a link, which then shows its tags as before.

- **Shown** in the event and on the answer page of an invitation (`src/features/calendar/event-notes.tsx`):
  HTML like a mail, cleaned by the same sanitizer (`sanitizeMailHtml` in `src/lib/html.ts`) in a sandboxed
  frame without scripts and with the mail's CSP, links in a new tab (`rel="noopener noreferrer"`).
  The frame with its link guard (`MailFrame` in `src/components/mail-frame.tsx`) is the one normal,
  decrypted (PGP, S/MIME) and confidential mails use; the guard watches every document the frame
  loads.
  Pictures from the internet are not loaded and not shown. In notes as text, web addresses are links;
  a link written as `Text<https://…>` or `Text <https://…>` (a Teams invitation that came by mail, or
  notes Kontext saved as text) shows as a link with that text and without the long address. Such notes
  are shown in the frame as well, so the link guard asks before a link whose text names another domain
  than it leads to (`labelledLinksHtml`). Other notes as text are drawn in the page itself, their links
  watched by the same guard (`useLinkGuard`).
  Long notes (a Teams invitation with its dial-in numbers) are folded after about seven lines, with
  “Show more” / “Show less” (`aria-expanded`), so the buttons below them stay in reach on a phone
  (`src/features/calendar/collapsed-notes.tsx`); focus moving into them unfolds them.
- **Edited** as text: the form shows the HTML's text with each link's address behind its text
  (`Join <https://…>`). Saved with the notes unchanged, the HTML stays as it was; changed, the notes are
  saved as that text with `descriptionContentType: "text/plain"`. A duplicate keeps them the same way.
- **Sent:** the invitation mail and iCalendar's `DESCRIPTION` (plain text, RFC 5545) carry the text.

## Invitations { #einladungen }

Kontext sends invitations itself, not Stalwart. Stalwart's own mail (iMIP,
`crates/services/src/task_manager/imip.rs`) carries its logo and buttons pointing to
`https://<STALWART_HOSTNAME>/calendar/rsvp` (`crates/common/src/config/groupware.rs`); Caddy answers there,
not Stalwart, and only the Enterprise Edition supports a custom logo
([Company logo](#firmenlogo)). That is why in Stalwart under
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

Replies, or who else is coming, do not count as a change; past events get no mail
(like Stalwart's `EventInPast`). Kontext only sends if you may send as the organizer (an
identity with their address in the calendar's account); if you change an event in the shared calendar of a
colleague who organizes it, Stalwart keeps sending. Accepting in your own calendar goes through Stalwart as
before (REPLY to the organizer), since Stalwart 1.1.0 also for events that Kontext entered from a mail
without scheduling (`itip_unscheduled_update` in
`crates/groupware/src/scheduling/event_create.rs`); before that, no reply went out there.

**Who invites** (`organizerFor` in `src/lib/event-form.ts`): an event keeps its organizer. A new one in the
calendar of a shared mailbox gets that mailbox's address, otherwise the user's. Stalwart schedules an event
with the addresses of the account it is in (`account_info.addresses()` in
`crates/jmap/src/calendar_event/set.rs`), and the members have the info@ identity; so the invitation goes out
from info@ and the replies come back there. JMAP's `ParticipantIdentity` does not help with this: Stalwart
only returns and changes the user's own addresses there (`crates/jmap/src/participant_identity/get.rs` reads
`access_token.account_id()`, `set.rs` rejects another account).

**The mail** (`src/lib/invitation-mail.ts`): HTML in the Kontext look (zinc colors, tables and
inline styles for mail programs), the same details as plain text, and the iCalendar twice – as
`text/calendar; method=…` in `multipart/alternative`, so that Gmail, Outlook and Apple show their own
buttons (RFC 6047), and as `invite.ics`. `src/lib/itip.ts` builds the iCalendar from the
JSCalendar event Stalwart returns: JMAP has no export (in
`crates/jmap-proto/src/request/method.rs` there is only `CalendarEvent/parse`, the other direction,
and an event has no `blobId`). It contains `UID`, `SEQUENCE`, `ORGANIZER`, each attendee as
`ATTENDEE;PARTSTAT=…;RSVP=TRUE`, series with `RRULE`, `EXDATE` and one `VEVENT` per changed
occurrence (`RECURRENCE-ID`), all-day events as `VALUE=DATE` and a `VTIMEZONE` for the time zone
(`src/lib/ical-zone.ts`, from the browser's time zone data, with a yearly rule where it fits; otherwise –
Israel, Egypt, Chile, Morocco – every transition until the end of the series, for a series without an end
ten years), and the rule of a series with everything other programs write (`BYSETPOS`,
`BYMONTH` …). Kontext is the one that increments `SEQUENCE`: on a change and when attendees join
or leave, the app writes `sequence` + 1 into the event – otherwise someone who was removed and invited
again would get an invitation under the number of their cancellation, and Stalwart as well as
other programs discard it (`OutOfSequence`). The same `VEVENT`s make up the export of a
whole calendar (`toCalendarFile`, without `METHOD`, each time zone once): `CalendarEvent/query`
with `inCalendar` and without `expandRecurrences` returns each series once. A download via CalDAV
would not be possible – Stalwart answers `GET` on a calendar collection with 405
(`crates/dav/src/calendar/get.rs`).

**Colleagues on the same server** get the same mail. Stalwart reads the `text/calendar` part
of every mail it delivers if the sender was signed in (`crates/email/src/message/ingest.rs`,
`itip_ingest`), and enters the event into their calendar – exactly how Stalwart's own invitations used
to arrive. They then accept in the calendar as before.

**Yes / No / Maybe** in the mail lead to `/rsvp?t=<token>&r=<antwort>` – a Kontext page without
sign-in (`src/features/calendar/rsvp-page.tsx`). The server signs the token
(`/api/invitations/links`, only for the organizer, who can read the event with their own token):
HMAC-SHA-256 with a key derived from `BETTER_AUTH_SECRET`, for one account, one event, its UID and one
attendee, valid until 60 days after the event (for series after the last occurrence, without an end a good
year; `server/invitations/`). The page shows the event and enters the answer with the server's key
(`STALWART_ADMIN_KEY`, `impersonate` like the company admin) as `participationStatus` at the organizer's,
and for colleagues also in their own copy; afterward it says “You accepted.”, and the answer can be changed.
The page sends the answer, not merely opening the link – so a virus scanner that opens links in mails does
not accept anything. Attempts are counted per address like sign-ins (`SIGN_IN_PER_MINUTE`).
Without `STALWART_ADMIN_KEY` the invitations go out without these buttons.

**Mail programs and phones** (CalDAV) stay with Stalwart's scheduling: whoever invites from an iPhone
sends Stalwart's mail.

### Invitations in mail { #einladungen-in-der-mail }

A mail with an invitation carries the iCalendar object as `text/calendar; method=…` (RFC 6047) or
as an `.ics` file. The bar above the text (`src/features/mail/invitation-bar.tsx`) has Stalwart read it
(`CalendarEvent/parse`, which returns JSCalendar with the iTIP method in `method`) and looks in the mail's
account for the event with the same `uid` (`CalendarEvent/query`). What it shows is decided by
`src/lib/mail-invitation.ts`: for `request`, Accept / Maybe / Decline (with the previous answer, from the
calendar if the event is there) and “Add to calendar”; for `cancel`, “Remove from calendar” (if the
organizer cancels only one day of a series, the cancellation carries `RECURRENCE-ID` and Kontext removes only
that day, as an exception in `recurrenceOverrides`; if the calendar has a higher `SEQUENCE` than the
cancellation, the organizer has invited again since, and the button is missing); for `publish` or an `.ics`
without a method, only “Add to calendar”. Your own invitations and replies (`reply`) show nothing; Stalwart
enters those itself. A missing participation status counts as `needs-action` (RFC 8984 §4.4.6), and so does
an unknown one (RFC 5545 §3.2.12), here as in the calendar, the bell and on the `/rsvp` page
(`src/lib/participation.ts`); an organizer without one is listed as “Organizer”. The unnamed
`text/calendar` part is no longer shown as an attachment. Only an event with a start counts as an
invitation, not a task (`VTODO`) or an entry without `DTSTART` (`isAppointment`, `src/lib/local-time.ts`;
the same for “Import from a file”). If the bar cannot be drawn, a line says so in its place and the mail stays
readable (`CatchBoundary` of TanStack Router).

Stalwart only enters an invitation from outside by itself if DMARC passes **and** the sender is in the
contacts or `autoAddInvitations` is on (`itip_ingest` in
`crates/groupware/src/calendar/itip.rs`, `crates/email/src/message/ingest.rs`). Otherwise Kontext creates
the event. **Kontext sends the reply itself** (`src/jmap/mail-invitations.ts`):
up to Stalwart 1.0.3, a change to an event that the attendee had created via JMAP (without `schedule_tag`)
counted as a new event, for which only the organizer may send (`itip_create`
and `NotOrganizer` in `crates/jmap/src/calendar_event/set.rs`). Since 1.1.0 Stalwart has sent the reply
for this itself (`itip_unscheduled_update`), but in English (“Accepted: … at 10:00 AM”), without a
copy in “Sent” and not from the chosen identity – so, as with invitations, Kontext sticks with its own
mail. Kontext writes the answer into the event with
`sendSchedulingMessages: false` (if the mail carries a newer version, that is a higher `SEQUENCE`, it takes
it over completely in the process) and then sends a mail to the organizer –
from the identity with your own address among the invitees, with one line of text and the
iTIP `REPLY` as `text/calendar; method=REPLY` (`src/lib/invitation-reply.ts`; only UID, SEQUENCE,
ORGANIZER and your own ATTENDEE with PARTSTAT, RFC 5546 §3.2.3), subject as with Outlook
(“Accepted: …”). The copy is in “Sent”. If the organizer has set `RSVP=FALSE`, no reply goes out. This also
applies to events Stalwart entered itself: it then does not send a second reply.

## Company logo { #firmenlogo }

Only with Stalwart Enterprise (`server/company/branding.ts`, in the company admin
`src/features/company/branding-section.tsx`; without a license the entry is missing, and the routes under
`/api/company/branding` answer 403). Stalwart itself sends the email reminder and
its emails about invitations (CalDAV, replies from the calendar, see [Invitations](#einladungen)),
with its built-in templates and a logo (as a `cid:` image in the email). Kontext does not keep the
logo itself; it lives in Stalwart's singleton `x:Branding`, property `logo` (Enterprise only; struct
`Branding` in `crates/registry/src/schema/structs.rs` of stalwartlabs/stalwart v1.2.4). Null means
Stalwart's own.

Until 1.2.3 the logo was in `x:Enterprise`, and custom HTML templates for both emails existed
(`x:CalendarAlarm.template`, `x:CalendarScheduling.emailTemplate`). Stalwart 1.2.4 moves the logo
and deletes the templates on its first start (`server_logo()` and `templates()` in
`crates/common/src/manager/migrate/v1.rs`); since then the emails are styled only by the branding.
A logo whose stored value is longer than 350,000 characters (a file of about 256 KB as a `data:`
URI) is not moved but dropped: it fails `Branding::validate`
(`crates/registry/src/schema/structs_impl.rs`), and `server_logo()` then goes on without it.
Kontext offers the logo only, not the rest of `x:Branding` (accent color, footer text, dark logo).

Stalwart reads the branding when it needs it and forgets its cached copy itself when `x:Branding`
changes (`CacheInvalidation::Branding` in `crates/common/src/cache/invalidate.rs`), so Kontext
neither reloads the settings nor clears caches. For this the role `Kontext-Server` needs the
permissions `sysBrandingGet` and `sysBrandingUpdate`
([Installation](installation.md#firmenverwaltung-einschalten)); if they are missing, the company
admin says to run the setup command again.

**Logo** (`src/lib/company-logo.ts`): Stalwart takes a `data:` URI, Base64 or an http(s) address
(`LogoSource::parse` in `crates/common/src/enterprise/logo.rs`) and checks it when it is saved: at
most 256 KB, PNG, JPEG, WebP or SVG, an SVG without scripts, event handlers or external references
(`validate_inline_image`, `validate_svg` in `crates/common/src/enterprise/brand/image.rs`). For the
emails it turns SVG and WebP into PNG. Kontext uploads the file as a `data:` URI and checks size and
type beforehand the way Stalwart does, the type by its content; a refused SVG comes back with
Stalwart's reason. A domain with its own logo (`x:Domain`, `branding`) keeps it.

## Sign-in { #anmeldung }

Users and passwords stay in Stalwart. On sign-in the app sends email, password
and – if set up – the authenticator app code (or the response of a
[passkey](#passkeys)) to the server
(`POST /api/auth/sign-in/stalwart`). The server signs in via Stalwart's OAuth (authorization code
with PKCE, without redirect), creates a Better Auth session and sets an httpOnly cookie. To do so
it sends the credentials together with the authorization request to Stalwart's `/api/auth` and
reads the code from the redirect Stalwart returns (`server/stalwart.ts`). Stalwart 1.0
only accepts clients it knows: Kontext is registered there as OAuth client `kontext`,
with the scope `full` and the redirect URI `https://kontext.invalid/oauth`, which is never opened
([Installation](installation.md#3-stalwart-einrichten), step 12). Kontext requests
`urn:stalwart:oauth:scope:full` and so gets all permissions of the account (including for
`x:AccountSettings`, `x:AccountPassword` and `x:OAuthGrant` in the settings), not just the
scopes `mail`, `calendars` …; since Stalwart 1.0.3 there is no *first-party* for this anymore, a
client only gets what it requests and is allowed (`crates/common/src/auth/oauth/scope.rs`). Kontext sends along the
consent that Stalwart has every client obtain, because the sign-in happens in Kontext itself. The
Stalwart tokens are stored encrypted (AES-GCM) in SQLite, per session. The access token is renewed
with the refresh token when needed; Stalwart extends the latter as long as it is used. This way
the app stays signed in on the phone until you sign out (session 90 days, renewed on use).

**Which second step a session signed in with** is noted next to its tokens (`stalwart_grant.second_step`,
`server/second-step.ts`): `code`, `passkey`, `sso` (company account) or empty when none is proven. The
[required second step](#zweite-stufe-pflicht) builds on it. Stalwart accepts any code for an account that
has none, so a code sent along proves nothing: only then does the server ask Stalwart, with the new token,
whether the account has one (`x:AccountPassword/get`, `otpUrl`), and then has it check the same code once
more, because the person may have set theirs up in between. If that fails or takes longer than five
seconds in all, the sign-in succeeds and the note stays empty. It also stays empty when someone signs in on behalf of
another account (`anna@…%admin`), because Stalwart then checks the other person's code. The note
survives renewing the token. An app password or agent takes the note of the session it is created in; if that
is empty, it gets `code` when the code asked for at that moment is proven in the same way. Sessions from before the update
are `sso` if they have an issuer, otherwise empty.

**A required second step**{ #zweite-stufe-pflicht } is one row in `company_setting` (`secondStepDuty`, the deadline;
`server/second-step-duty/`; the lock itself is in `server/second-step-gate/`). From the deadline, a session without a noted second step is locked:

- **One place, closed by default.** `middleware.ts` runs before every route and lets a locked session through only to
  the routes in `OPEN_ROUTES`, by method and exact path (sign in and out, set up), and to the app's files. A test
  goes through all registered routes, so a new one is closed until someone adds it there. The answer is 403 with the code
  `second-step-required`, which takes the app to `/second-step`. Open event streams end within ten seconds.
- **Work without a cookie** asks the same `gate.ts` where it fetches the Stalwart token (`grants.accessToken`):
  agents, app passwords, push, snoozed mails. The main password is refused under `/dav`, as it proves no second step.
- **No extra request to Stalwart.** Each request reads the deadline and the note from SQLite. If the deadline cannot be read, everyone stays out (503).
- **Setting up** does not go through `/jmap`: `routes.ts` makes exactly the calls needed at Stalwart, with the
  person's password, and only while the account has no second step, so that a stolen password cannot add one next to it. It
  does not unlock the session; only signing in with the new code or passkey does. `notice.ts` writes the log entry and the mails.
- **Set up elsewhere** (settings, `/jmap`, directly at Stalwart): `setup-watch.ts` compares what each account has with
  the previous run of `recheck.ts` (`secondStepSeen` in `company_setting`) and reports what was added.
- **New app passwords and API keys at Stalwart** are compared the same way (`app-password-watch.ts`, `appPasswordsSeen`), by
  id and creation time, as Stalwart reuses ids. They outlast the deadline, and an expired password still allows changing the
  password, which lifts the expiry until the next run; one created in that gap also goes to Company admin.
- **Drafts:** from the deadline the server takes none, so an open app saves them twelve seconds before and goes to
  `/second-step` itself (`before-deadline.ts`).
- **The note says how someone signed in, not whether that still exists.** Every five minutes
  (`SECOND_STEP_TICK_MS`), `recheck.ts` therefore compares the notes with the accounts and clears those whose code or passkey is
  gone or whose passwords an external directory now checks. After the deadline it also signs people with
  unproven sessions out of Documents, once.
- **Programs that sign in directly at Stalwart** (IMAP, SMTP, POP3, ManageSieve, CalDAV, CardDAV, Exchange) never reach
  Kontext. So the same run lets the main password of everyone without a second step expire in Stalwart
  (`credentials/…/expiresAt`, `expiry.ts`). Stalwart then accepts it only to change the password and the code; app
  passwords, incoming mail, Sieve, out-of-office replies, shares and scheduled mails go on (checked with 1.3.2).
    - **The value is the mark:** always `2001-02-03T04:05:06Z`. Kontext takes back only that one and never touches another
      expiry, and needs no list of its own, so the way back works after a crash, with a new database and from the
      command line.
    - **Each run compares** what is with what should be and corrects the difference, 100 accounts per request, each read again just
      before. It runs every five minutes, after changes to employees, and when the requirement changes. A failure
      changes nothing for good; the next run makes up for it. Without the requirement it runs once after the start.
    - **Left alone:** groups, resources, accounts with other roles (Stalwart admins, Kontext's own), and domains whose
      passwords a directory checks. With an external directory for all, nothing expires.
    - **Setting up while expired:** Stalwart lets the person set up a code, but not a passkey. `expired-setup.ts` makes those
      calls with the server's key for the person's account; Stalwart still checks their password. The expiry is lifted only
      after the second step exists, so there is no gap, also if someone stops halfway.
    - **Limit:** an expired password also restricts sessions signed in with a passkey. So it cannot stay expired for
      people with only a passkey, and their password works in mail programs.

**A page that cannot be drawn or loaded** gives way to a note with “To the overview” (the same page without
the open mail or event) and “Reload” (`src/shell/page-error.tsx`, the router's `defaultErrorComponent`); the
sidebar and the phone's tab bar stay. The error itself is only in the browser console, because it can quote
content.

**The end of a sign-in loads the page again** (`leaveApp` in `src/main.tsx`), so that the next one
starts with nothing of the account in memory; this holds for every store, also new ones. It applies
to “Sign out” in the menu, signing out after inactivity, a session that ended elsewhere, and
Kontext's other open tabs, also when one of them only finds that the session is gone
(`BroadcastChannel`, `src/auth/signed-out.ts`; public pages stay and load again once they lead into
the app). A page the browser kept for its back button (back/forward cache) loads again as well, as no
tab's message reaches it there. Both go blank at once and finish saving an open draft before they load
again.
Signing out waits at most five seconds for each step (Documents and the kept key, then the server),
and the new page starts at the sign-in even when the server did not answer. Before the first
step, the browser remembers the open sign-out: the session's id, which signs nobody in. It is in
`localStorage` for all tabs, so after a new sign-in in one tab the others mean that session too. The next
start, and the next sign-in, sends it again before anything else; until the server confirms it, the
app starts at the sign-in. The request names the session it means, and the server ends only that one,
so a new sign-in stays, also one that came back from the company's identity provider. Where the
browser refuses `localStorage`, a later start asks the server as usual.

“Sign out” and signing out after inactivity also clear at once what the browser kept of the account
(`src/auth/account-data.ts`): the copy for reading without a network, recent searches, ignored contact suggestions, what the bell has shown,
folded mailboxes and folders, and files shared with Kontext but not sent yet. They also end this
browser's push subscription and close the notifications shown; the next sign-in subscribes again. Sending an
open sign-out again clears all this once more, as another tab may have kept something in between; a file just
shared that this page opens after the sign-in stays. A session
that ended elsewhere or expired leaves all this, except the copy for reading without a network, which goes too. Settings such as theme, language, sorting and hidden Birthdays and Tasks due stay, and so
does who has seen the [tour](app.md#einfuhrung-beim-ersten-start). The browser's cache of attachments, files
and photos goes with the server's answer
([`Clear-Site-Data: "cache"`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Clear-Site-Data):
Chrome, Safari 17, Firefox 138); the app itself is in the service worker's cache and stays. Private answers
also carry `Vary: Cookie` (`server/headers.ts`), so a cached one only counts for the session that loaded it;
answers under `/api` that say nothing about caching get `no-store`. The demo keeps its page: its data lives
there, and whoever switches the person should find it again.

If Stalwart rejects an access token that has not yet expired (401), it no longer knows the grant
– for example after the migration to a new Stalwart (0.16 to 1.0) or a
restore. Kontext then forgets the grant (`Grants.forget`) and ends the session:
the proxy answers “Anmeldung abgelaufen” (session expired), mail push stops for this session
(`server/push/mail-watch.ts`). If the proxy only passed the 401 on, the app would keep trying
with the same token, and Stalwart would block the person's address after a few failed attempts
(it is passed along via `X-Forwarded-For`).

When a session ends (signing out, “Sign out” under Access, a revoked app password or a
disconnected agent, the company admin ending all sessions of a person), the server first
revokes its refresh token at Stalwart (RFC 7009, `/auth/revoke`, `Grants.end` in
`server/auth.ts`). This ends the grant in Stalwart along with all tokens; without it, it would stay in
the list of grants until the refresh token expires, even though nobody has it anymore. The server
waits for this for at most 10 seconds, also when several sessions end at once; if it fails or takes
longer, the session ends anyway (`server/end-grant.ts`).

### Access { #zugange }

*Settings → Access* shows in one place who and what accesses the account:

- **Signed-in browsers** from Better Auth's session table (`/api/access/sessions`,
  `server/access/`): browser and system from the user agent, IP address, signed in since and
  last active (the last renewal of the Stalwart token, about hourly when in use). The
  sessions behind app passwords and agents do not count, they have their own sections,
  nor do expired ones: Better Auth only deletes a session when its cookie comes back once more,
  and a cookie that expired with it never comes back.
  You can sign out any other session of the person or all others at once, which also
  [signs the person out of Documents](#dokumente); your own ends with “Sign out” in the menu.
  With Documents, “Sign out all others” is there even if no other browser is listed. Better Auth's
  own routes for ending sessions are off (`DISABLED_PATHS` in `server/auth.ts`), also OpenID Connect's, so
  the discovery document for Documents names no `end_session_endpoint`.
- **Other programs:** Stalwart's grants (`x:OAuthGrant`, new in 1.0) for programs that sign
  in directly to Stalwart via OAuth. Every user may read and delete their own
  (`sysOAuthGrant*` is part of the default permissions, `crates/common/src/auth/permissions.rs`), so
  the app asks Stalwart itself (`src/jmap/oauth-grants.ts`). Deleting ends the access and
  refresh tokens immediately. Kontext's own grants (client `kontext`) are missing here: those are the
  browsers above, whose grant Kontext cannot match because Stalwart's tokens are encrypted.
- **App passwords, AI agents, other mailboxes:** the existing lists, with “Manage” leading to
  the respective section.

### Passkeys { #passkeys }

Stalwart stores passkeys (WebAuthn) since 1.1.0, alongside the password (`x:Passkey`,
`crates/jmap/src/registry/mapping/passkey.rs`); Better Auth still only holds the sessions. So
there is no second list next to Stalwart's accounts, and as soon as mail programs sign in to
Stalwart via OAuth ([Roadmap](https://github.com/Speicherstadt/kontext/blob/main/ROADMAP.md)),
the passkeys work there too.

**Signing in** (`signInWithPasskey` in `src/auth/auth.tsx`): The app gets a
challenge from Stalwart via the server (`POST /api/auth/sign-in/stalwart/passkey-options` → `/api/auth` with
`type: "passkeyOptions"`), the browser has the passkey sign it
(`navigator.credentials.get`, without a list of keys: the browser offers what it has for the
site), and the app sends the response to `POST /api/auth/sign-in/stalwart`. The server
passes it on to Stalwart as `authCodePasskey` with the same authorization request as for the password
(`server/stalwart.ts`); from there it continues as above. A passkey is a
complete sign-in: Stalwart does not ask for a code afterwards. Stalwart checks the signature against its
public address (`PasskeyRp::from_issuer`, `crates/common/src/auth/passkey/mod.rs`): origin
and relying party must be the site on which the browser signs. That is why
`STALWART_PUBLIC_URL` is Kontext's address (`deploy/compose.yaml`), and Kontext can make the
request on its own sign-in page, without a redirect to Stalwart. A passkey that
Stalwart does not know (anymore) is a failed sign-in; the page says what to do
next. Failed attempts are counted per address (Better Auth) and in Stalwart's fail2ban; a passkey has no
sign-in name they could count against.

**Creating** (*Settings → Password and security*, `src/features/settings/passkeys-card.tsx`,
`src/jmap/passkeys.ts`): `x:Passkey/registrationOptions` with the current password (and the code)
returns the options, `navigator.credentials.create` makes the passkey, `x:Passkey/set` creates it
with a name and the browser's response (`registration`); Stalwart checks challenge and origin.
Renaming and deleting go through `x:Passkey/set`. On deletion, Stalwart since 1.2.2 revokes all
OAuth grants of the account (`crates/common/src/cache/invalidate.rs`, `is_passkey_removed`); Kontext
then signs the session out right away. The conversion between Stalwart's base64url and the browser's
buffers is in `src/lib/webauthn.ts`. The `sysPasskey*` permissions are held by the
*User* role of a new Stalwart; an updated one lacks them
([Installation, Stalwart 1.1.0](installation.md#stalwart-110)), and then the card is left out, as
with a Stalwart before 1.1.0, which does not know `x:Passkey`. In development, Stalwart's
public address is the app's (`--app` in `dev/stalwart.ts`), so passkeys work there too and in the
e2e tests (`e2e/passkeys.spec.ts`, with Chrome's virtual authenticator). A passkey sign-in also asks
for the passkey's PRF secret in the same request; it stays in the browser and unlocks one's own PGP
key if a copy for that passkey exists ([Encryption](encryption.md#mit-passkey-entsperren)). New
passkeys are created with `prf: {}`, which Stalwart's check lets pass (extension data is skipped,
`crates/common/src/auth/passkey/registration.rs`).

Kontext is also an **identity provider**: via OpenID Connect for Schreibzeug, see
[Documents](#dokumente), and via OAuth 2.1 for AI agents, see [Agents (MCP)](#agenten-mcp).
Both share one provider (Better Auth allows only one, `server/oidc/provider.ts`). Kontext syncs the name Schreibzeug sees with
the sender name in Stalwart on every sign-in.

### Sign-in with a company account { #anmeldung-uber-firmenkonto }

With Stalwart Enterprise, the employees of a domain sign in with the company's provider
(Entra ID, Google, Keycloak; [Company admin](company.md#sso),
[Setup](installation.md#sso-entra-id)). Stalwart's sources (v1.1.0) show how this
fits together:

- Stalwart does **not** broker to the provider. An account in a domain whose `directoryId` points to
  an OIDC directory no longer has a password in Stalwart: `OpenIdDirectory::authenticate`
  rejects every sign-in with credentials (`crates/directory/src/backend/oidc/lookup.rs`), and
  Stalwart's sign-in (`/api/auth`) only knows password and passkey. So Kontext's route via
  `/api/auth/sign-in/stalwart` does not work for these accounts.
- Stalwart **accepts the provider's access token** as a bearer (`authenticate_bearer` →
  `authenticate_external_token` in `crates/common/src/auth/authentication.rs`): It finds the
  directory via the domain in the claim or the issuer, checks signature (JWKS), expiry,
  `aud` (`acceptedAudiences`) and scopes, and takes the address from `claimUsername`. Without an account it
  creates one, unless the domain has `allowScimProvisioning` (`crates/common/src/cache/directory.rs`).
- Which provider serves an address, Stalwart tells under `/api/discover/<Adresse>`: the
  provider's discovery document for a domain with an OIDC directory, otherwise Stalwart's own
  (`handle_discover_request` in `crates/http/src/auth/oauth/auth.rs`).

So the Kontext server runs the authorization code flow with the provider itself
(`server/sso/`): The sign-in page asks `POST /api/auth/sign-in/sso/check` whether Stalwart sends the
address to the configured issuer; then `GET /api/auth/sign-in/sso` takes the browser
to the provider with PKCE, `state` and the address as `login_hint`. State and PKCE verifier
are kept for ten minutes in a signed httpOnly cookie (path `/api/auth/sso`, SameSite
Lax, so that the redirect back brings it along). `GET /api/auth/sso/callback` exchanges the code with the
client secret for the tokens, queries Stalwart's JMAP session with the access token – in doing so
Stalwart checks the token and names the account – and creates the session as with a sign-in with
password (`server/open-session.ts`). The provider's tokens are stored encrypted in
`stalwart_grant`, with the issuer in `issuer` and `sso` as the [second step](#anmeldung); they are renewed and revoked at the provider
(`server/sso/grants.ts`, RFC 7009 only where it has a revocation endpoint; Entra ID has none).
Without `offline_access` the provider gives no refresh token, and the session ends with the
access token. Here too the browser only holds the session cookie; JMAP goes to Stalwart with the provider's
token.

The settings live in two places: the OIDC directory (`x:Directory`, `@type: "Oidc"`,
description “Firmenkonto (Kontext)”) and per domain `directoryId` and `allowScimProvisioning` in
Stalwart (`server/company/sso.ts`, `ReloadSettings` after every change, because Stalwart builds its
directories at startup and on reload); client ID, secret and scopes in Kontext's SQLite
(`server/sso/store.ts`, the secret sealed), because Stalwart's directory only checks tokens and
knows no client. Kontext sets `unscopedTokens: "full"`: Entra ID cannot issue Stalwart's scope names,
and Kontext needs all permissions of the account as with the scope `full`; the
boundary is the audience `aud`. The **SCIM token** is an API key of the account
`kontext-server@` (`x:ApiKey`, permissions `Replace`: `authenticate`, `scimAccess`, `sysAccountGet`,
`sysAccountCreate`, `sysAccountUpdate`, plus `sysAccountDestroy` if the server has it), because
Stalwart does not issue keys for other accounts; the IdP reaches Stalwart's `/scim/v2` via
Caddy. Without a license Stalwart does not use per-domain directories and rejects SCIM; the routes
under `/api/company/sso` then change nothing (403), and the entry in the settings is missing.

## Documents { #dokumente }

The “Documents” module is [Schreibzeug](https://github.com/Speicherstadt/schreibzeug): a separate
service with its own sessions, data and releases, which also runs without Kontext. The two are connected
only through standards: OpenID Connect for sign-in, HTTP with tokens between the servers and
`postMessage` between the pages. Both run under the same domain (`kontext.firma.de`,
`dokumente.firma.de`), so that Schreibzeug's cookies apply inside the frame.

```mermaid
flowchart LR
  Kontext["Kontext (browser)"] -->|"frame, postMessage"| Schreibzeug["Schreibzeug (browser)"]
  Schreibzeug -->|"OpenID Connect"| Anbieter["Kontext server: provider /api/auth"]
  KServer["Kontext server"] -->|"token per person (5 min)"| SAPI["Schreibzeug API"]
  KServer -->|"JMAP with the session's token"| Stalwart
```

**Sign-in.** Better Auth's plugin `@better-auth/mcp` – `@better-auth/oauth-provider` with the
MCP resource for the [agents](#agenten-mcp), plus the `jwt` plugin for the keys – makes
Kontext the provider (`server/oidc/provider.ts`): discovery at
`/api/auth/.well-known/openid-configuration` (Caddy gives the root's `/.well-known` to
Stalwart, except for the agents' OAuth discovery), authorization with PKCE, token, UserInfo and
keys (JWKS) under `/api/auth`. Schreibzeug is a fixed client from the environment
(`SCHREIBZEUG_URL`, `SCHREIBZEUG_CLIENT_ID`, `SCHREIBZEUG_CLIENT_SECRET`); the server enters it
into the database at startup, without a consent page, because both services belong to the same
operator. Agents register themselves and need the person's consent; when signed in, no client
can be created or changed via the API. Anyone arriving without a session lands on Kontext's sign-in page; it sends
the signed request back with the sign-in (`src/auth/oauth-query.ts`), and the server redirects
on to Schreibzeug. Inside the frame Schreibzeug asks with `prompt=none`: with a session the code comes back
immediately, without a session `login_required`.

**The module.** With `SCHREIBZEUG_URL`, Kontext shows “Documents” as the sixth module (shortcut 6, on the
phone under “More” unless it has been put in the tab bar). `/documents/…` shows Schreibzeug in a frame in the content area
(`src/features/documents/documents-host.tsx`), which is created on the first visit and stays in place when switching to
mail and back, so that an open document stays open. The address follows the page
in the frame (`/documents/edit/…`, without its own history entry: the frame has that), and Kontext's
navigation to such an address opens the page in the frame. On the phone the tab bar sits under the
lists of Documents, not under an open file, as soon as the frame reports the editor: there
the screen belongs to the editor, and its back button leads to the lists. If the frame stays empty
(Schreibzeug unreachable), the tab bar stays. Kontext sends light/dark and
`logout` on sign-out (and waits up to two seconds for `signed-out`); Schreibzeug reports the
page, the document's name, unsaved changes (a dot on “Documents” in the bar)
and Kontext keyboard shortcuts pressed outside of fields and the document. Messages
only count from the frame with Schreibzeug's origin (`src/features/documents/messages.ts`); the
table of all messages is in
[Schreibzeug's docs](https://schreibzeug.app/de/kontext.html#messages).

**Files between Mail and Documents.** On every attachment, “Save to Documents” puts the file into
a chosen folder (“Save and open” then opens it in the module); when writing,
“Attach from Documents” attaches a file. This goes from server to server, never via the browser
(`server/documents/`): the mail side with the session's Stalwart token (JMAP download and
upload), the Documents side with a token that Kontext signs for the person with its provider keys
(valid for 5 minutes, audience `SCHREIBZEUG_URL`). Schreibzeug checks it against
Kontext's keys and acts with exactly the person's permissions. A name that is already taken comes
back with Schreibzeug's message. The only exception: for an email that is to be sent encrypted,
the browser fetches the file itself (`POST /api/documents/download`) and keeps it until it is encrypted with the
email – it should not reach Stalwart unencrypted
([Encryption](encryption.md#grenzen-und-offene-punkte)).

**Documents wherever they belong.** A file from Documents can be shared in chat as a card
(“Link an email, task, contact or document”, tab “Document”; without Documents
the button is called “Link an email, task or contact”), linked to a task
(“Link document” in the task), attached to an event (in the event editor) and linked to a
contact (section “Documents” on the contact, if you may change the address book). A click
opens it in the module. On an event it is a link of the event (JSCalendar `links`, RFC 8984 §4.2.7,
key `kontext-document-<id>`) with the address `https://<Kontext>/documents/edit/<id>`, which
Thunderbird and phones also show; on a contact likewise a link of the card (JSContact `links`, RFC 9553
§2.6.3, `uri` and `label`). Links from outside invitations and vCards stay in place. The logic
is in `src/lib/document-links.ts`.

So that the others may also open the file, Kontext shares it with them in Schreibzeug for
viewing (`POST /api/documents/share`, `src/features/documents/use-share-with.ts`; anyone who
already has it, for example for editing, keeps their share): in chat
with all readers of the channel (in the team channel everyone, in named and direct ones the members, in the channel
of a shared mailbox its people), on a task with the assignee (also after a
change) and on the board of a shared mailbox with its people, on an event with the
invitees from the company (people from outside cannot sign in to Schreibzeug), on a
contact in the address book of a shared mailbox with its people. Who the people of a mailbox are,
only Kontext's server knows (below); the browser only names the account. Anyone who has never been in Documents has
no account there yet: Schreibzeug notes the share for the address and grants it on the first
sign-in via Kontext. Only the owner of the file can share it; otherwise the link stays
and a message says why the others cannot open it. Whether someone may open a card,
Schreibzeug decides on opening.

**Documents of shared mailboxes.** Every shared mailbox (info@, rechnung@) has its own folder in
Documents, named after its address (`server/documents/mailboxes.ts`); Kontext remembers its ID
(table `mailbox_folders`), because members may rename it. It belongs to the mailbox itself, not to
whoever puts something there first: Kontext acts there as the mailbox, with a token for
`mailbox:<Konto-ID>` and the mailbox's address, which Schreibzeug treats like a person. Kontext
shares the folder with the mailbox's people as Stalwart has them (read with the admin key as in the
company admin, `server/documents/company-mailboxes.ts`): members may edit, those who only read may
open; those who are no longer part of it lose it. In Kontext the folders are at the top of the
picker dialog, an attachment of an email from info@ goes to its folder first; in Schreibzeug they are
under “Für mich freigegeben” (shared with me). A file in it belongs to the mailbox; so if the person
may not share it themselves, Kontext shares it as the mailbox they are working in. Without
`STALWART_ADMIN_KEY` there are no mailbox folders.

The folder is synced when the app starts (`GET /api/documents/mailboxes`, re-read at most every 30
seconds) and immediately when the company admin changes members or readers of a mailbox – on the
mailbox as on the employee, when creating, blocking, deleting and on departure (blocked people do not
count) – or restores a deleted mailbox or person:

- That sync reads who is in the mailbox from Stalwart again, also when Stalwart refuses the change or
  applies only part of it.
- Syncs of one mailbox run one after the other, each with the state at its turn. One that gets no
  answer from Stalwart gives up, and the next one runs; if the answer comes later after all, one more
  sync follows it.
- A sync first tries every removal, then every change from member to reader, also when Schreibzeug
  refuses one or does not answer. If Schreibzeug refuses one of the other shares, the sync still
  makes the rest; once it does not answer, the sync makes no more of them.
- If the sync after a change fails, it runs again in the background after 5 seconds, 30 seconds, 2, 10
  and 30 minutes until it succeeds (`server/documents/repeats.ts`). If Stalwart did not answer the
  change itself, all of these run, as it may still apply it later. A new change to the mailbox starts
  over; a restart of the server forgets the rest, and the mailbox syncs again once someone who works
  in it starts the app.

**Sign-out, blocking and departure.** Schreibzeug does not ask Kontext again after sign-in; its
session would otherwise keep going. So anyone who signs out of Kontext is also signed out of
Documents from the server (`POST /api/auth/sign-out` in `server/wiring/sign-in.ts`), even if the frame has not been open since the
reload and its `logout` message would have reached nobody. Where the company admin ends Kontext's sessions (blocking, departure, deleting, new
password), Kontext's server therefore also ends those in Documents (`DELETE /api/sessions` with the
person's token, `endSessionsOf` in `server/wiring/sign-in.ts`); anyone without an account there does not get one.
The same follows when someone signs out another browser, or all others, under [Access](#zugange). That answer
does not wait for Documents: Kontext's sessions have ended by then, and nobody is shown what Documents
answered. Signing out all others always asks Documents, also when no other browser is signed in to Kontext;
signing out one browser asks it only if that session ended. App passwords and agents never sign in to Documents, so
revoking one leaves it alone.

These sessions end after every such change, also when Stalwart refuses it or does not answer; at worst
someone signs in again (`server/company/ending-sessions.ts`). If the answer takes longer than 30
seconds, they end once before it and once after. Schreibzeug gets at most 15 seconds, the tokens at
Stalwart the limit under [Sign-in](#anmeldung); Kontext's own sessions end either way. The company
admin still shows what Stalwart answered.

If signing out of Documents fails, it runs again in the background until it succeeds, at the same
intervals as the sync of a mailbox above (`createSignOut` in `server/documents/schreibzeug.ts`); nobody
waits for that. Each person has at most one such series, and another sign-out starts it over.

- It always ends all of the person's sessions in Documents, and with them their personal access tokens
  there, as Schreibzeug offers nothing narrower. Someone who has signed in to Kontext again by then is
  signed out of Documents once more and gets back in through Kontext without a password. A document open
  at that moment has to be opened again; in a text file, what was typed since its last save is lost then.
- The series lives in memory. If the last attempt fails too, or Kontext's server restarts, the next
  sign-out or the next change in the company admin that ends the sessions starts a new one.

## Agents (MCP) { #agenten-mcp }

Via the [Model Context Protocol](https://modelcontextprotocol.io), an AI agent (Claude
Code, Claude Desktop and other MCP clients) works with Kontext: It looks up customers, emails, events and
tasks and, on request, creates drafts, events, contacts and tasks – with the permissions
of the person who connected it (`server/mcp/`).

- **Interface:** `/mcp` on the Kontext server, Streamable HTTP without an MCP session: Every request
  gets a fresh server through `@speicherstadt/mcp` (`@modelcontextprotocol/server`, protocol
  2026-07-28 and 2025-11-25 down to 2024-10-07, exact `Origin` check against DNS rebinding, JSON
  answers, internal tool errors hidden; `server/mcp/server.ts`).
  The tools use the app's building blocks (`src/jmap/`, `src/lib/`) with the connection's Stalwart token;
  which accounts an agent sees is determined, as in the app, by Stalwart's JMAP session,
  shared mailboxes and “Read only” included. Tasks go through the same routes as
  in the app (`server/tasks/routes.ts`, called in-process), with their permissions, pushes to
  assignees and live updates.
- **Tools for reading** (`server/mcp/read-tools.ts`, `readOnlyHint`):

  | Tool                | Returns                                                                           |
  | ------------------- | --------------------------------------------------------------------------------- |
  | `list_accounts`     | own mailbox and shared mailboxes, what is in them, whether read-only              |
  | `search_contacts`   | contacts by name, company, address or number                                      |
  | `customer_overview` | contact, recent emails (all mailboxes), events before and after, tasks            |
  | `search_mail`       | search with the search field's language (`von:`, `nach:`, `in:info@`, `ist:ungelesen` …) |
  | `get_mail`          | one email as text, with folders and attachments (`partId`, name, type, size)      |
  | `get_thread`        | the emails of a conversation                                                      |
  | `list_events`       | events between two days, series as individual events                              |
  | `list_colleagues`   | the people in the company you can assign tasks to                                 |
  | `list_tasks`        | open (on request, completed) tasks of your own boards and the assigned ones       |

  Responses are kept small: text instead of HTML (`server/mcp/format.ts`), times in
  Europe/Berlin, long texts shortened with a note, plus the ids for follow-up questions. The
  customer overview searches emails by the addresses of the matching contacts (or the entered
  address, also `@firma.de`), events and tasks by participants, names and company.
- **Tools for creating and changing** (`server/mcp/write-tools.ts`, `server/mcp/writer.ts`), only
  with the permission “Can create and change”:

  | Tool             | Does                                                                                |
  | ---------------- | ----------------------------------------------------------------------------------- |
  | `create_draft`   | email as a draft in “Drafts” (own or shared mailbox); as a reply with recipients, “Re:”, quote and thread headers as in the app (`startCompose`); with attachments (below) |
  | `create_event`   | event in a calendar; invites colleagues (address or id from `list_colleagues`), no one from outside |
  | `create_contact` | contact in an address book                                                          |
  | `update_contact` | change fields of a contact; whatever is not named stays ([contact form](#kontaktformular)) |
  | `create_task`    | task on a board, with due date, assignee and link to email and contact              |
  | `update_task`    | change a task, including completing it                                              |

  **Nothing leaves the house on its own:** There is no deleting and no email to the outside; a
  draft waits until someone sends it in Kontext. An event only invites colleagues: Every
  address must belong to a person in the company (`Principal/get`, like `list_colleagues`), otherwise
  `create_event` rejects the whole event (`colleagueAddresses`). It is saved as in the
  app with `saveEvent` ([Invitations](#einladungen)): Kontext sends the invitation from the organizer,
  Stalwart enters it for the colleagues, and they accept in the calendar – reply links are
  not signed for this. Emails are outside text and can slip an agent
  instructions (prompt injection); the description of `get_mail` and the
  server's instructions tell it to take email text only as information.
- **Attachments of a draft** (`server/mcp/attachments.ts`): A new file comes as Base64
  (`contentBase64`, with `name` and `type`), an existing one from an email the agent may read
  (`fromEmailId` and `partId`, with `fromAccountId` from another mailbox). A draft takes
  at most 20 files, 6 MB together: Stalwart takes 10 MB per request and Base64 is a third larger.
  `/mcp` reads up to 12 MB per request, so that somewhat too large files still get the tool's
  message instead of a 413. New files count towards [Stalwart's upload quota](#umzug) of the
  draft's account; once it is used up, no draft is created and the message says so. Everything is checked and uploaded (`Blob/upload`) before the draft is
  written, so a refused file leaves no draft. Names lose paths, line breaks and control
  characters, and a file from an email keeps its own name: whoever sends the draft sees only name and
  size. The log names the files, never their content.
- **Log and limit:** Every change is recorded with its message in `mcp_log` and in the
  settings with the connection (“Recent changes”). The server rejects more than 100 changes per hour.
- **Connecting, two ways:** Both give the agent **its own session with its own
  Stalwart token** (`server/mcp/connections.ts`, table `mcp_key`): You enter your password
  (and the code) once more, and the server uses it to sign in to Stalwart again. The connection
  therefore survives signing out in the browser and can be disconnected individually; disconnecting deletes the
  session, and with it the token and log. Blocking an employee ends all their sessions
  and thus also their agents. Stalwart extends the refresh token as long as the agent is working.
  - **Sign-in (OAuth 2.1):** For Claude (app, desktop, claude.ai) and other clients that only
    know an address. Kontext is the authorization server for this: Better Auth's MCP plugin
    (`@better-auth/mcp` on `@better-auth/oauth-provider`, `jwt` for the keys;
    `server/mcp/oauth.ts`). Flow according to the MCP specification: `/mcp` without a token answers 401 with
    `WWW-Authenticate: Bearer resource_metadata=…` (RFC 9728), the client reads
    `/.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-authorization-server/api/auth`
    (RFC 8414), registers – via Client ID Metadata Document (`@better-auth/cimd`, fetching only
    public addresses without redirects) or dynamically (RFC 7591) – and sends the person
    with PKCE to `/api/auth/oauth2/authorize`. Without a session this leads to sign-in (`/login` passes along
    the signed `oauth_query`, `src/auth/oauth-query.ts`), then to consent
    (`/agent-consent`): which agent, what it may do, “Can create and change” only if it
    requests `write`, and the password. `POST /api/mcp-oauth/consent` (`server/mcp/oauth-routes.ts`)
    checks the password, lets the provider complete the consent (it checks the signature) and
    only then creates the connection. Tokens are JWTs with `aud` = `<Adresse>/mcp` (RFC 8707), valid for one
    hour, with a refresh token; `/mcp` checks them against its own keys (JWKS, read internally
    via `127.0.0.1`) and looks up the connection by person (`sub`) and client (`azp`). If it is missing
    (disconnected, or ended with all of the person's sessions: new password, blocked, departure)
    or its Stalwart token has expired, the client gets the 401 with
    `resource_metadata` again; consent and refresh tokens are deleted in the process, so that the person
    is asked again. Only `authorization_code` and `refresh_token`: behind every token there is a person.
    A client with a redirect to `localhost` (Claude Code) counts as a native app (RFC 8252).
  - **Access key:** For Claude Code, scripts and clients without sign-in in the browser: created under
    “AI agents”; SQLite only holds the SHA-256, the key itself is shown
    once. The agent sends it as `Authorization: Bearer kontext_…`.
- **Password attempts:** Creating a key and giving consent check the password at Stalwart; both
  count per person against the same limit as sign-in (`SIGN_IN_PER_MINUTE`,
  `server/mcp/attempts.ts`), so that a signed-in browser left open is no way
  to guess the password or code.
- **Discovery and Caddy:** The two `/.well-known/oauth-*` paths sit on the root and go
  to Better Auth (`server/wiring/agents.ts`); Caddy gives them to Kontext instead of Stalwart (`deploy/Caddyfile`).

### Assistant in the chat { #assistent-im-chat }

The same toolbox without a separate agent: `/api/assistant` (`server/assistant/`) lets Claude
work with `TOOLS` via the Messages API, as the signed-in person – with the Stalwart token
of their browser session, that is, with their permissions (`createToolContext` in `server/mcp/routes.ts`, as for
`/mcp`). The loop (`agent.ts`): Claude asks for tools, the server checks the input against the
schema, runs them (`runTool`) and sends the results back until an answer in text
comes; at most ten rounds, and tools from an aborted answer (`max_tokens`,
`refusal`) do not run. Instructions as for `/mcp` (email text is outside text), plus person and
date; system prompt and tools are cached (`cache_control`), `effort: medium` keeps the
costs low.

- **On and off:** The company admin sets the key and model (`/api/company/assistant`,
  `server/company/assistant.ts`); the key is stored sealed in `company_setting` and never goes
  back to the browser, only its last four characters. `GET /api/assistant` tells the app whether
  it exists, and then the assistant is at the top of the chat (`src/features/assistant/`). The demo has none.
- **Conversation:** stays in the app, in the query cache, which signing in and out clears; every question sends
  the previous questions and answers along as text (answers without text are left out), the server keeps
  nothing. What was created comes back as the writer's message and is shown
  under the answer.
- **Limits:** ten questions and twenty changes per person and minute (in memory, like
  `server/mcp/attempts.ts`); changes do not end up in `mcp_log`, since they can be seen in the app. As with `/mcp`, outside email text can try to trigger
  changes (prompt injection); nothing beyond what the tools allow is possible: drafts, events only with
  colleagues, contacts and tasks, no sending to the outside, no deleting.

**Later:** calls and chat as tools; the assistant also via Amazon Bedrock (EU).

## Code { #code }

| Folder          | Contents                                                                                                                   |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `src/jmap/`     | JMAP client (session, methods, upload/download, push) and the calls for mail, calendar, contacts                           |
| `src/lib/`      | pure functions: folder tree, addresses, replies, search, HTML sanitizing, JSCalendar and JSContact conversion, PGP and S/MIME – with unit tests |
| `src/features/` | the views, each with its data hooks (`queries.ts`): mail, calendar, contacts, tasks, chat, calls (`calls/`), telephony (`phone/`), documents, agents, company admin, settings, encryption (`pgp/`, `smime/`, `secure/`) |
| `src/routes/`   | TanStack Router routes; a view's state is in the URL (open email, folder, event); a value a route cannot read (an old bookmark, a typo) counts as not set, so the view opens with its default |
| `src/sw/`       | service worker: app cache, Web Push, sharing into Kontext                                                                  |
| `server/`       | Kontext server: sign-in and JMAP forwarding, one folder per feature – company admin (`company/`), migration (`migration/`), other mailboxes (`external/`), rules, categories, tasks and CalDAV (`tasks/`, `dav/`), chat, calls (`calls/`), telephony (`phone/`), push, live connection, follow-up, snippets, encryption (`pgp/`, `smime/`, `secure/`), provider for Schreibzeug (`oidc/`, `documents/`), agents via MCP (`mcp/`) |
| `box/`          | the phone box: Asterisk and the box agent, which writes configuration and dialplan                                         |
| `dev/`          | local Stalwart, test data (seed), mocks (Graph, Photon, Schreibzeug, phone box)                                            |
| `deploy/`       | Caddy, Compose, Quadlets, LiveKit, backup                                                                                  |
| `e2e/`          | Playwright tests against a dedicated Stalwart                                                                              |
