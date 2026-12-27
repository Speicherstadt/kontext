---
description: >-
  Encryption in Kontext: TLS with MTA-STS and DANE, encrypted disk and backups,
  OpenPGP and S/MIME in the browser, “Send confidentially” via link and end-to-end encrypted
  chat – the concept in layers.
---

# Encryption

How Kontext protects mail, chat, tasks and files – a concept in layers. Not everything
has to be end-to-end encrypted: Kontext runs on the business's own server, and many
features (search, rules, notifications with text, tasks from mails) need a
server that can read the content. End-to-end encryption is there where it counts: toward the outside and for
selected confidential conversations.

Status: all five building blocks are implemented ([Roadmap](https://github.com/Speicherstadt/kontext/blob/main/ROADMAP.md)).

## What it protects against { #wovor-geschutzt-wird }

| Threat | Example | Building block |
| --- | --- | --- |
| Eavesdropping in transit | open Wi-Fi, other mail servers along the way | 1 |
| Stolen disk or backup | server theft, backup at the service provider | 1 |
| Confidential data going out | medical findings, tax documents, payslips to customers, authorities, tax advisors (GDPR (DSGVO) Art. 32, professional secrecy § 203 StGB) | 2, 3, 4 |
| Confidential data inside | HR matters that even the admin shouldn't read | 5 |

Not protected – and not the goal: a device that is already in someone else's hands and unlocked
(the longer a key stays unlocked there, the more it can read: [Keeping the key unlocked](#entsperrt-lassen));
whoever is administrator on the server can read everything except what is end-to-end encrypted.

## Building block 1: baseline protection – invisible, for everything { #baustein-1-grundschutz-unsichtbar-fur-alles }

- **In transit:** The app and server only talk over HTTPS. For mail to other servers, Stalwart
  requires encryption where the recipient promises it (MTA-STS, DANE), and otherwise attempts it
  (STARTTLS). Incoming, Stalwart accepts encrypted connections.
- **At rest:** The server's disk is encrypted (LUKS or similar), backups are stored
  encrypted (e.g. restic). This covers everything at once: Stalwart's mailboxes,
  Kontext's database (chat, tasks) and the chat's files. The
  [installation](installation.md) describes it. In addition, Stalwart encrypts mail and files
  itself with a server key that isn't stored in its database, and compresses them
  ([Encrypting storage](installation.md#speicher-verschlusseln)); the setup command
  turns this on.
- **Visible:** Next to “Show details”, a mail shows whether it arrived at your own
  server encrypted – from the topmost `Received` line, the protocol after `with` (RFC 3848: `ESMTPS`,
  `ESMTPSA`; `src/lib/transport.ts`). The line comes raw (`header:Received:all`): JMAP doesn't return
  `Received` as text (RFC 8621 §4.1.2), and Stalwart 1.0 otherwise rejects the whole query
  (`src/jmap/header-form.ts` checks all headers Kontext requests). Mail that arrived unencrypted is marked yellow; what originated on the
  server itself (invitations, mail between colleagues) shows nothing.
- **Checked:** The company admin (“Email security”) shows, per domain, MX, SPF, DMARC,
  MTA-STS including the policy mode, TLS-RPT and DANE (TLSA with DNSSEC) and whether Kontext runs over HTTPS
  – each with what needs to be done. Queried via DNS-over-HTTPS (`DOH_URL`, otherwise
  Cloudflare; `compose.yaml` doesn't pass the variable through on its own, see
  [Settings](installation.md#der-kontext-server)), which also says whether an answer is signed (`server/company/security.ts`). The
  encrypted disk can't be seen from there; the page links to the instructions.

## Building block 2: one key per person { #baustein-2-ein-schlussel-pro-person }

Each person has a personal OpenPGP key (Curve25519) that they use to sign and decrypt
mail – and that later also carries confidential chats (building block 5).

- **Creating:** under *Settings → Encryption*, in the browser (OpenPGP.js, Curve25519 as a
  v4 key that GnuPG and Thunderbird can also read); or you bring an existing one
  (e.g. from Thunderbird) and import it with its existing passphrase.
- **Storing:** The secret part only leaves the browser encrypted – with a
  passphrase only the person knows – and is stored that way on the Kontext server so it is available on all
  devices. The server can't open it. In the browser, after unlocking, it stays
  in the tab's memory; for longer only if you choose so ([below](#entsperrt-lassen)).
- **Recovering:** When creating it, you get a recovery code to print out (24
  characters of letters and digits that can't be confused with each other). The secret key
  is stored twice on the server: encrypted with the passphrase and with the code; with the code
  you can set a new passphrase. Without both, the key is lost – and with it,
  whatever was encrypted to it.
- **Unlocking with a passkey:** [below](#mit-passkey-entsperren), a third copy per passkey.
- **Distributing:** The public part goes along with every mail from the key's address
  (`Autocrypt` header), can be downloaded and is found via WKD: Kontext serves
  it at `/.well-known/openpgpkey/<domain>/hu/<hash>` – if `openpgpkey.firma.de` points to the
  Kontext server, Thunderbird and others find it on their own.
- **Other people's keys:** Kontext picks them up when you open a mail from its
  `Autocrypt` header (only for the sender address, and only if the mail really comes from there:
  confirmed by DMARC, SPF or DKIM, `fromSender` in `src/lib/sender-check.ts`), looks them up via WKD
  of the recipient's domain and on keys.openpgp.org (from the server, only https to the internet) and accepts
  them by hand or as a file. They are stored per person on the server (`pgp_keys`), with
  source and fingerprint; if a different key comes for a known address, this is shown
  clearly next to it. A key from a mail never replaces one that someone imported or
  looked up (`server/kept-keys.ts`) – otherwise a forged sender could swap the key
  used to verify signatures and encrypt replies.

### Keeping the key unlocked { #entsperrt-lassen }

Under *Settings → Encryption*, “Keep unlocked” sets per device how long your own key stays unlocked:
“Until reload” (the default, nothing is stored), “8 hours” or “Until sign-out”.

- **How:** With the two longer ones, the browser makes an AES-GCM key that can't be exported
  (WebCrypto, `extractable: false`), encrypts the unlocked key with it and keeps both in IndexedDB,
  with the end of the period (`src/lib/kept-key.ts`). After a reload, an app update or in a new
  tab, Kontext opens it from there while the period runs; all tabs share it, and a new choice in
  one tab applies to the others. Nothing of it goes to the server.
- **Locking:** “Lock now” (in the card and next to the lock of an encrypted mail), signing out
  (also when the session has ended elsewhere) and the end of the period remove both and lock every
  tab. Going back to “Until reload” only removes them; open tabs stay unlocked until reload.
  Deleting the key removes them and locks this tab. Without IndexedDB, it stays at “Until reload”.
- **The risk:** whoever has the device unlocked in hand can read your encrypted mails and
  confidential chats during that time; the threat model above doesn't cover that either.
- **What “can't be exported” means:** scripts can't read the AES key's bytes, but the browser may
  store them unencrypted in its profile on disk, and they can stay there for a while after they
  are deleted (Web Cryptography API, security considerations). So during the period, whoever gets
  at the browser profile (a copy of an unencrypted disk, a backup, malware running as the same
  user) or runs script in Kontext's origin can open your key. Choose the longer periods only on
  your own device with disk encryption (FileVault, BitLocker, LUKS).
- **Limits:** Only for the PGP key, not for the S/MIME certificate.

### Unlocking with a passkey { #mit-passkey-entsperren }

Under *Settings → Encryption*, “Unlock with passkey” lets a passkey of your Kontext account open
your own key instead of the passphrase: at an encrypted mail and when sending (“Unlock with passkey”
comes first, the passphrase stays below it), and right after signing in with that passkey, without
another dialog.

- **How:** The WebAuthn extension [PRF](https://www.w3.org/TR/webauthn-3/#prf-extension) (WebAuthn
  Level 3) lets a passkey compute a 32-byte secret from a fixed input (SHA-256 of `kontext pgp
  unlock v1`) that only the browser receives; the signed answer never contains it. From it, the
  browser derives a passphrase (HKDF-SHA-256, bound to the passkey's credential ID) and locks the
  key a third time with it, as with the recovery code. The server keeps one such copy per passkey
  (`pgp_own_passkeys`, by credential ID) and, as with the other two, accepts only a locked copy of
  your own key. Neither the PRF secret nor the passphrase derived from it leaves the browser
  (`src/lib/prf.ts`, `src/features/pgp/passkey-unlock.ts`).
- **Setting up:** once with the passphrase (or with the key already unlocked), then the passkey you
  choose; each further passkey gets its own copy. The PRF secret of a sign-in stays only in the
  tab's memory until your key has loaded, and is overwritten right after.
- **Changing and deleting:** A new passphrase keeps the passkey copies valid, as they lock the same
  key, not the passphrase. Deleting the key, or replacing it with another one, removes them all;
  “Remove” takes one away.
- **Limits:** Shown only where the browser offers PRF (`extension:prf` in
  `PublicKeyCredential.getClientCapabilities()`; browsers without that method get the item and are
  told if the passkey gives no secret). Passkeys stored by the platform (password manager of the
  browser or the phone) usually compute PRF for every passkey; on a security key (CTAP
  `hmac-secret`) only passkeys created with PRF can. Kontext asks for it on every new passkey, so
  one added before this may have to be added again. Deleting a passkey under *Password and security*
  doesn't remove its copy: the passkey may still be on your device and still open the key, so remove
  it here too. Whoever can use your passkey (your device unlocked, with your fingerprint or PIN) can
  open your key with it. Only for the PGP key, not for the S/MIME certificate.

## Building block 3: PGP in mail { #baustein-3-pgp-in-mails }

- **Reading:** A PGP/MIME mail (`multipart/encrypted`, RFC 3156) or one with embedded
  PGP shows “Encrypted” – in the list with a lock instead of a preview. After unlocking your
  own key (it stays unlocked until reload, or as long as [chosen](#entsperrt-lassen)), the app loads the whole mail,
  decrypts it in the browser and parses the inner part (postal-mime): text or HTML
  (sanitized, without images from the internet) and attachments to download. In a mail from
  outside, risky attachments carry the same warning as in any other mail
  ([Risky attachments](architecture-mail.md#riskante-anhange)).
- **Signatures:** Verified with the sender's known key – “Signed by …
  – verified”; if it doesn't match, a red warning; if their key is missing, a notice. Mails that are only
  signed (`multipart/signed`) are verified the same way.
- **Sending:** The lock in the “New mail” window encrypts to all recipients and to yourself
  (so the copy in “Sent” stays readable) and signs. It works if you have your
  own key for the sender address and know one for every recipient; otherwise it says
  for whom one is missing. Your own address among the recipients is one like any other: it stays in
  “To” or “Cc”, and the mail arrives in your inbox, encrypted to your own key (or your S/MIME
  certificate, if that belongs to the sender address). If nothing would go out to any of the
  addresses, Kontext says so and the mail stays open. The app builds the whole mail (text, HTML, attachments) as MIME,
  encrypts it and sends it through Stalwart (`Email/import`, `EmailSubmission`,
  `src/jmap/send-raw.ts`) – the server only sees encrypted data. “Undo” and “Schedule
  send” apply here too. Drafts are not saved in the process.
- **Replying and forwarding:** A reply to an encrypted mail is also
  encrypted, unless only Stalwart encrypted it ([below](#auf-dem-server-verschlusselt-ablegen)).
  If the mail was opened here, its text is quoted, and when forwarding, content
  and attachments go along (never the encrypted parts); otherwise Kontext says you have to open it
  first. Opened mails show the beginning of their text in the list and conversation instead of
  “Encrypted” (`src/mail-core/opened-mails.ts`, only in memory).
- **Subject:** It is encrypted as well (Protected Headers, as Thunderbird does it): inside,
  it is in the encrypted part (`protectHeaders`, `src/lib/mime.ts`), outside only “Confidential
  message”. Once a mail has been opened, the list, view and reply show the real
  subject. Applies to PGP and S/MIME.
- **Limits:** Search finds encrypted mails only by sender and date; rules see
  neither content nor subject.
- **Sign only:** In the “New mail” window, “Sign” signs the mail without
  encrypting it – readable for everyone, but provably from you and unchanged.
  With the S/MIME certificate if there is one for the address (every mail program verifies that
  without further ado), otherwise with the PGP key (`signMail`, `smimeSignedMail`).

### Storing encrypted on the server { #auf-dem-server-verschlusselt-ablegen }

Under *Settings → Encryption*, “Store emails encrypted on the server” makes
Stalwart encrypt every new mail with the public part of your own key (building block 2)
before storing it (Stalwart 1.0.2, `AccountSettings.encryptionAtRest`). Whoever
gets hold of the disk or backup reads nothing, not even the administrator. Kontext
registers the key for this with Stalwart (`x:PublicKey`) if it is still missing there, and opens
the mails like any PGP mail after unlocking: Stalwart writes PGP/MIME per RFC 3156
(`crates/crypto/src/pgp/encrypt.rs`), sender, recipients, date and subject stay readable on the
outside (`src/jmap/encryption-at-rest.ts`).

- **What gets encrypted:** only mails that arrive afterwards. What is already there stays as it
  is. “Also encrypt emails stored by mail programs or an import”
  (`encryptOnAppend`) adds mails that come in via IMAP (for example “Sent” from Thunderbird) or via
  import. Drafts and the copy in “Sent” that Kontext stores when sending
  are never encrypted by Stalwart (`crates/email/src/message/ingest.rs`, Stalwart 1.0.1).
- **Subject:** stays visible. Stalwart rejects the hidden subject for this encryption
  (`validate_encryption_at_rest` in `crates/jmap/src/registry/mapping/public_key.rs`).
- **Telling it apart:** Stalwart's hull says "OpenPGP/MIME message (Automatically encrypted by
  Stalwart)" in its preamble (`crates/crypto/src/pgp/encrypt.rs`), and Stalwart does not wrap a
  PGP/MIME or S/MIME mail that arrived encrypted (`crates/email/src/message/ingest.rs`). Kontext reads
  the preamble (`encryptedByStalwart`, `src/lib/pgp-mail.ts`): such a mail says "Encrypted on the
  server" instead of "Encrypted", and replying to or forwarding it starts without the lock, as the
  sender sent a normal mail. The quoted text then lies unencrypted in Drafts and Sent, like any reply.
- **The content decides:** The preamble stands outside the cipher text, so a sender or anyone on the
  way could add it. Stalwart never signs and always writes the same literal packet inside (binary,
  no file name, time 0; `LITERAL_FIELDS` in `crates/crypto/src/pgp/encrypt.rs`), which no one on the
  way can change. So once the mail is opened and its content carries a signature or another literal
  packet, Kontext takes it as encrypted by the sender: "Encrypted", and the answer with the lock
  (`onlyStalwartEncrypted`, `src/features/pgp/raw-mail.ts`; `sealedLikeStalwart`,
  `src/lib/pgp-mail.ts`). A mail not opened yet is not quoted, so an
  added preamble can only make the answer start without the lock, which can be switched on by hand.
  Stalwart also wraps an S/MIME mail that was encrypted and then signed, and inline PGP with
  attachments (`crates/crypto/src/mime/protection.rs`); their answer starts without the lock too,
  and quotes nothing readable.
- **Limits:** Search, rules, the assistant and the agents can't see into these mails,
  as with any encrypted mail. Without the secret key (or the
  recovery code) they are lost. If you delete the key (also to create a new one),
  Kontext turns this off for you first so Stalwart doesn't encrypt for a key
  nobody has anymore, and removes it from Stalwart again (Stalwart allows at most five keys per
  account); with the new one you turn it back on. If Stalwart still encrypts
  for a key other than the current one, the card warns, and the switch can
  be turned off even without a key.
- **Shared mailboxes:** stay unencrypted. They are group accounts without their own
  settings and are read by several people; a personal key doesn't fit there.
- **Prerequisite:** Stalwart's server-wide switch `atRestEnable` (settings
  `Encryption`) is on; it is by default.

## Building block 4: “Send confidentially” – for all recipients { #baustein-4-vertraulich-senden-fur-alle-empfanger }

One switch for mail going out; Kontext picks the best way per recipient:

1. **Has a PGP key** → PGP (building block 3).
2. **Has an S/MIME certificate** (common with authorities and law firms) → S/MIME, encrypted
   (AES-256) and signed (SHA-256), built in the browser (`src/lib/smime.ts`, node-forge).
   The RSA signature of a received mail is verified not by node-forge but by WebCrypto in the browser:
   node-forge up to 1.4.0 also accepts forged signatures there (GHSA-86w9-cpqp-85rv, still without
   a fixed version); `bun audit` therefore skips this one advisory.
   - Your own certificate comes as a .p12 file from a certificate authority under Settings →
     Encryption. The server keeps the file as it is – encrypted with its password,
     which only the browser gets (`server/smime/`). It stays open until
     reload; “Keep unlocked” doesn't apply to it.
   - Kontext remembers other people's certificates from their signed mails (only for the sender's
     address, only from a mail with a confirmed sender, and never in place of an
     imported one), or you take them from a file (.cer, .pem). Expired ones don't count.
   - Incoming S/MIME mails are decrypted in the browser; signatures (detached or
     enveloped) are verified – with RSA and with EC keys (ECDSA on P-256, P-384 and
     P-521, RFC 5753; the value as `Ecdsa-Sig-Value` per RFC 3279 §2.2.3, converted to r‖s for WebCrypto,
     `src/lib/smime-cert.ts`) –, and the mail says who vouches for it: the issuing authority,
     or “self-issued”. Whether it was signed first and then encrypted or the other way around
     doesn't matter (RFC 8551 §3.7).
   - **Trust:** The server checks the certificate's chain (with the intermediate certificates from
     the signature) up to a recognized authority – those Bun ships (Mozilla's
     list), the company admin's authorities (below) and your own from `SMIME_ROOTS` (a
     PEM file, e.g. the root of a public administration PKI) –, whether it is valid and meant for mail, and
     asks the authority via OCSP whether it has been revoked; the answer only counts with a valid
     signature from the authority (`server/smime/trust.ts`). The mail then says “confirmed by …, not
     revoked”, warns about unknown authorities, expired certificates or ones not meant for mail,
     and shows red if it is revoked.
   - **Revocation lists (CRL):** If the certificate names no OCSP service or it doesn't give a usable
     answer, the server downloads the revocation list from the address in the certificate (CRL Distribution
     Points, RFC 5280 §4.2.1.13; only http/https, only hosts on the internet, at most 10 MB and
     15 seconds) and checks it (`server/smime/crl.ts`): from the issuing authority (name and
     signature), current (`nextUpdate` not passed), no delta or indirect list and
     no unknown critical extension (§5.2); if the list names its own address
     (Issuing Distribution Point, §5.2.5), it must be the one from the certificate – otherwise
     a different part of the same authority's lists could be slipped in. If the serial number is in it, the
     certificate is revoked, otherwise “not revoked”. Each list stays in memory until its `nextUpdate`,
     at most one day and at most 100 lists; one that couldn't be loaded
     is requested again after ten minutes. Without OCSP and without a usable list, it stays at
     “confirmed by …”. The sender's certificate is checked, not the intermediate authorities.
   - **Recognized authorities in the company admin:** Under Company admin → S/MIME authorities you
     add an authority's certificate (root or intermediate, .cer/.crt/.pem, PEM or
     DER) and see name, issuer, validity and fingerprint. The server only accepts
     certificates of an authority (CA) that are currently valid, at most 100, and stores them in the
     table `smime_authorities` (`server/smime/authorities.ts`). They apply in addition to
     Mozilla's list and `SMIME_ROOTS`; after a change, earlier verification results no longer
     apply. An intermediate authority entered here counts as an anchor: certificates below it are
     confirmed even if their root is unknown.

     ![Company admin, S/MIME authorities: a root with validity and fingerprint](screenshots/smime-authorities.png)
   - **Finding certificates:** Under Settings → Encryption, “Search DNS” looks for an
     address's certificate in its domain (SMIMEA, RFC 8162) – only from a DNSSEC-signed
     answer and only if it belongs to the address. Kontext doesn't query directories of individual authorities
     (LDAP), see below.
   - If you only have a certificate and no PGP key, you can send confidentially to S/MIME recipients;
     PGP and links need the PGP key.
3. **Has none of these** → a mail with a link (`/s/<id>#<schlüssel>`), but only once chosen for
   them (below). Implemented like this:
   - The sender's browser encrypts text, HTML and attachments with a new AES-GCM
     key (`src/lib/secure.ts`). The key is only in the link after `#` – no browser sends this part
     to a server; the Kontext server only keeps encrypted data
     (`secure/` next to the database, `server/secure/`).
   - The second key is a **code** (eight characters, “K7QP-2MXR”) that the sender is shown after
     sending and passes on another way (phone, text message). The server checks it
     (scrypt); five wrong attempts lock the message; a new code reopens it.
   - The recipient opens the page without signing in, enters the code, reads, downloads attachments and
     replies there – the reply is encrypted in the browser the same way. As the sender, the
     page only names an address the person is allowed to send as (an identity of one of their
     mailboxes, with its name); the server checks this when the message is created. Links in the
     message show their target and are checked as in any mail
     ([Where a link leads](mail.md#sicherheit)); that needs no account and asks no server.
   - Under **“Sent confidentially”** (in the mail sidebar), the sender sees whether it was opened
     and answered, and reads the content and replies: the server keeps each message's key
     encrypted with the sender's personal OpenPGP key
     (building block 2) – readable only after unlocking. On first opening and on every reply, a
     notification comes.
   - Links are valid for 30 days, or 7 or 90 as chosen when sending; then the server deletes the
     message. You can withdraw it at any time.
   - The page and the mail to outside recipients address them formally (German “Sie”).

In the “New mail” window the lock is called “Send confidentially”; its tooltip says that it encrypts
end to end, on top of the TLS in transit that every mail gets where the other server allows it
([building block 1](#baustein-1-grundschutz-unsichtbar-fur-alles)). The line below the bar says how
many recipients get PGP, S/MIME and a link. With links there is no “Undo” period.

The link is never picked silently: if a recipient has no key and no certificate, the line names them
(“No key is known for …”) and offers **Find key** (WKD and keys.openpgp.org, as in Settings),
**Send via link with code** and **Send without the lock**; “Send” waits until one is chosen
(`src/features/mail/link-choice.ts`). Once the link is chosen, the line says that the recipients get a
link and the code is passed on by the sender. A recipient without a key added later is asked about
again.

### Encryption by Stalwart { #verschlusseln-durch-stalwart }

Without the lock in the “New mail” window, Stalwart encrypts on its own if the company admin turns it on
under *Settings → Company → Email security* (“Automatically encrypt mail to
recipients with a known key”, `Encryption.gatewayEnable` since Stalwart 1.0.2).
Every mail to a recipient outside your own domains whose key (OpenPGP or
S/MIME) Stalwart knows then goes out as its own encrypted copy; without a key it goes out
as before. That is Stalwart's default `opportunistic` (`gatewayOutbound`); a per-recipient
requirement, where Stalwart rejects the mail without a key (`5.7.5`), is not something Kontext
sets.

The keys (`ExternalPublicKey`) are listed below it. You paste one in, or enter
only the address and let Stalwart search – in the Web Key Directory of the recipient's domain
or on keys.openpgp.org; Stalwart then keeps the key it found up to date itself. In addition,
Stalwart learns keys from mails that arrive from outside with a key. Each one can be
removed. Stalwart doesn't search for unknown recipients. Kontext's key gets the
permissions for this from the [setup command](installation.md#einrichtungsbefehl).

## Building block 5: confidential conversations in chat { #baustein-5-vertrauliche-unterhaltungen-im-chat }

Day to day, the chat stays as it is – protected by building block 1, with search, notifications
and cards. Individual direct messages and channels can be marked as **confidential** when they are created
(“New message” → “Confidential – end-to-end encrypted”). Implemented like this:

- Each member needs their own key (building block 2); otherwise the server refuses to create it,
  and likewise refuses adding someone without a key. A confidential direct message is
  a different one from the usual one with the same people.
- The browser encrypts the text of each message (also thread replies and edits) to
  the public keys of all members and signs it with your own
  (`src/features/chat/confidential.tsx`, OpenPGP). In such channels the server only accepts
  encrypted text (`fitsConfidential`, `server/chat/chat.ts`) – not even the admin
  can read along.
- Photos and files are uploaded encrypted the same way (`kind=sealed`); the server only knows them
  as “encrypted”, their real names and types are in the message's encrypted text
  (`src/lib/sealed-chat.ts`); that is also where the flag goes saying the message uses bold, italic,
  list and link (`format`), never as an open column. There are no small thumbnails there; photos are (as
  elsewhere) downsized before upload.
- **Calls** in a confidential conversation are end-to-end encrypted (LiveKit E2EE):
  whoever joins first makes a random key for the call, encrypts it to the
  keys of all members and signs it (`src/features/calls/call-key.ts`). The server
  only passes it on (`sealedKey`, `server/calls/routes.ts`); the others only accept it
  if a member signed it. Each call gets a new one. During the call it says
  “End-to-end encrypted” as soon as LiveKit reports it for your own side. Calling and
  answering there only work with an unlocked key; meetings via a link stay as
  before.
- **Continue confidentially:** An existing direct message or channel can be continued confidentially through the
  channel menu. Kontext creates a new confidential conversation with
  the same members and posts a note with a link to it in the old one. The existing
  history stays where it is, unencrypted; it couldn't be encrypted after the fact,
  since the server already knew it.
- **A member's new key:** Kontext remembers each member's key the first
  time in “Other people’s keys” (source “confidential chat”, valid that way on every device).
  If it is a different one later, a notice above the conversation says whose key is new, with the
  fingerprint to compare; only “Confirm new key” accepts it. That way you notice
  if someone slips in a key.
- Messages are read after unlocking your own key; if the signature doesn't match the
  sender, this is shown below the message.
- In exchange: no search, no text in notifications and in the channel list (only “Confidential
  message”), no cards (they would be readable), tasks from a message only with a
  reference. Whoever joins later reads from then on; earlier messages weren't encrypted to their key.
  Who is mentioned, who reacts and when something was written is still visible to the
  server.

## Limits and open points { #grenzen-und-offene-punkte }

What Kontext deliberately doesn't protect, or can't do (yet):

- **Search:** Search finds encrypted mails only by sender and date, not by content
  or subject; rules see neither. Confidential chat messages aren't
  searchable at all. After all, the server can't read the text.
- **Opened mails only until reload or sign-out:** Kontext keeps the text and subject of an opened encrypted mail
  (for list, conversation, replies, forwarding) only in the tab's memory; after
  a reload it says “Encrypted” there again until you open it again. Likewise, the
  S/MIME certificate stays unlocked only until then, and so does the key; [“Keep
  unlocked”](#entsperrt-lassen) can keep it across a reload, but not past signing out.
- **The copy for reading without a network** ([installed app](architecture-app.md#app-pwa)): it holds normal mails,
  appointments and contacts on the device, protected by the device's lock and disk encryption, not by a key
  of Kontext's own: such a key would have to lie beside it. Encrypted mails and what was decrypted never get into it.
- **Attachments of encrypted mails:** While “Send confidentially” is on, attachments and
  images in the text stay in the browser until they are encrypted with the mail; only the
  finished encrypted mail goes to Stalwart (`src/lib/held-files.ts`, `use-held-files.ts`). This also applies to
  files from “Attach from Documents” (the Kontext server then passes them to the browser instead of to
  Stalwart, `POST /api/documents/download`), to the link of “Send confidentially” and to the
  attachments that go along when forwarding an opened encrypted mail. The mail with the
  link itself takes no attachments and no images.
  - **Turned on later:** If attachments were already uploaded, Kontext fetches them into the browser when
    you turn it on and deletes the previous draft, which held them (and the text)
    unencrypted; Stalwart cleans up the files no longer in use on its own. Whatever was on the server
    until then was there – if you write confidentially, it's best to turn it on first.
  - **Turned off again:** The files go to Stalwart as usual the next time the draft is saved or
    when sending.
  - **What is already on the server,** such as the attachments of a forwarded unencrypted
    mail or a mail sent with “Forward as attachment” (.eml), the browser loads from
    there for encryption; nothing is uploaded again.
  - **Size:** Attachments and images together up to 25 MB. The encrypted mail is about 1.8 times as
    large (Base64 twice) and goes to Stalwart as one upload; the browser holds it in memory.
- **Drafts:** While “Send confidentially” is on, Kontext saves no draft on the
  server; if you leave the mail, for example for the calendar, Kontext asks first, and what you
  wrote is gone then. Signing out, also after inactivity, does not ask. “Save as draft” is then hidden, also under
  “More actions”. Turning it on deletes the previous draft, even while Kontext is just saving one;
  if the server does not delete it, the switch goes off again and Kontext says so. If the
  connection drops while Kontext is saving, it may not learn that the server kept a draft; that one
  stays in “Drafts” until you delete it. Turned off again, the mail is saved as a draft.
- **What the server sees in confidential chat:** who is a member, who writes when, who is
  mentioned, who reacts and how large files are – just not what they say. Notifications therefore
  only say “Confidential message”.
- **Whoever joins later** (a confidential channel) only reads from then on; earlier messages
  weren't encrypted to their key. “Continue confidentially” doesn't encrypt the
  old history after the fact.
- **Meetings via a link** (with guests without an account) are not end-to-end
  encrypted, only calls in confidential conversations are; guests have no key.
- **Trust in colleagues' keys:** Their public keys are delivered by your own
  server. The notice on a new key (comparing the fingerprint) ensures it doesn't slip in a foreign one;
  the very first time, Kontext trusts what it gets.
- **“Send confidentially” via link:** The sender passes on the code themselves another way
  (phone, in person); sending it by text message is deliberately not offered.
- **S/MIME, open:**
  - Kontext doesn't search directories of individual authorities (LDAP), only SMIMEA in DNS and the
    certificates from signed mails. Deliberately left out: LDAP talks over its own
    TCP connections (port 389, with TLS 636), which a customer server often isn't allowed to open to the outside,
    and would need an LDAP client as a new dependency (such as `ldapts`; the tech stack
    lists none) or a custom BER client. In addition, each authority has a different directory
    (host, base DN, search attribute `mail`, attribute `userCertificate;binary`), which the
    company admin would have to maintain per authority, and many only hand out certificates after signing in
    or not at all. For small businesses, an authority's certificate usually comes with its
    first signed mail; the benefit isn't worth the effort. That's why it is not
    planned.
  - Revocation lists are only loaded over http/https (no `ldap://` addresses), and only for the
    sender's certificate, not for the chain's intermediate authorities.
  - Mails encrypted with AuthEnvelopedData (RFC 5083, `smime-type=authEnveloped-data`)
    can't be opened by Kontext (node-forge can't do it); the mail then says that it can't
    be decrypted.
  - The browser verifies EC signatures on the curves WebCrypto knows (P-256, P-384,
    P-521); one with other keys (such as Brainpool or Ed25519) is shown by the mail as “not
    verifiable”, not as forged. Kontext can't encrypt to an EC certificate (ECDH, RFC 5753);
    node-forge only knows RSA.

## Order { #reihenfolge }

1. Baseline protection: lock on mails, check in the company admin, instructions.
2. Personal keys and PGP: read, sign, encrypt.
3. “Send confidentially” with the link for recipients without a key.
4. S/MIME for authorities and law firms.
5. Confidential conversations in chat.

All five are implemented; what is open is listed under “Limits and open points”.
