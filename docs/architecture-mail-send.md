---
title: "Undo send, send later and snippets"
description: >-
  How Kontext sends mail: undo send, send later with the Scheduled folder, and text snippets for new
  mails and replies.
---

# Sending mail

Undo send, send later with the Scheduled folder, and snippets.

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
  reports `undoStatus: "final"` right away. Kontext then reads the `deliveryStatus`.

  If no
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
  without Trash.

  At its send time the server puts such a mail among the drafts and the copy into Trash, not
  into Sent: `release` in `server/scheduled/scheduled.ts` tells `final` from `canceled`. Stalwart forgets
  submissions three days after the send time (`expungeSubmissionsAfter`,
  `crates/email/src/message/delete.rs`); if no one is signed in until then, such a mail or copy counts
  as sent.

#### Time, deleting and other actions { #geplant-zeit-loeschen }

- **Merged conversation:** if Stalwart merges the conversation with another after scheduling, the mail gets a
  new id, while the submission and the stored time keep the old one.
    - In Stalwart an id is made of the conversation and the mail (`crates/types/src/id.rs` in 1.3.2), and only
      the mail's part lasts, so server and app compare that part, always within one account
      (`src/lib/mail-id.ts`); ids of any other form count only as a whole.
    - If the server does not find the mail under the stored id, it looks for it in Scheduled (`findMerged` in
      `server/merged-mail.ts`); if that fails, it keeps the time and tries again.
    - “Unsend” and deleting then need a second call to move the mail; if the tab closes before it, the server
      puts the mail among the drafts at the send time. After deleting, your own copy goes to Trash only then,
      too.
- **Time:** `GET /api/scheduled` gives it to everyone who can see the Scheduled folder, including deputies
  and read-only access. “Unsend” is only offered to members, as Stalwart shows only them the submission;
  the notice in the mail tells the others why. If Kontext does not deliver the times, members see
  those of the submissions.
- **Deleting** stops the sending and moves the mail to Trash in the same call (`stopSending` in
  `src/jmap/scheduled.ts`), and “Undo” then brings the mail back as a draft and says so. If the sending cannot be stopped, or the mail is
  already out, it stays.

  Archive, move, spam and snooze are not offered in Scheduled: the mail would go out
  from another folder without showing it. `src/mail-core/scheduled-mails.ts` asks the server where the
  mails lie before the app moves, snoozes or deletes them, as a scheduled reply can also be opened from the inbox's
  conversation.
- **One by one:** each mail is a row of its own and the toolbar applies to that mail only, also when
  the list is grouped into conversations, as two mails of one conversation go out at their own times.
- **Your own copy** (“Keep sent mails”: `both`) waits in your own Scheduled.
    - It cannot be deleted there, as that would not stop the mail.
    - Whoever deletes the original or takes it back removes their own copy with it.
    - A colleague's copy stays until the send time; then the server looks at the original's submission
      (`copyOrigin` in `src/lib/copy-mark.ts`) and moves the copy to Trash if it never went out.
    - People with read-only access can set keywords, too, so the mark only counts for a mail without a submission
      of its own.
- **Folder name:** if there already is a folder called “Geplant”, Kontext names its own “Geplant
  (Kontext)”; the app shows it by its role either way.
- **Other programs** show the folder but not the time. Moving or deleting the mail there does not stop
  it: the submission is separate from the mail, so it still goes out (tested with Stalwart 1.3.2 over
  IMAP and JMAP).

## Snippets { #textbausteine }

Canned replies are stored in Kontext's SQLite (`snippets`, `server/snippets/`), per account: your own only for
yourself, those of a shared mailbox for everyone who works in it – anyone who may do more than read the
mailbox may create and edit them, and the others see it [without a
reload](architecture-calls.md#geteilte-daten).

- They are managed under Settings → Snippets; in the compose window, “Insert snippet” (at the end of the
  formatting bar) offers your own and those of the sending mailbox.
- The text goes in at the cursor. `src/lib/snippet-fill.ts` (pure, with tests) fills the placeholders:
  `{Vorname}` and `{Name}` from the first recipient, `{Datum}` (today, `dateStyle: "medium"` in `LOCALE`) and
  `{Absender}` (your own name as it appears in From) – for these four the case does not matter.
- Every other `{Wort}` (a letter first, up to 40 characters, spaces allowed) is a field of its own:
  `snippetFields` lists them, and “Fill in the snippet” asks for all of them at once.
- The snippet's HTML is filled first (`textToHtml`), and the values are escaped in the process – so paragraphs
  and links stay, and a `<` in an answer is text. Unanswered fields stay as they are.
- The dialog only opens once the menu is closed: otherwise the menu's focus trap would pull focus back out of
  the first field.
