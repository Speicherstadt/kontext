---
title: "Shared mailboxes"
description: >-
  How shared mailboxes work in Kontext: groups in Stalwart, rights, sending as the mailbox, own
  addresses, moving and folder order.
---

# Shared mailboxes { #gemeinsame-postfacher }

How a shared mailbox is built in Stalwart, who may do what, sending as the mailbox, own addresses, moving between
mailboxes and the sidebar.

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
only” shares all existing folders of the mailbox (not folders created later, except [Scheduled](architecture-mail-send.md#geplant) and
Snoozed, which Kontext creates with the shares of Sent and of the inbox, `src/jmap/role-folder.ts`).

The server (tasks, categories, snippets, chat, DAV) does not read the level from the session's `isReadOnly`:
Stalwart (0.16 as well as 1.0) sends every additional account with `isReadOnly: false` and `isPersonal:
false`, even that of a colleague who only shares an address book. A member of a group is anyone
for whose account Stalwart sets `mayCreateCalendar` (or `mayCreateAddressBook`); for everyone else
`server/account-rights.ts` queries the folders via `Mailbox/get`: no folders, no mailbox;
write access goes to whoever the inbox gives `mayAddItems`.

## Sending as the mailbox { #als-postfach-senden }

Stalwart also lists the addresses of the groups you are a member of as identities of your
own account. Kontext nevertheless sends a mail written as info@ in your own mailbox
through the group's account (`src/lib/send-route.ts`): `EmailSubmission/set` reads
identity and mail from the request's account, and `onSuccessUpdateEmail` becomes an
`Email/set` in the same account (`crates/jmap/src/submission/set/mod.rs`) – only a submission in info@,
with its identity, reaches info@'s Drafts and Sent.

Members may submit in the group's account (`AccountAccess::Member` in `crates/jmap/src/api/access.rs`). Uploaded
files come along, because Stalwart checks access to a blob against the signed-in user, not the account
(`crates/jmap/src/blob/download.rs`). A draft cannot move between accounts: if the sender changes, the next save
writes it in the new account and then deletes the old one (`src/features/mail/draft-place.ts`). If the group's
account returns no identities or lacks Drafts or Sent, the mail stays in your own account.

## Keep sent mails { #gesendete-behalten }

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

## Own addresses { #eigene-adressen }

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

To read the address, the list also loads `cc` and `header:Delivered-To:asText:all` (all, topmost first, RFC 8621
§4.1.3) (`SUMMARY_PROPERTIES` in `src/jmap/mail.ts`). Reply and forward start with the identity of this address
(`startingIdentity` in `src/features/mail/composer-fill.ts`).

The badge alone also counts, for your own mailbox, the addresses of the
[other mailboxes](architecture-other-mailboxes.md#weitere-postfacher) fetched into it, whatever their state: one whose sign-in
fails has still brought its mails (`badgeAddresses` in `src/lib/own-addresses.ts`,
`useBadgeAddresses` in `src/mail-core/own-addresses.ts`). They are no identities in Stalwart, so
the name in the sidebar, the identity of a reply and “First contact” keep to the own addresses.

Until
the identities of your mailboxes have loaded, the badge has no addresses at all: otherwise the other
mailbox's address would count as the main one. `Email/import` keeps the fetched message as it is,
so a mail sent by Bcc carries the badge where the provider wrote `Delivered-To`.

## Moving between mailboxes { #verschieben-zwischen-postfachern }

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

## Sidebar and folder order { #seitenleiste-und-ordnerreihenfolge }

Folders are reordered through `sortOrder` (RFC 8621 §2, `src/lib/reorder.ts`): the app numbers the
siblings and writes only what changed, in one `Mailbox/set`; where a dragged folder may land is
decided in `src/lib/folder-drop.ts`. Stalwart keeps the value on the folder, not per
person (`crates/email/src/mailbox/mod.rs`), and asks for `mayRename`; without it on every sibling
the menu does not offer it.

JMAP has no order for accounts, so the order of the other mailboxes is
stored in Stalwart too, as **private** JMAP Object Metadata on the person's own inbox
(`mailboxOrder` in the namespace from [Assigning mails](architecture-team-mail.md#mails-zuweisen), `src/lib/mailbox-order.ts`):
only the person who wrote it sees it. It comes with the folders; `useMailAccounts` applies it, so what lists the mailboxes through it follows, such as the sidebar and “Move to”; calendar and
contacts sort by name.

So you can see where a mail lives, “Shared mailbox info@…” appears above the subject (for handed-over mailboxes and
those released via [deputy](architecture-calendar-sharing.md#vertretung), “Mailbox of …”), the label in “All
inboxes” carries the group icon, and in the sidebar the folders of a shared mailbox unfold under its heading, below
“Mailboxes”, while your own mailbox's folders stay at the top. Every mailbox is one component, `MailboxTree` in
`src/features/mail/mailboxes-nav.tsx`, your own like the others; which folders it shows and in which order
([Folders](mail-folders.md#sidebar)) is decided in `src/lib/mailbox-folders.ts`, as in Bulwark
([`lib/compact-shared-mailbox.ts`](https://github.com/bulwarkmail/webmail/blob/e7657496eed6cff3e1d0b6a428143932594b0e44/lib/compact-shared-mailbox.ts)),
plus Snoozed; an empty Scheduled is hidden in your own mailbox too.

Each mailbox and “Mailboxes” fold in and out through one component (`src/features/mail/sidebar-section.tsx`), and
folders with subfolders use the same state; it keeps per device (`localStorage`, until you sign out) only the parts
someone set differently from how they start, so one list covers those that start unfolded and those that start
folded in. The folder lists are the ones “All inboxes” loads anyway, so unfolding costs no request.

Hairlines separate the combined folders, your mailbox, “Mailboxes” and the categories; inside a
mailbox, a fainter line separates the standard folders from its own folders. A mailbox's heading
is not a group: as large as the rows, in the text colour, as an account in Outlook or
Thunderbird; your own is a little bolder than the others, and “Mailboxes” stays small and grey.
