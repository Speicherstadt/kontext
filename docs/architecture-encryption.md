---
description: >-
  How encryption works inside: transport check, own keys in the browser and on the server, passkey unlocking,
  storage encryption by Stalwart, S/MIME trust and revocation, confidential links and confidential chat.
---

# Encryption

What it does and what it protects against: [Encryption](encryption.md). Here is how.

## Transport and checks { #transport }

- **“Arrived encrypted”:** from the topmost `Received` line, the protocol after `with` (RFC 3848: `ESMTPS`, `ESMTPSA`;
  `src/lib/transport.ts`). The line comes raw (`header:Received:all`): JMAP doesn't return `Received` as text
  (RFC 8621 §4.1.2), and Stalwart 1.0 otherwise rejects the whole query (`src/jmap/header-form.ts` checks all headers
  Kontext requests).
- **Domain check:** queried via DNS-over-HTTPS (`DOH_URL`, otherwise Cloudflare; `compose.yaml` doesn't pass the
  variable through on its own, see [Settings](installation-reference.md#der-kontext-server)), which also says whether an answer is
  signed (`server/company/security.ts`).

## Own keys { #eigene-schlussel }

- **Key:** OpenPGP.js, Curve25519 as a v4 key.
- **On the server,** the secret key is stored encrypted: with the passphrase, with the recovery code and once per
  passkey.
- **Distribution:** every mail from the key's address carries an `Autocrypt` header; Kontext serves WKD at
  `/.well-known/openpgpkey/<domain>/hu/<hash>`.
- **Other people's keys** (table `pgp_keys`, per person): from the `Autocrypt` header only if DMARC, SPF or DKIM
  confirms the sender (`fromSender` in `src/lib/sender-check.ts`); looked up via WKD of the recipient's domain and on
  keys.openpgp.org (from the server, only https to the internet). A key from a mail never replaces an imported or
  looked-up one (`server/kept-keys.ts`): otherwise a forged sender could swap the key used to verify signatures and
  encrypt replies.

## Keeping the key unlocked { #entsperrt-lassen }

With “8 hours” or “Until sign-out”, the browser makes an AES-GCM key that can't be exported (WebCrypto,
`extractable: false`), encrypts the unlocked key with it and keeps both in IndexedDB with the end of the period
(`src/lib/kept-key.ts`).

“Can't be exported” means: scripts can't read the AES key's bytes, but the browser may store them unencrypted in its
profile on disk, and they can stay there for a while after deletion (Web Cryptography API, security considerations).

## Unlocking with a passkey { #passkey }

- The WebAuthn extension [PRF](https://www.w3.org/TR/webauthn-3/#prf-extension) (Level 3) lets a passkey compute a
  32-byte secret from a fixed input (SHA-256 of `kontext pgp unlock v1`) that only the browser receives; the signed
  answer never contains it.
- From it the browser derives a passphrase (HKDF-SHA-256, bound to the passkey's credential ID) and locks the key a
  third time with it, as with the recovery code. It locks the key, not the passphrase, so a new passphrase keeps the
  copy valid.
- The server keeps one copy per passkey (`pgp_own_passkeys`, by credential ID) and, as with the other two, accepts only a
  locked copy of your own key. Neither the PRF secret nor the passphrase derived from it leaves the browser
  (`src/lib/prf.ts`, `src/features/pgp/passkey-unlock.ts`).
- The PRF secret of a sign-in stays only in the tab's memory until your key has loaded, and is overwritten right after.
- Whether the browser offers it: `extension:prf` in `PublicKeyCredential.getClientCapabilities()`; browsers without
  that method get the item. On a security key this is CTAP `hmac-secret`.

## PGP mail { #pgp-mails }

- **Reading:** PGP/MIME (`multipart/encrypted`, RFC 3156) or embedded PGP. The app loads the whole mail, decrypts it in
  the browser and parses the inner part (postal-mime), HTML sanitized. Signed-only mails are `multipart/signed`.
- **Sending:** the app builds the whole mail as MIME, encrypts it and sends it through Stalwart (`Email/import`,
  `EmailSubmission`, `src/jmap/send-raw.ts`).
- **Opened mails** are kept only in memory (`src/mail-core/opened-mails.ts`).
- **Subject:** Protected Headers, inside the encrypted part (`protectHeaders`, `src/lib/mime.ts`).
- **Sign only:** `signMail`, `smimeSignedMail`.

## Storage encryption by Stalwart { #speicherverschlusselung }

- Stalwart encrypts with the public part of your own key before storing (Stalwart 1.0.2,
  `AccountSettings.encryptionAtRest`; the option “also encrypt” is `encryptOnAppend`). Kontext registers the key with
  Stalwart (`x:PublicKey`) if it is missing there.
- It writes PGP/MIME per RFC 3156 (`crates/crypto/src/pgp/encrypt.rs`); sender, recipients, date and subject stay
  readable outside (`src/jmap/encryption-at-rest.ts`).
- Drafts and the copy in “Sent” are never encrypted (`crates/email/src/message/ingest.rs`, Stalwart 1.0.1). Stalwart
  rejects the hidden subject (`validate_encryption_at_rest` in `crates/jmap/src/registry/mapping/public_key.rs`).
- **Prerequisite:** Stalwart's server-wide switch `atRestEnable` (settings `Encryption`) is on; it is by default.

### Encrypted by Stalwart or by the sender? { #vom-server-oder-vom-absender }

- Stalwart's hull says "OpenPGP/MIME message (Automatically encrypted by Stalwart)" in its preamble
  (`crates/crypto/src/pgp/encrypt.rs`), and Stalwart does not wrap a PGP/MIME or S/MIME mail that arrived encrypted
  (`crates/email/src/message/ingest.rs`). Kontext reads the preamble (`encryptedByStalwart`, `src/lib/pgp-mail.ts`).
- **The content decides:** the preamble stands outside the cipher text, so a sender or anyone on the way could add it.
  Stalwart never signs and always writes the same literal packet inside (binary, no file name, time 0; `LITERAL_FIELDS`
  in `crates/crypto/src/pgp/encrypt.rs`), which no one on the way can change. So once the mail is opened and its content
  carries a signature or another literal packet, Kontext takes it as encrypted by the sender
  (`onlyStalwartEncrypted`, `src/features/pgp/raw-mail.ts`; `sealedLikeStalwart`, `src/lib/pgp-mail.ts`).
- A mail not opened yet is not quoted, so an added preamble can only make the answer start without the lock.
- Stalwart also wraps an S/MIME mail that was encrypted and then signed, and inline PGP with attachments
  (`crates/crypto/src/mime/protection.rs`).

## S/MIME { #smime }

- Encrypted with AES-256 and signed with SHA-256 in the browser (`src/lib/smime.ts`, node-forge).
- **RSA signatures of received mail** are verified not by node-forge but by WebCrypto: node-forge up to 1.4.0 also
  accepts forged signatures there (GHSA-86w9-cpqp-85rv, still without a fixed version); `bun audit` therefore skips this
  one advisory.
- **Signatures** detached or enveloped; RSA and EC keys (ECDSA on P-256, P-384 and P-521, RFC 5753; the value as
  `Ecdsa-Sig-Value` per RFC 3279 §2.2.3, converted to r‖s for WebCrypto, `src/lib/smime-cert.ts`). Whether signed first
  and then encrypted or the other way around doesn't matter (RFC 8551 §3.7).
- **Own certificate:** the .p12 file stays on the server (`server/smime/`).
- **DNS:** SMIMEA (RFC 8162).

### Trust and revocation { #vertrauen }

`server/smime/trust.ts` checks the chain (with the intermediate certificates from the signature) up to a recognized
authority – those Bun ships (Mozilla's list), the company admin's and your own from `SMIME_ROOTS` (a PEM file) –,
whether the certificate is valid and meant for mail, and asks the authority via OCSP whether it has been revoked. The
answer only counts with a valid signature from the authority.

**Revocation lists (CRL),** if the certificate names no OCSP service or it gives no usable answer
(`server/smime/crl.ts`):

- Downloaded from the address in the certificate (CRL Distribution Points, RFC 5280 §4.2.1.13): only http/https, only
  hosts on the internet, at most 10 MB and 15 seconds.
- Accepted if from the issuing authority (name and signature), current (`nextUpdate` not passed), no delta or indirect
  list and no unknown critical extension (§5.2). If the list names its own address (Issuing Distribution Point, §5.2.5),
  it must be the one from the certificate; otherwise a different part of the same authority's lists could be slipped in.
- If the serial number is in it, the certificate is revoked, otherwise “not revoked”.
- Each list stays in memory until its `nextUpdate`, at most one day and at most 100 lists; one that couldn't be loaded
  is requested again after ten minutes.
- Without OCSP and without a usable list, it stays at “confirmed by …”.

**Company authorities:** table `smime_authorities` (`server/smime/authorities.ts`). They apply in addition to Mozilla's
list and `SMIME_ROOTS`; after a change, earlier verification results no longer apply.

### Why no LDAP { #kein-ldap }

LDAP talks over its own TCP connections (port 389, with TLS 636), which a customer server often isn't allowed to open
to the outside. It would need an LDAP client as a new dependency (such as `ldapts`; the tech stack lists none) or a
custom BER client. Each authority has a different directory (host, base DN, search attribute `mail`, attribute
`userCertificate;binary`), which the company admin would have to maintain per authority, and many only hand out
certificates after signing in or not at all. For small businesses, an authority's certificate usually comes with its
first signed mail, so the benefit isn't worth the effort.

### Open S/MIME points { #offen }

- `ldap://` addresses of revocation lists are not loaded.
- AuthEnvelopedData (RFC 5083, `smime-type=authEnveloped-data`): node-forge can't open it.
- The browser verifies EC signatures on the curves WebCrypto knows. Encrypting to an EC certificate (ECDH, RFC 5753)
  is not possible: node-forge only knows RSA.

## Link with code { #link }

- The sender's browser encrypts with a new AES-GCM key (`src/lib/secure.ts`). The link is `/s/<id>#<schlüssel>`; no
  browser sends the part after `#` to a server. The server keeps only encrypted data (`secure/` next to the database,
  `server/secure/`).
- The server checks the code (scrypt).
- The server checks when the message is created that the sender's address is an identity of one of their mailboxes.
- For “Sent confidentially” the server keeps each message's key encrypted with the sender's personal OpenPGP key.
- The choice of how to send per recipient: `src/features/mail/link-choice.ts`.

## Attachments while sending confidentially { #anhange }

They stay in the browser (`src/lib/held-files.ts`, `use-held-files.ts`). Files from “Attach from Documents” are passed
by the Kontext server to the browser instead of to Stalwart (`POST /api/documents/download`). Stalwart cleans up files
no longer in use on its own. The encrypted mail is about 1.8 times as large (Base64 twice) and goes to Stalwart as one
upload.

## Encryption by Stalwart when sending { #versand-durch-stalwart }

- `Encryption.gatewayEnable` (since Stalwart 1.0.2); Kontext leaves Stalwart's default `opportunistic`
  (`gatewayOutbound`). A per-recipient requirement, where Stalwart rejects the mail without a key (`5.7.5`), is not set.
- The keys are `ExternalPublicKey`. The server's key gets the permissions for them from the
  [setup command](installation.md#einrichtungsbefehl).

## Confidential chat { #chat }

- The browser encrypts each message to the public keys of all members and signs it
  (`src/features/chat/confidential.tsx`, OpenPGP). The server only accepts encrypted text (`fitsConfidential`,
  `server/chat/chat.ts`).
- Photos and files are uploaded encrypted (`kind=sealed`); names, types and the flag that the message uses bold, italic,
  list and link (`format`) are in the encrypted text, never in an open column (`src/lib/sealed-chat.ts`).
- **Calls** use LiveKit E2EE: whoever joins first makes a random key for the call, encrypts it to all members' keys and
  signs it (`src/features/calls/call-key.ts`). The server only passes it on (`sealedKey`, `server/calls/routes.ts`);
  the others only accept it if a member signed it. Each call gets a new one. “End-to-end encrypted” appears as soon as
  LiveKit reports it for your own side.
- A member's key is stored in “Other people’s keys” with source “confidential chat”, valid that way on every device.
