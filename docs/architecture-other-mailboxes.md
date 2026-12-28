---
title: "Other mailboxes and combined folders"
description: >-
  How Kontext fetches and sends for other mail accounts such as Gmail or GMX, and how the combined
  folders work.
---

# Other mailboxes and combined folders

Connected accounts such as Gmail or GMX, and the folders that combine several mailboxes.

## Other mailboxes { #weitere-postfacher }

Under *Settings → Other mailboxes*, each person connects their other addresses (Gmail, GMX,
WEB.DE, Telekom, IONOS, STRATO, 1&1 or a server of their own) to use them permanently from
Kontext – unlike the [migration](architecture-migration.md#umzug), which the boss sets up for a switch.
`server/external/`, table `external_account`, routes under `/api/external-accounts` (only the
person's own accounts, recognized by the personal account of the JMAP session).

Stalwart is a mail server, not a mail client: it does not fetch other mailboxes, and a mail
“from @gmail.com” must not leave through your own server, or it fails SPF and DMARC at the
recipient. So the Kontext server does both:

### Receiving { #abrufen }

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
    - *Upload quota*: a big first run stops at [Stalwart's upload quota](architecture-migration.md#umzug) and continues in
      the next runs (the account shows a note).
- **Kontext leads**: read status, moving and deleting stay in Kontext; nothing is changed or
  deleted at the provider. That removes the need for two-way sync; anyone who wants to go back
  takes everything with them from the provider.

### Sending { #extern-senden }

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

### Sign-in and limits { #extern-anmeldung }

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
