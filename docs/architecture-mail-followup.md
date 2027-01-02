---
title: "Snooze, receipts and unsubscribe"
description: >-
  How Kontext snoozes mails, reminds you when no reply came, asks for delivery and read receipts and
  unsubscribes from newsletters.
---

# Snooze, receipts and unsubscribe

What happens with a mail later: snooze and reminders without a reply, delivery and read receipts, unsubscribing.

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
  only the time changes ([shared data](architecture-calls.md#geteilte-daten)). The time is saved
  first, then the mail is moved; a time without a mail in the folder expires.
- **Back:** every minute the server brings back what is due (`waker.ts`), with the token of the newest session
  of whoever snoozed the mail – if they are signed out, with that of a colleague who may write to the mailbox.
    - The mail comes back unread to the inbox, with the keyword `kontext.resurfaced`, and the person who
      snoozed it gets a notification – if it came back via a colleague's session, without sender and subject
      (they might have lost access to the mailbox in the meantime). No background job uses expired sessions.
    - If someone has moved the mail elsewhere in the meantime, it stays where it is, and its time is
      forgotten.
    - An error or a missing answer from Stalwart is not taken for that: the time stays, and the server tries
      again a minute later.

### Deputies, conversations and bulk actions { #wiedervorlage-vertretung }

- **Who can tell that a mail is gone:** Stalwart shows a [deputy](architecture-calendar-sharing.md#vertretung) only the folders shared
  with them and answers for a mail in any other as if it did not exist.
    - Snoozed may be one of these: earlier versions created it without shares, and shares can be taken back
      per folder.
    - So a mail that is not found is forgotten only with a session that is sure of it (`Sees` in
      `server/snooze/snooze.ts`): that of the owner or a member of the shared mailbox, who see everything,
      even if Snoozed no longer exists, or one that may read Snoozed.
    - Any other, and one that fails (a deputy who may only read), leaves the mail to the next session; if none
      is left, the time stays and the server tries again a minute later.
    - As such mails can wait for weeks and are always first in line, a run asks each session only once which
      accounts it sees, and does not log that the right session is missing.
- **Merged conversation:** if Stalwart merges the conversation with another, the mail gets a new id, as
  [described for scheduled mails](architecture-mail-send.md#geplant-zeit-loeschen), while the time is stored under
  the old one.
    - The server then looks for the mail in Snoozed by the part of the id that lasts and brings it back under the new
      id, which the notification links to as well.
    - The list and the open mail find the time the same way.
    - A new time and “Bring back now” replace or remove the old entry (`server/snooze/store.ts`).
- **Several at once:** the bar above selected mails offers the alarm clock if every mail is in a
  folder it may leave (not drafts, Scheduled, Sent or a read-only folder; `snoozeTargets` in
  `src/lib/selection.ts`) – otherwise not at all, rather than snoozing only some.

  One call per
  account and folder, each mail into the snooze folder of its account; one “Undo” brings all of
  them back. If one account fails, the other accounts' mails come back right away (all or nothing),
  and the message names the error. In “All inboxes”, mails are distinguished by account and ID:
  Stalwart counts IDs per account.
- **Resurfaced:** the inbox shows such mails at the top in a group of their own as long as they
  are unread – by date they would be far down. Once read, Kontext removes the keyword again, and the
  mail sits in its place. For this, “All inboxes” queries each inbox separately (`resurfacedFilter`,
  `pinResurfaced` in `src/lib/inboxes.ts`) and shows the mails of all accounts together at the top.

### No reply { #erinnern-ohne-antwort }

“Remind me if there’s no reply” in the compose window is a snooze for a sent mail (`no_reply` in `snoozes`,
`server/snooze/follow-up.ts`). After sending, Kontext stores the time for the mail in Sent; the mail itself
stays there. When it is due, the server looks at the mail's conversation (`Thread/get`, RFC 8621 §3).

- **The answer** is a mail that names the sent one's Message-ID in `In-Reply-To` or `References`, does not come
  from the sender's address, is no draft and has no `Auto-Submitted` other than `no` (RFC 3834 §5: an
  out-of-office reply names the Message-ID too). Then the reminder expires.
- **Why the conversation:** Stalwart only puts mails with a shared Message-ID and the same subject into one
  (`find_thread_id` in `crates/email/src/message/ingest.rs`), so an answer that keeps the subject is in it; an
  `Email/query` with a `header` filter would leave the matching to the server.
- **Without an answer** the mail gets the inbox as a second folder, unread and with `kontext.resurfaced`, and a
  notification as above.
- **Taken back** or moved out of Sent: nothing happens. While it still waits in Scheduled, the server tries
  again. A deputy's session has to see both Sent and Scheduled before a mail it does not find counts as gone.
- **Merged conversation:** the server looks for the mail only among those that arrived within an hour of
  storing the reminder, as Sent can be very large: the app stores the reminder right after creating the mail,
  also for a scheduled one, and neither filing nor merging changes `receivedAt`.
- **Not offered:** a reminder before a scheduled send time is refused; through another mailbox (Gmail, GMX, …)
  there is none, as Kontext does not learn which mail in Sent it became; nor with a shared mailbox's address
  that goes out through the own account (`groupViaOwn`), as the answer lands in the shared mailbox
  (`followUpRefused` in `composer-send.ts`).

## Delivery receipt { #zustellbestatigung }

A delivery status notification (DSN) comes from the mail server, not from the recipient (`src/lib/envelope.ts`,
`src/lib/dsn.ts`, `src/jmap/delivery-reports.ts`, `src/features/mail/delivery-reports.tsx`):

- **Requesting:** With the toggle in “New mail”, the `EmailSubmission` gets its own
  `envelope` (RFC 8621 §7): every recipient from To, Cc and Bcc with `NOTIFY=SUCCESS,FAILURE`,
  `mailFrom` with `RET=HDRS` (the report returns only the headers) and `ENVID` (RFC 3461).
  The mail gets its `Message-ID` from Kontext; its local part is the `ENVID`. Combined with
  “Undo” or “Schedule send”, `HOLDFOR`/`HOLDUNTIL` sits alongside.
- **Stalwart** accepts the parameters and passes them to its SMTP session (`envelope.rs` and `queue.rs` in
  `crates/jmap/src/submission/set/`); the queue writes the report (`crates/smtp/src/queue/dsn.rs`) – also for
  delivery within its own server, with `Original-Envelope-Id` and the mail's headers as `message/rfc822`.
  `dsnBlobIds` of the `EmailSubmission` stays empty; Kontext therefore looks for the reports among the mails.
- **Seeing:** Whether a sent mail requested a report is in its `EmailSubmission` (`EmailSubmission/query` with
  `emailIds`).
    - The search looks for mails from the time of sending with its subject (Stalwart indexes the returned
      headers, not the status part), in pages of 50 up to 1000 mails – a failure report can come days later,
      after many mails with the same words; what is kept is whatever is a `multipart/report;
      report-type=delivery-status` and whose `Original-Envelope-Id` matches.
    - A report itself shows its `message/delivery-status` part (RFC 3464) in readable form at the top: per
      recipient delivered, not delivered, delayed or relayed without confirmation, the time and the
      `Diagnostic-Code`; the part no longer appears among the attachments.
- **Limits:** Whether a foreign server sends a report is up to it; if it cannot do DSN,
  the last server that can reports “relayed without confirmation” (`relayed`).
  Encrypted and signed mails (which Kontext builds itself and sends via `Email/import`)
  do not request a report. A mail without a subject looks for its report among the first 50 mails
  after sending.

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
- **Seeing:** A sent mail with the request shows “Read by … · time”.
    - A receipt names the mail in `In-Reply-To`/`References` – or, with some programs, only in the
      `Original-Message-ID` field of its report part (RFC 8098 §3.2.5), often under a different subject
      (“Read: …”, “Gelesen: …”, “Zur Kenntnis genommen”).
    - Stalwart indexes neither these headers nor the report part (`crates/email/src/message/index/search.rs`:
      `Headers` only when specifically turned on).
    - So the search looks, from the time of sending, for mails **from one of the recipients or with the
      subject** (up to 20 recipients, in pages up to 500 hits, like the delivery reports via
      `src/jmap/search-pages.ts`); what is kept is whatever is a receipt (`Content-Type`) and names this mail.
    - If the headers do not name it, Kontext reads the reports in a batch via `MDN/parse`.
- **Filing quietly:** Incoming receipts for your own sent mails belong with the sent mail, not in the inbox.
    - For every mailbox you may remove mails from (your own and shared ones), the app checks on every change
      for unread receipts from the last 14 days in the inbox (`QuietReceipts`, `receiptsToFile`; the newest
      100 first, so that other unread mails do not hide new receipts), reads their report part and compares
      with the newest 200 sent mails to their senders.
    - Only a receipt that names a mail in “Sent” that itself asked for a receipt moves, marked read, to the
      archive (created as when archiving, if there is none yet).
    - Everything else – a mail that merely looks like a receipt, one for an unknown mail – stays where it is.
    - This happens in the open app, not on the server: Sieve could only go by appearance and could not check a
      sent mail.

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
