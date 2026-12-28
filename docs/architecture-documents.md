---
title: "Documents with Schreibzeug"
description: >-
  How Kontext works with Schreibzeug for documents: sign-in, the module in the app, files from mail,
  sharing and sign-out.
---

# Documents { #dokumente }

The Documents module: sign-in, files between mail and Documents, sharing and shared mailboxes.

The “Documents” module is [Schreibzeug](https://github.com/Speicherstadt/schreibzeug): a separate
service with its own sessions, data and releases, which also runs without Kontext. The two are connected
only through standards: OpenID Connect for sign-in, HTTP with tokens between the servers and
`postMessage` between the pages. Both run under the same domain (`kontext.firma.de`,
`dokumente.firma.de`), so that Schreibzeug's cookies apply inside the frame.

```mermaid
flowchart TB
  Kontext["Kontext (browser)"] -->|"frame, postMessage"| Schreibzeug["Schreibzeug (browser)"]
  Schreibzeug -->|"OpenID Connect"| Anbieter["Kontext server: provider /api/auth"]
  KServer["Kontext server"] -->|"token per person (5 min)"| SAPI["Schreibzeug API"]
  KServer -->|"JMAP with the session's token"| Stalwart
```

## Sign-in { #dokumente-anmeldung }

Better Auth's plugin `@better-auth/mcp` (`@better-auth/oauth-provider` with the MCP resource for the
[agents](architecture-agents.md#agenten-mcp), plus the `jwt` plugin for the keys) makes Kontext the provider
(`server/oidc/provider.ts`):

- **Endpoints:** discovery at `/api/auth/.well-known/openid-configuration` (Caddy gives the root's
  `/.well-known` to Stalwart, except for the agents' OAuth discovery); authorization with PKCE, token,
  UserInfo and keys (JWKS) under `/api/auth`.
- **Client:** Schreibzeug is a fixed client from the environment (`SCHREIBZEUG_URL`, `SCHREIBZEUG_CLIENT_ID`,
  `SCHREIBZEUG_CLIENT_SECRET`); the server enters it into the database at startup, without a consent page,
  because both services belong to the same operator. Agents register themselves and need the person's consent;
  when signed in, no client can be created or changed via the API.
- **Without a session** you land on Kontext's sign-in page; it sends the signed request back with the sign-in
  (`src/auth/oauth-query.ts`), and the server redirects on to Schreibzeug.
- **In the frame** Schreibzeug asks with `prompt=none`: with a session the code comes back immediately,
  without a session `login_required`.

## The module in the app { #dokumente-modul }

With `SCHREIBZEUG_URL`, Kontext shows “Documents” as the sixth module (shortcut 6, on the phone under “More”
unless it has been put in the tab bar).

- **Frame:** `/documents/…` shows Schreibzeug in a frame in the content area
  (`src/features/documents/documents-host.tsx`), which is created on the first visit and stays in place when
  switching to mail and back, so that an open document stays open. A click on “Documents” while there leads to
  the start page, unless something is unsaved.
- **Address:** it follows the page in the frame (`/documents/edit/…`, without its own history entry: the frame
  has that), and Kontext's navigation to such an address opens the page in the frame.
- **Phone:** the tab bar sits under the lists of Documents, not under an open file, as soon as the frame
  reports the editor: there the screen belongs to the editor, and its back button leads to the lists. If the
  frame stays empty (Schreibzeug unreachable), the tab bar stays.
- **Messages:** Kontext sends light/dark and `logout` on sign-out (and waits up to two seconds for
  `signed-out`). Schreibzeug reports the page, the document's name, unsaved changes (a dot on “Documents” in
  the bar) and Kontext keyboard shortcuts pressed outside of fields and the document. Messages only count from
  the frame with Schreibzeug's origin (`src/features/documents/messages.ts`); the table of all messages is in
  [Schreibzeug's docs](https://schreibzeug.app/de/kontext.html#messages).

## Files between Mail and Documents { #dokumente-dateien }

On every attachment, “Save to Documents” puts the file into
a chosen folder (“Save and open” then opens it in the module); when writing,
“Attach from Documents” attaches a file. This goes from server to server, never via the browser
(`server/documents/`): the mail side with the session's Stalwart token (JMAP download and
upload), the Documents side with a token that Kontext signs for the person with its provider keys
(valid for 5 minutes, audience `SCHREIBZEUG_URL`).

Schreibzeug checks the token against
Kontext's keys and acts with exactly the person's permissions. A name that is already taken comes
back with Schreibzeug's message. The only exception: for an email that is to be sent encrypted,
the browser fetches the file itself (`POST /api/documents/download`) and keeps it until it is encrypted with the
email – it should not reach Stalwart unencrypted
([Encryption](encryption.md#grenzen-und-offene-punkte)).

## Sharing from Documents { #dokumente-teilen }

A file from Documents can be shared or linked here; a click opens it in the module.

| Place   | How                                                                                 | Who gets view access                                                        |
| ------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Chat    | card (“Link an email, task, contact or document”, tab “Document”; without Documents the button is “Link an email, task or contact”) | all readers of the channel (see below) |
| Task    | “Link document” in the task                                                         | the assignee (also after a change); on a shared mailbox's board its people  |
| Event   | in the event editor                                                                 | invitees from the company (people from outside cannot sign in to Schreibzeug) |
| Contact | section “Documents” on the contact, if you may change the address book              | in the address book of a shared mailbox, its people                         |

- **Readers of a channel:** in the team channel everyone, in named and direct ones the members, in the channel
  of a shared mailbox its people.
- **Links:** on an event it is a link of the event (JSCalendar `links`, RFC 8984 §4.2.7, key
  `kontext-document-<id>`) with the address `https://<Kontext>/documents/edit/<id>`, which Thunderbird and
  phones also show; on a contact likewise a link of the card (JSContact `links`, RFC 9553 §2.6.3, `uri` and
  `label`). Links from outside invitations and vCards stay in place. The logic is in
  `src/lib/document-links.ts`.
- **Sharing:** so that the others may also open the file, Kontext shares it with them in Schreibzeug
  (`POST /api/documents/share`, `src/features/documents/use-share-with.ts`); anyone who already has it, for
  example for editing, keeps their share. Who the people of a mailbox are, only Kontext's server knows (below);
  the browser only names the account.
- **Not yet in Documents:** they have no account there yet; Schreibzeug notes the share for the address and
  grants it on the first sign-in via Kontext.
- **Only the owner** of the file can share it; otherwise the link stays and a message says why the others
  cannot open it. Whether someone may open a card, Schreibzeug decides on opening.

## Folders of shared mailboxes { #dokumente-postfaecher }

Every shared mailbox (info@, rechnung@) has its own folder in Documents, named after its address
(`server/documents/mailboxes.ts`); Kontext remembers its ID (table `mailbox_folders`), because members may
rename it.

- It belongs to the mailbox itself, not to whoever puts something there first: Kontext acts there as the
  mailbox, with a token for `mailbox:<Konto-ID>` and the mailbox's address, which Schreibzeug treats like a
  person.
- Kontext shares the folder with the mailbox's people as Stalwart has them (read with the admin key as in the
  company admin, `server/documents/company-mailboxes.ts`): members may edit, those who only read may open;
  those who are no longer part of it lose it.
- In Kontext the folders are at the top of the picker dialog, an attachment of an email from info@ goes to its
  folder first; in Schreibzeug they are under “Für mich freigegeben” (shared with me).
- A file in it belongs to the mailbox; so if the person may not share it themselves, Kontext shares it as the
  mailbox they are working in.
- Without `STALWART_ADMIN_KEY` there are no mailbox folders.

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

## Sign-out, blocking and departure { #dokumente-abmelden }

Schreibzeug does not ask Kontext again after sign-in; its session would otherwise keep going. So Kontext's
server ends it:

- **Sign-out:** anyone who signs out of Kontext is also signed out of Documents from the server
  (`POST /api/auth/sign-out` in `server/wiring/sign-in.ts`), even if the frame has not been open since the
  reload and its `logout` message would have reached nobody.
- **Company admin:** where it ends Kontext's sessions (blocking, departure, deleting, new password), the
  server also ends those in Documents (`DELETE /api/sessions` with the person's token, `endSessionsOf` in
  `server/wiring/sign-in.ts`); anyone without an account there does not get one.
- **Another browser:** the same when someone signs out another browser, or all others, under
  [Access](architecture-sessions.md#zugange). That answer does not wait for Documents: Kontext's sessions have
  ended by then, and nobody is shown what Documents answered. Signing out all others always asks Documents,
  also when no other browser is signed in to Kontext; signing out one browser asks it only if that session
  ended.
- App passwords and agents never sign in to Documents, so revoking one leaves it alone.

These sessions end after every such change, also when Stalwart refuses it or does not answer; at worst someone
signs in again (`server/company/ending-sessions.ts`). If the answer takes longer than 30 seconds, they end once
before it and once after. Schreibzeug gets at most 15 seconds, the tokens at Stalwart the limit under [Tokens at
Stalwart](architecture-sessions.md#tokens-at-stalwart); Kontext's own sessions end either way. The company admin
still shows what Stalwart answered.

If signing out of Documents fails, it runs again in the background until it succeeds, at the same intervals as the
[sync of a shared mailbox's folder](#dokumente-postfaecher) (`createSignOut` in `server/documents/schreibzeug.ts`);
nobody waits for that. Each person has at most one such series, and another sign-out starts it over.

- It always ends all of the person's sessions in Documents, and with them their personal access tokens
  there, as Schreibzeug offers nothing narrower. Someone who has signed in to Kontext again by then is
  signed out of Documents once more and gets back in through Kontext without a password. A document open
  at that moment has to be opened again; in a text file, what was typed since its last save is lost then.
- The series lives in memory. If the last attempt fails too, or Kontext's server restarts, the next
  sign-out or the next change in the company admin that ends the sessions starts a new one.
