---
description: >-
  How Kontext builds shared and combined mailboxes, assigned mails, rules, categories and search on top of Stalwart and JMAP.
---

# Mailboxes, rules and search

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
only” shares all existing folders of the mailbox (not folders created later, except [Scheduled](architecture-mail.md#geplant) and
Snoozed, which Kontext creates with the shares of Sent and of the inbox, `src/jmap/role-folder.ts`).

Stalwart also lists the addresses of the groups you are a member of as identities of your
own account. Kontext nevertheless sends a mail written as info@ in your own mailbox
through the group's account (`src/lib/send-route.ts`): `EmailSubmission/set` reads
identity and mail from the request's account, and `onSuccessUpdateEmail` becomes an
`Email/set` in the same account (`crates/jmap/src/submission/set.rs`) – only a submission in info@,
with its identity, reaches info@'s Drafts and Sent.

Members are allowed to do that
(`assert_is_member` in `crates/jmap/src/api/request.rs`). Uploaded files come along, because
Stalwart checks access to a blob against the signed-in user, not the account
(`crates/jmap/src/blob/download.rs`). A draft cannot move between accounts: if the
sender changes, the next save writes it in the new account and then deletes the old one
(`src/features/mail/draft-place.ts`). If the group's account returns no identities or lacks
Drafts or Sent, the mail stays in your own account.

“Keep sent mails” (`src/lib/sent-copy.ts`) is kept by the Kontext server per group in `company_setting` (key
`sentCopies`, only when different from the default `group`); every signed-in user reads it via
`GET /api/company/sent-copies`, the company admin sets it with `PATCH /api/company/mailboxes/:id` (`sentCopy`).

- **`sender`:** a mail from your own mailbox goes through your own account and its identity – the sender name is
  then that of the identity, because “Person (Mailbox)” belongs to mails that sit in the mailbox's Sent. In the
  shared mailbox itself it stays with the group's account: whoever writes there is deliberately working in the
  mailbox.
- **`both`:** the app copies the mail right after submission with `Email/copy` (RFC 8621 §4.7,
  `crates/jmap/src/email/copy.rs`) into your own Sent folder, marked read and with a hidden keyword that points
  to the mail in the mailbox (`src/jmap/sent-copy.ts`).
    - Immediately rather than at actual sending, because a held-back mail (“Undo”, “Schedule send”) already
      sits in the mailbox's Sent or Scheduled and the app need not still be open hours later.
    - If you take it back, `take-back.ts` deletes the copy via this keyword, which Stalwart answers
      immediately from its cache (a search for the Message-ID waits for the search index).
    - If the copy fails, the mail is still sent; the app just says so.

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

The composer and the reply button take [who “I” am](mail-security.md#own-addresses) for `replyRecipients`
(`src/lib/addresses.ts`) from `useReplyAddresses` (`src/mail-core/reply-addresses.ts`). The composer
fills an answer only once the mailboxes, their identities, the own folders and the other mailboxes are loaded
or failed (`ready`).

Kontext reads which own address a mail went to from To and Cc; if none is there, from
`Delivered-To`, which Stalwart sets on delivery (`crates/email/src/message/ingest.rs`,
`addDeliveredToHeader`, on by default). An alias stays there as it is; Stalwart resolves a plus address
beforehand to the address before the plus (`rcpt_resolve` in `crates/common/src/network/mta.rs`); in To
and Cc Kontext cuts off the suffix itself (RFC 5233).

For this the list also loads `cc` and
`header:Delivered-To:asText:all` (all, topmost first, RFC 8621 §4.1.3)
(`SUMMARY_PROPERTIES` in `src/jmap/mail.ts`). Reply and forward start with the
identity of this address (`startingIdentity` in `src/features/mail/composer-fill.ts`).

The badge alone also counts, for your own mailbox, the addresses of the
[other mailboxes](#weitere-postfacher) fetched into it, whatever their state: one whose sign-in
fails has still brought its mails (`badgeAddresses` in `src/lib/own-addresses.ts`,
`useBadgeAddresses` in `src/mail-core/own-addresses.ts`). They are no identities in Stalwart, so
the name in the sidebar, the identity of a reply and “First contact” keep to the own addresses.

Until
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
Kontext needs no table of its own for it.

In your own mailbox there is neither menu nor filter.
Resurfaced mails are not pinned to the top in these two filters, since they belong to
someone. Only those whose folder gives them `maySetMetadata` may write the assignment; “Read only”
does not give it, which is why the menu is missing there.

Archiving ticks off the open mails assigned to whoever archives them (`finishedByArchiving` in
`src/lib/assignment.ts`), in the same `Email/set` as the move, so both happen or neither.

- Mails assigned to colleagues stay open; deleting a mail or marking it as spam leaves its assignment as it is.
- Moving a mail into the Archive folder by “Move to …” or by dragging counts as archiving.
- Archiving it while making a task from it does not tick it off (`keepAssigned`): the work is still to be done.
- Stalwart wants `maySetMetadata` in every folder involved and otherwise refuses the move as well
  (`crates/jmap/src/email/set.rs`), so without it Kontext only archives the mail.
- “Undo” opens the assignment again, unless someone changed it since.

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
  and an assignment and a note do not touch each other.

  Of several writes to the same mail at the same moment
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
your own notes, but a member with another JMAP program could change a note or write one under a colleague's name.

So a note is
as trustworthy as the members of the mailbox, and no proof of who said what. Notes are shown as
text only, never as HTML. Writing needs `maySetMetadata` in every folder of the mail, as for the assignment.

### Mails open for too long { #offene-mails }

The period per mailbox is a company setting (`openDeadlines` in `company_setting`); every signed-in user
reads it with `GET /api/company/open-deadlines`, only the company admin changes it, and the audit log names the change.

Which mails are overdue is decided in one place for the app's mark and the server's reminder: `src/lib/open-deadline.ts`
turns “N working days ago” (Europe/Berlin, Monday to Friday, from eight) into a point in time, and
`overdueIn` in `src/lib/overdue.ts` takes the inbox mails of a conversation that arrived before it, unless they
or a later mail of the conversation were answered (`$answered`, or a mail in Sent) or done.

A mail with `List-Id`,
`List-Unsubscribe`, `Precedence: bulk`, `list`, `junk` or `auto_reply`, or `Auto-Submitted` other than `no` does not count.
So a web form that marks its mails as automatic does not count either.

`server/overdue/reminder.ts` looks every five minutes. Like [Snoozed](architecture-mail.md#wiedervorlage) it reads with the
sign-in session of a member, not with the server's key, and it tells only people whose own session shows that they are
a member right now. The person in charge who is signed out or has lost the mailbox is therefore not
told, and nobody else is told in their place.

- **Once per mail:** instead of a list of mails told of, the server keeps one point in time per mailbox
  (`openDeadlinesTold`): every open mail that arrived before it has been told of. That limit only moves forward, so each
  run asks for what lies between the last and the new one. It survives a restart, and a new mail id after merged
  conversations does not matter.

  It is saved before the notifications go out: if the server stops in between, one is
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
the app changes `mailboxIds` (`Email/set`).

Into another account – e.g. from info@ into your own
folder “Steuerberater” (tax advisor) – it uses `Email/copy` with `onSuccessDestroyOriginal` (RFC 8620 §5.4,
RFC 8621 §4.7): Stalwart creates the mail there and deletes it here in the same request. The copy
only takes over keywords and date if you send them along; the app sends `keywords` and
`receivedAt` so that read and flagged state are preserved.

The mouse does the same: drag a row of the list onto a folder or a mailbox in the
sidebar (`src/features/mail/mail-drag.ts`, HTML drag and drop). Only mails from folders with
`mayRemoveItems` can be dragged; on the phone the menu remains.

### Sidebar and folder order { #seitenleiste-und-ordnerreihenfolge }

Folders are reordered through `sortOrder` (RFC 8621 §2, `src/lib/reorder.ts`): the app numbers the
siblings and writes only what changed, in one `Mailbox/set`; where a dragged folder may land is
decided in `src/lib/folder-drop.ts`. Stalwart keeps the value on the folder, not per
person (`crates/email/src/mailbox/mod.rs`), and asks for `mayRename`; without it on every sibling
the menu does not offer it.

JMAP has no order for accounts, so the order of the other mailboxes is
stored in Stalwart too, as **private** JMAP Object Metadata on the person's own inbox
(`mailboxOrder` in the namespace from [Assigning mails](#mails-zuweisen), `src/lib/mailbox-order.ts`):
only the person who wrote it sees it. It comes with the folders; `useMailAccounts` applies it, so what lists the mailboxes through it follows, such as the sidebar and “Move to”; calendar and
contacts sort by name.

So you can see where a mail lives, “Shared mailbox info@…” appears above the subject (for
handed-over mailboxes and those released via [deputy](architecture-calendar.md#vertretung), “Mailbox of …”), the label in “All inboxes” carries the
group icon, and in the sidebar the folders of a shared mailbox unfold under its heading, below
“Mailboxes”, while your own mailbox's folders stay at the top. Every mailbox is one component,
`MailboxTree` in `src/features/mail/mailboxes-nav.tsx`, your own like the others; which folders it
shows and in which order ([Folders](mail-folders.md#sidebar)) is decided in `src/lib/mailbox-folders.ts`.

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

## Other mailboxes { #weitere-postfacher }

Under *Settings → Other mailboxes*, each person connects their other addresses (Gmail, GMX,
WEB.DE, Telekom, IONOS, STRATO, 1&1 or a server of their own) to use them permanently from
Kontext – unlike the [migration](architecture-company.md#umzug), which the boss sets up for a switch.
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
      folder the provider refuses to open is skipped and named in the account's note.

      A run takes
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
      Stalwart's header index, which is off by default).

      On a folder's first run (also one created
      later at the provider) and when the provider has rebuilt a folder (new `UIDVALIDITY`, all
      mails show up again), Kontext compares against the whole account. Drafts are matched
      separately: a draft carries the Message-ID of the mail later sent from it, so that mail comes
      in as a mail of its own instead of being taken for the draft (a draft that is already there
      still drops out).
    - *Upload quota*: a big first run stops at [Stalwart's upload quota](architecture-company.md#umzug) and continues in
      the next runs (the account shows a note).
- **Kontext leads**: read status, moving and deleting stay in Kontext; nothing is changed or
  deleted at the provider. That removes the need for two-way sync; anyone who wants to go back
  takes everything with them from the provider.
- **Sending** (`send.ts`): in the “New mail” window the addresses are listed under “From” (identity
  `external:<id>`, with the signature of your own address); when replying, the address the mail
  went to is chosen. The app saves the mail as a draft as usual and calls
  `POST /api/external-accounts/:id/send`.

  The server reads it with the session's token,
  checks that “From” is the account's address, removes the `Bcc` header (RFC 5322 §3.6.3),
  submits it to the provider's SMTP server (465 with TLS or 587 with mandatory STARTTLS via
  `@speicherstadt/mail`, nodemailer, `smtp.ts`) and then files it under Sent.

  If the provider rejects some recipients and
  accepts the others, the mail counts as sent (it has reached the others, and sending it a
  second time would arrive there twice); the app names the rejected addresses. Gmail puts a copy in its own
  Sent folder, the others do not.
- **Sign-in**: address and (app) password; Kontext checks IMAP and SMTP when connecting and
  stores the password encrypted (AES-GCM with the server secret). With “Other server”
  only IMAP 993/143 and SMTP 465/587, and only servers on the internet (no address in your own network,
  `server/internet-host.ts`); this also applies to the migration from another server and to every
  fetch and send.

  Kontext connects to exactly the checked address (TLS still checks the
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
(`src/features/mail/mail-reader.tsx`, as in search).

An address under `/mail/all/` that names no
combined folder (and is not the search) opens All inboxes. Each account loads its pages as in the
folder view (the same cache, so that read, move and delete arrive the same everywhere); the app merges the already sorted lists in the chosen order
(`mergeFeeds`, `src/lib/inboxes.ts`) without changing any account's order.

As long as an account
can still load more mails, the list ends where that account's loaded mails end, so that the order
is right. An opened mail carries its account in the URL (`account`); replies therefore go out from
the right mailbox.

“Flagged” below the inbox of a mailbox (`/mail/<account>/flagged`, `FLAGGED` in the same file; when
it shows: [Folders](mail-folders.md#sidebar), decided in `FlaggedLink`, `mail-sidebar-nav.tsx`)
is All flagged with that one mailbox: the same page, list and count, only that a shared mailbox is
named next to the title instead of in every row. It is no folder: `$flagged` is a keyword (RFC 8621,
section 4.1.1).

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
  `if false`).

  As long as the active script includes `managed`, Stalwart keeps it active. Before 1.2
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
  [reaches the others without a reload](architecture-chat.md#geteilte-daten).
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
the ids).

Stalwart only highlights subject and text there; a hit for a free word without
highlighting in a mail with an attachment, where the word also appears in no address (not in Cc or
Bcc either, which the filter searches too), was in the attachment and gets “in attachment”
(`src/lib/attachment-hit.ts`).

A mail without an attachment never gets it: Stalwart also finds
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
(`useSearchSources`), but loads only the newest five and no snippets.

Queries are keyed by the text, so a late answer
to an earlier text is never shown. A source that fails is named in the status line (`gaveNoAnswer` in
`src/lib/query-answer.ts`), the others stay. “All results in …” hands the text to the area as `?q=`; calendar, contacts
and tasks take it into their field and remove it from the address (`src/components/use-search-words.ts`).

Settings and areas are filtered in the browser, from the list the settings' navigation uses
(`useVisibleSections` in `src/features/settings/section-list.ts`); card titles are in `setting-hits.ts`.

The start loads the key, the dialog and the field (`global-search.tsx`, `search-panel.tsx`), so nothing typed is lost and
iOS opens its keyboard; where the results come from (`hit-source.ts`) is its own chunk, loaded when it is first opened.
Before a result opens, a mail being written is saved as a draft (`flushDrafts`).

Ctrl+K is free in the editors: Tiptap's link extension has no key, and the chat uses only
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
`crates/groupware/src/calendar/index.rs`).

Each calendar returns at most 50 events, the latest
first; `src/lib/event-search.ts` merges them: upcoming ones by start, then past ones, most recent
first; a series counts with its first event. As in mail, Stalwart finds whole words and word stems,
not parts of words (“Hoffmann”, not “Hoff”). A hit opens `/calendar?event=…&account=…&date=…`; the
view finds the day's event via `baseEventId` (`findLinkedEvent`). Hidden calendars are left out,
because the view does not load their events.

**Tasks** are all loaded by the app anyway (`/api/tasks`); `taskMatches` in `src/lib/tasks.ts`
filters them in the browser by title, note, checklist and the name of the assigned person, each
word also as part of a word. The server gets no search of its own.
