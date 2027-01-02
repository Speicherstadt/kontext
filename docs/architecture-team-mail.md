---
title: "Assigning mails, notes and open mails"
description: >-
  How a team works on shared mail in Kontext: assigning mails, internal notes and finding mails that
  have been open for too long.
---

# Working on mail as a team

Who takes care of a mail: assigning, internal notes and mails that stay open too long.

## Assigning mails { #mails-zuweisen }

In a shared mailbox, “Assign” gives a mail to a person and checks it off as done.
This is stored on the mail itself, as shared **JMAP Object Metadata**
(draft-ietf-jmap-metadata, new in Stalwart 1.0): under Kontext's namespace
`kontext.firsttris.github.io` are `assignee` (the person's principal id, in Stalwart also
their account id) and `state: "done"`. Stalwart requires a vendor name in domain form for custom
namespaces (`crates/types/src/metadata/registry.rs`); it only patches into a namespace once
it exists, which is why Kontext always writes the whole one (`src/lib/assignment.ts`).

All members see the value (Email/get with `metadata/kontext.firsttris.github.io`), and `Email/changes` reports
it like any change, so it reaches the other windows via push. Stalwart evaluates the filters itself
(`crates/jmap/src/email/query/filter.rs`, `crates/jmap/src/api/metadata/query.rs`): “Assigned to me” is
`metadataTextEquals` on `assignee` with your own id and not done, “Open” is everything not done. The assignment
lives with the mail, so also in the backup and when the mailbox is migrated; Kontext needs no table of its own
for it.

In your own mailbox there is neither menu nor filter, and in one shared with you as a deputy or handed over no menu. Resurfaced mails are not pinned to the top in “Assigned to
me” and “Open”, since they belong to someone. Only those whose folder gives them `maySetMetadata` may write the
assignment; “Read only” does not give it, which is why the menu is missing there.

Archiving ticks off the open mails assigned to whoever archives them (`finishedByArchiving` in
`src/lib/assignment.ts`), in the same `Email/set` as the move, so both happen or neither.

- Mails assigned to colleagues stay open; deleting a mail or marking it as spam leaves its assignment as it is.
- Moving a mail into the Archive folder by “Move to …” or by dragging counts as archiving.
- Archiving it while making a task from it does not tick it off (`keepAssigned`): the work is still to be done.
- Stalwart wants `maySetMetadata` in every folder involved and otherwise refuses the move as well
  (`crates/jmap/src/email/set/update.rs`), so without it Kontext only archives the mail.
- “Undo” opens the assignment again, unless someone changed it since.

The menu offers only the members of the mailbox, plus whoever currently has the mail. JMAP does not name
the members of a group (the principal has none, `crates/jmap-proto/src/object/principal.rs`),
so the Kontext server reads them with its Stalwart key: `GET /api/company/mailbox-members`
gives every signed-in user the members of the mailboxes they are a member of themselves, without
disabled accounts (`server/company/mailbox-members.ts`). If the response is missing, e.g. without company admin, the
menu offers all people in the company.

## Internal notes { #interne-notizen }

Internal notes are stored like the [assignment](#mails-zuweisen), as shared JMAP Object Metadata on the mail
(`src/lib/mail-notes.ts`): author (principal id), time, time of the last change, text. The following was tried on
Stalwart 1.3.2:

- **One namespace per note** (`<id>.notes.kontext.firsttris.github.io`). A namespace can only be patched once it
  exists, so with one for all notes the first two written at the same moment overwrote each other, although
  Stalwart had confirmed both (8 of 20 attempts). With one namespace each, no confirmed note was lost,
  and an assignment and a note do not touch each other.

  Of several writes to the same mail at the same moment
  Stalwart turns some away (`forbidden`, “Another process modified this message”); Kontext repeats those
  (`src/jmap/mail-notes.ts`). As JMAP has no wildcard for namespaces, the app asks for all shared metadata of a mail.
- **Limits:** 8 KiB per namespace, 128 namespaces and 64 KiB per mail. Kontext allows 2,000 characters per note, so
  about 15 of the longest or well over 100 short ones fit; beyond that Stalwart refuses and the app says so.
- **Moving and copying:** within the mailbox the notes stay on the mail. `Email/copy` into another account takes the
  shared metadata along, so notes and assignment go with a mail moved from info@ to rechnung@ or into your own mailbox,
  where they can still be read. They are also in the backup.
- **Into a mailbox shared with you** (deputy, handover) Stalwart 1.4.0 copies them only where the folder gives you
  `maySetMetadata` (`crates/jmap/src/email/copy.rs`), and the original is deleted after the copy.
    - “Edit” and the handover grant the right; “View”, shares made with Kontext 0.2.4 or earlier and some from other
      programs do not.
    - “Move to …” and dragging therefore go through `src/features/mail/move-mails.ts`: for another mailbox it asks the
      server for the right and the mails' metadata (`src/jmap/move-loss.ts`) and names what would be lost before it moves.
    - Moving by IMAP loses them there without a question.
- **Export:** the file of a mail (`.eml`, mbox, IMAP, forwarding as an attachment) does not contain metadata.
  Replying, forwarding and printing build on the mail's text and headers only, and the tools for AI agents
  hand on neither the assignment nor notes (`server/mcp/format.ts`).
- **Search:** the full text index does not contain metadata, and Stalwart offers only exact comparison for it
  (`metadataText` is “unsupported”).

**Who wrote it** is what the app stored, not something Stalwart vouches for: it does not record who set a metadata
value, and everyone who may write in the mailbox may write all of it. Kontext offers changing and deleting only for
your own notes, but a member with another JMAP program could change a note or write one under a colleague's name.

So a note is
as trustworthy as the members of the mailbox, and no proof of who said what. Notes are shown as
text only, never as HTML. Writing needs `maySetMetadata` in every folder of the mail, as for the assignment.

## Mails open for too long { #offene-mails }

The period per mailbox is a company setting (`openDeadlines` in `company_setting`); every signed-in user
reads it with `GET /api/company/open-deadlines`, only the company admin changes it, and the audit log names the change.

Which mails are overdue is decided in one place for the app's mark and the server's reminder: `src/lib/open-deadline.ts`
turns “N working days ago” (Europe/Berlin, Monday to Friday, from eight) into a point in time, and
`overdueIn` in `src/lib/overdue.ts` takes the inbox mails of a conversation that arrived before it, unless they
or a later mail of the conversation were answered (`$answered`, or a mail in Sent) or done.

A mail with `List-Id`,
`List-Unsubscribe`, `Precedence: bulk`, `list`, `junk` or `auto_reply`, or `Auto-Submitted` other than `no` does not count.
So a web form that marks its mails as automatic does not count either.

`server/overdue/reminder.ts` looks every five minutes. Like [Snoozed](architecture-mail-followup.md#wiedervorlage) it reads with the
sign-in session of a member, not with the server's key, and it tells only people whose own session shows that they are
a member right now. The person in charge who is signed out or has lost the mailbox is therefore not
told, and nobody else is told in their place.

- **Once per mail:** instead of a list of mails told of, the server keeps one point in time per mailbox
  (`openDeadlinesTold`): every open mail that arrived before it has been told of. That limit only moves forward, so each
  run asks for what lies between the last and the new one. It survives a restart, and a new mail id after merged
  conversations does not matter.

  The new point in time is saved before the notifications go out: if the server stops in between, one is missing,
  but none comes twice. If nobody is signed in or Stalwart does not answer, it does not move, and the next run
  catches up. A mail that gets into the inbox later with an older date (moved, imported, back from Snoozed), is
  reopened or is given to someone else later only has the mark.
- **Load:** before eight and on weekends the limit does not move and nothing is asked. Otherwise a run asks for the few
  mails of the last minutes. One run reads at most the newest 500; with more, the notification says “at least”. Measured on
  Stalwart 1.3.2 with 5,000 mails in the inbox: 14 requests and about 25 ms for the first run,
  2 requests and about 1 ms for the ones after it.
