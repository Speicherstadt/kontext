---
description: >-
  Encryption in Kontext: TLS with MTA-STS and DANE, encrypted disk and backups,
  OpenPGP and S/MIME in the browser, “Send confidentially” via link and end-to-end encrypted
  chat – the concept in layers.
---

# Encryption

How Kontext protects mail, chat, tasks and files, in layers. Not everything has to be end-to-end encrypted: Kontext
runs on the business's own server, and many features (search, rules, notifications with text, tasks from mails) need a
server that can read the content. End-to-end encryption is there where it counts: toward the outside and for selected
confidential conversations.

All five building blocks are implemented ([Roadmap](https://github.com/Speicherstadt/kontext/blob/main/ROADMAP.md)).
{ #reihenfolge }

How they work inside: [Architecture → Encryption](architecture-encryption.md).

## What it protects against { #wovor-geschutzt-wird }

| Threat | Example | Building block |
| --- | --- | --- |
| Eavesdropping in transit | open Wi-Fi, other mail servers along the way | 1 |
| Stolen disk or backup | server theft, backup at the service provider | 1 |
| Confidential data going out | medical findings, tax documents, payslips | 2, 3, 4 |
| Confidential data inside | HR matters that even the admin shouldn't read | 5 |

Confidential data going out concerns customers, authorities and tax advisors (GDPR (DSGVO) Art. 32, professional
secrecy § 203 StGB).

Not protected – and not the goal:

- a device that is already in someone else's hands and unlocked (the longer a key stays unlocked there, the more it can
  read: [Keeping the key unlocked](#entsperrt-lassen));
- whoever is administrator on the server can read everything except what is end-to-end encrypted.

## Building block 1: baseline protection – invisible, for everything { #baustein-1-grundschutz-unsichtbar-fur-alles }

- **In transit:** the app and server only talk over HTTPS. For mail to other servers, Stalwart requires encryption where
  the recipient promises it (MTA-STS, DANE), and otherwise attempts it (STARTTLS). Incoming, Stalwart accepts encrypted
  connections.
- **At rest:** the server's disk is encrypted (LUKS or similar) and backups are stored encrypted (e.g. restic). This
  covers Stalwart's mailboxes, Kontext's database (chat, tasks) and the chat's files; the
  [installation](installation.md) describes it. In addition, Stalwart encrypts mail and files itself with a server key
  that isn't stored in its database, and compresses them
  ([Encrypting storage](installation.md#speicher-verschlusseln)); the setup command turns this on.
- **Visible:** next to “Show details”, a mail shows whether it arrived at your own server encrypted. Mail that arrived
  unencrypted is marked yellow; what originated on the server itself (invitations, mail between colleagues) shows
  nothing.
- **Checked:** the company admin (“Email security”) shows, per domain, MX, SPF, DMARC, MTA-STS including the policy
  mode, TLS-RPT and DANE (TLSA with DNSSEC) and whether Kontext runs over HTTPS, each with what needs to be done. The
  encrypted disk can't be seen from there; the page links to the instructions.

## Building block 2: one key per person { #baustein-2-ein-schlussel-pro-person }

Each person has a personal OpenPGP key (Curve25519) that they use to sign and decrypt mail, and that also carries
confidential chats (building block 5).

- **Creating:** under *Settings → Encryption*, in the browser, as a key that GnuPG and Thunderbird can also read. Or
  you bring an existing one (e.g. from Thunderbird) and import it with its existing passphrase.
- **Storing:** the secret part only leaves the browser encrypted, with a passphrase only the person knows, and is
  stored that way on the Kontext server so it is available on all devices. The server can't open it. In the browser,
  after unlocking, it stays in the tab's memory; for longer only if you choose so ([below](#entsperrt-lassen)).
- **Recovering:** when creating it, you get a recovery code to print out (24 characters of letters and digits that
  can't be confused with each other). With the code you can set a new passphrase. **Without both, the key is lost – and
  with it, whatever was encrypted to it.**
- **Unlocking with a passkey:** [below](#mit-passkey-entsperren).
- **Distributing:** the public part goes along with every mail from the key's address, can be downloaded and is found
  via WKD – if `openpgpkey.firma.de` points to the Kontext server, Thunderbird and others find it on their own.
- **Other people's keys:** Kontext picks them up when you open a mail (only for the sender address, and only if the mail
  really comes from there), looks them up via WKD and on keys.openpgp.org, and accepts them by hand or as a file.
    - They are stored per person on the server, with source and fingerprint.
    - If a different key comes for a known address, this is shown clearly next to it. A key from a mail never replaces
      one that someone imported or looked up.

### Keeping the key unlocked { #entsperrt-lassen }

Under *Settings → Encryption*, “Keep unlocked” sets per device how long your own key stays unlocked: “Until reload”
(the default, nothing is stored), “8 hours” or “Until sign-out”.

- **With the longer ones,** the unlocked key is kept encrypted in the browser, so it survives a reload, an app update
  or a new tab. All tabs share it, and a new choice in one tab applies to the others. Nothing of it goes to the server.
- **Locking:** “Lock now” (in the card and next to the lock of an encrypted mail), signing out (also when the session
  has ended elsewhere) and the end of the period remove it and lock every tab. Going back to “Until reload” only
  removes it; open tabs stay unlocked until reload. Deleting the key removes it and locks this tab. Without IndexedDB,
  it stays at “Until reload”.
- **The risk:** whoever has the device unlocked in hand can read your encrypted mails and confidential chats during that
  time; the protection above doesn't cover that either.
- **On disk:** during the period, whoever gets at the browser profile (a copy of an unencrypted disk, a backup, malware
  running as the same user) or runs script in Kontext's origin can open your key. It can stay on disk for a while after
  it is deleted. **Choose the longer periods only on your own device with disk encryption (FileVault, BitLocker,
  LUKS).**
- **Limits:** only for the PGP key, not for the S/MIME certificate.

### Unlocking with a passkey { #mit-passkey-entsperren }

Under *Settings → Encryption*, “Unlock with passkey” lets a passkey of your Kontext account open your own key instead
of the passphrase:

- at an encrypted mail and when sending (“Unlock with passkey” comes first, the passphrase stays below it);
- right after signing in with that passkey, without another dialog.

Setting up and changing:

- Once with the passphrase (or with the key already unlocked), then choose the passkey; each further passkey gets its
  own copy.
- A new passphrase keeps the passkey copies valid. Deleting the key, or replacing it with another one, removes them
  all; “Remove” takes one away.
- **Deleting a passkey under *Password and security* doesn't remove its copy:** the passkey may still be on your device
  and still open the key, so remove it here too.
- **Whoever can use your passkey** (your device unlocked, with your fingerprint or PIN) can open your key with it.

Limits:

- Shown only where the browser offers the needed WebAuthn extension (PRF); a browser that can't tell shows it and says
  so if the passkey gives no secret.
- Passkeys stored by the platform (password manager of the browser or the phone) usually work; on a security key only
  passkeys created with PRF can. Kontext asks for it on every new passkey, so one added before this may have to be added
  again.
- Only for the PGP key, not for the S/MIME certificate.

## Building block 3: PGP in mail { #baustein-3-pgp-in-mails }

- **Reading:** an encrypted mail shows “Encrypted” – in the list with a lock instead of a preview. After unlocking your
  own key (until reload, or as long as [chosen](#entsperrt-lassen)), the app decrypts it in the browser and shows text
  or HTML (without images from the internet) and attachments to download. In a mail from outside, risky attachments
  carry the same warning as in any other mail ([Risky attachments](architecture-mail-attachments.md#riskante-anhange)).
- **Signatures:** verified with the sender's known key – “Signed by … – verified”; if it doesn't match, a red warning;
  if their key is missing, a notice. Mails that are only signed are verified the same way.
- **Sending:** the lock in the “New mail” window encrypts to all recipients and to yourself (so the copy in “Sent”
  stays readable) and signs.
    - It works if you have your own key for the sender address and know one for every recipient; otherwise it says for
      whom one is missing.
    - Your own address among the recipients is one like any other: it stays in “To” or “Cc”, and the mail arrives in your
      inbox, encrypted to your own key (or your S/MIME certificate, if that belongs to the sender address). If nothing
      would go out to any of the addresses, Kontext says so and the mail stays open.
    - The server only sees encrypted data. Drafts are not saved.
    - Everyone in Bcc gets an encrypted mail of their own, so no one sees who else got it.
    - “Undo” and “Schedule send” apply here too, unless the mail goes out as several: by PGP to some and by S/MIME to
      others, or one each for Bcc. Then there is no “Undo” period, and “Schedule send” is refused before anything is
      sent. If one of the mails fails after the first went out, Kontext names who got none.
- **Replying and forwarding:** a reply to an encrypted mail is also encrypted, unless only Stalwart encrypted it
  ([below](#auf-dem-server-verschlusselt-ablegen)). If the mail was opened here, its text is quoted, and when
  forwarding, content and attachments go along (never the encrypted parts); otherwise Kontext says you have to open it
  first. Opened mails show the beginning of their text in the list and conversation instead of “Encrypted”.
- **Subject:** encrypted as well (as Thunderbird does it); outside it only says “Confidential message”. Once a mail has
  been opened, the list, view and reply show the real subject. Applies to PGP and S/MIME.
- **Sign only:** “Sign” in the “New mail” window signs the mail without encrypting it – readable for everyone, but
  provably from you and unchanged. It uses the S/MIME certificate if there is one for the address (every mail program
  verifies that without further ado), otherwise the PGP key.

### Storing encrypted on the server { #auf-dem-server-verschlusselt-ablegen }

Under *Settings → Encryption*, “Store emails encrypted on the server” makes Stalwart encrypt every new mail to your own
key before storing it. Whoever gets hold of the disk or backup reads nothing, not even the administrator. Kontext opens
these mails like any PGP mail after unlocking.

- **What gets encrypted:** only mails that arrive afterwards. What is already there stays as it is. “Also encrypt emails
  stored by mail programs or an import” adds mails that come in via IMAP (for example “Sent” from Thunderbird) or via
  import. Drafts and the copy in “Sent” that Kontext stores when sending are never encrypted by Stalwart.
- **Stays readable:** sender, recipients, date and **subject**. Stalwart rejects a hidden subject for this encryption.
- **What it says:** such a mail shows “Encrypted on the server” instead of “Encrypted”, and replying to or forwarding it
  starts without the lock, as the sender sent a normal mail. **The quoted text then lies unencrypted in Drafts and
  Sent, like any reply.** Once the opened content shows that the sender encrypted it, it shows “Encrypted” and the
  answer has the lock ([how it decides](architecture-encryption.md#vom-server-oder-vom-absender)).
- **Before opening,** a mail marked that way may really come from the sender; then nothing is quoted, and you can switch
  the lock on by hand. S/MIME mails that were encrypted and then signed, and inline PGP with attachments, are also
  wrapped by Stalwart: their answer starts without the lock and quotes nothing readable.
- **Limits:** search, rules, the assistant and the agents can't see into these mails. **Without the secret key (or the
  recovery code) they are lost.**
- **Deleting your key** (also to create a new one): Kontext turns this off first, so Stalwart doesn't encrypt for a key
  nobody has anymore, and removes the key from Stalwart (at most five keys per account); with the new one you turn it
  back on. If Stalwart still encrypts for a key other than the current one, the card warns, and the switch can be turned
  off even without a key.
- **Shared mailboxes** stay unencrypted. They have no settings of their own and are read by several people; a personal
  key doesn't fit there.

## Building block 4: “Send confidentially” – for all recipients { #baustein-4-vertraulich-senden-fur-alle-empfanger }

One switch for outgoing mail; Kontext picks the way per recipient:

1. **Has a PGP key** → PGP (building block 3).
2. **Has an S/MIME certificate** (common with authorities and law firms) → S/MIME, encrypted and signed in the browser.
3. **Has neither** → a mail with a link, but only once you choose it for them.

In the “New mail” window the lock is called “Send confidentially”. It encrypts end to end, on top of the TLS in transit
that every mail gets where the other server allows it
([building block 1](#baustein-1-grundschutz-unsichtbar-fur-alles)). The line below the bar says how many recipients get
PGP, S/MIME and a link.

### S/MIME certificates { #smime }

- **Your own certificate** comes as a .p12 file from a certificate authority, under *Settings → Encryption*. The server
  keeps the file as it is, encrypted with its password, which only the browser gets. It stays open until reload; “Keep
  unlocked” doesn't apply to it. If you only have a certificate and no PGP key, you can send confidentially to S/MIME
  recipients; PGP and links need the PGP key.
- **Other people's certificates:** Kontext remembers them from their signed mails (only for the sender's address, only
  from a mail with a confirmed sender, and never in place of an imported one), or you take them from a file (.cer,
  .pem). Expired ones don't count.
- **Finding:** under *Settings → Encryption*, “Search DNS” looks for an address's certificate in its domain (only from a
  DNSSEC-signed answer and only if it belongs to the address). Kontext doesn't search directories of individual
  authorities.
- **Incoming** S/MIME mails are decrypted and verified in the browser, and the mail says who vouches for the signature:

| The mail says | Meaning |
| --- | --- |
| “confirmed by …, not revoked” | a recognized authority vouches and says it is not revoked |
| “confirmed by …” | a recognized authority vouches; revocation could not be checked |
| “self-issued” | nobody else vouches for it |
| a warning | unknown authority, expired certificate, or one not meant for mail |
| red | revoked |
| “not verifiable” | a signature type the browser can't check; it is not thereby forged |

Recognized are the authorities Mozilla lists, the company's own (below) and those set by the operator (`SMIME_ROOTS`,
for example the root of a public administration). Only the sender's certificate is checked for revocation, not the
intermediate authorities.

**Recognized authorities in the company admin** (*Company admin → S/MIME authorities*): add an authority's certificate
(root or intermediate, .cer/.crt/.pem, PEM or DER) and see name, issuer, validity and fingerprint. Only currently valid
certificates of an authority (CA), at most 100. An intermediate authority entered here counts as an anchor:
certificates below it are confirmed even if their root is unknown.

![Company admin, S/MIME authorities: a root with validity and fingerprint](screenshots/smime-authorities.png)

### Link with code { #link-mit-code }

Without a key or certificate, the recipient gets a link and needs a code.

1. Your browser encrypts text, HTML and attachments with a new key. The key is only in the link; the Kontext server only
   keeps encrypted data.
2. After sending you are shown a **code** (eight characters, “K7QP-2MXR”). Pass it on another way (phone, text message,
   in person); Kontext does not send it, not by SMS either. Five wrong attempts lock the message; a new code reopens it.
3. The recipient opens the page without signing in, enters the code, reads, downloads attachments and replies there; the
   reply is encrypted the same way. The page addresses them formally (German “Sie”), as does the mail.

- **As the sender,** the page only names an address you are allowed to send as, with its name.
- Links in the message show their target and are checked as in any mail ([Where a link leads](mail-security.md#links)).
- Under **“Sent confidentially”** (in the mail sidebar) you see whether it was opened and answered, and read the content
  and replies (only after unlocking your key). On first opening and on every reply, a notification comes.
- Links are valid for 30 days, or 7 or 90 as chosen when sending; then the server deletes the message. You can withdraw
  it at any time.
- With links there is no “Undo” period, and “Schedule send” is refused before anything is sent.

**The link is never picked silently:** if a recipient has no key and no certificate, the line names them (“No key is
known for …”) and offers **Find key** (WKD and keys.openpgp.org, as in Settings), **Send via link with code** and
**Send without the lock**; “Send” waits until one is chosen. Once the link is chosen, the line says that the recipients
get a link and you pass on the code. A recipient without a key added later is asked about again.

### Encryption by Stalwart { #verschlusseln-durch-stalwart }

Without the lock in the “New mail” window, Stalwart encrypts on its own if the company admin turns it on under
*Settings → Company → Email security* (“Automatically encrypt mail to recipients with a known key”). Every mail to a
recipient outside your own domains whose key (OpenPGP or S/MIME) Stalwart knows then goes out as its own encrypted
copy; **without a key it goes out as before, unencrypted by Stalwart.** Kontext sets no per-recipient requirement that
would reject such a mail.

The keys are listed below the switch. You paste one in, or enter only the address and let Stalwart search (Web Key
Directory of the recipient's domain or keys.openpgp.org; Stalwart then keeps the key up to date). Stalwart also learns
keys from mails that arrive from outside with a key. Each one can be removed. Stalwart doesn't search for unknown
recipients.

## Building block 5: confidential conversations in chat { #baustein-5-vertrauliche-unterhaltungen-im-chat }

Day to day, the chat is protected by building block 1, with search, notifications and cards. Direct messages and
channels can be marked as **confidential** when they are created (“New message” → “Confidential – end-to-end
encrypted”).

- **Keys:** each member needs their own (building block 2); otherwise the server refuses to create the conversation,
  and likewise refuses adding someone without one. A confidential direct message is a different one from the usual one
  with the same people.
- **What is encrypted:** message text (also thread replies and edits), photos and files, signed with your own key. The
  server only accepts encrypted text in such channels; not even the admin can read along. Files are only “encrypted” to
  the server; names and types are inside the message. Photos have no small thumbnails and are downsized before upload.
- **Calls** are end-to-end encrypted too; the call says “End-to-end encrypted” once it is. Calling and answering there
  need an unlocked key; meetings via a link stay as before.
- **Continue confidentially:** from the channel menu of an existing direct message or channel. Kontext creates a new
  confidential conversation with the same members and posts a link to it in the old one. **The old history stays
  where it is, unencrypted:** the server already knew it.
- **A member's new key:** Kontext remembers each member's key the first time in “Other people’s keys”. If it differs
  later, a notice above the conversation says whose key is new, with the fingerprint to compare; only “Confirm new key”
  accepts it. That way you notice if someone slips in a key.
- **Reading:** after unlocking your own key. If a signature doesn't match the sender, this is shown below the message.
- **What you give up:** no search, only “Confidential message” in notifications and the channel list, no cards (they
  would be readable), tasks from a message only with a reference. Whoever joins later reads from then on.

## Limits and open points { #grenzen-und-offene-punkte }

What Kontext deliberately doesn't protect, or can't do (yet):

- **Search** finds encrypted mails only by sender and date, not by content or subject; rules see neither. Confidential
  chat messages aren't searchable at all, since the server can't read the text.
- **The server still sees,** in confidential chat: who is a member, who writes when, who is mentioned, who reacts and
  how large files are – just not what they say.
- **Trust in colleagues' keys:** their public keys are delivered by your own server. The notice on a new key (compare
  the fingerprint) keeps it from slipping in a foreign one; the very first time, Kontext trusts what it gets.
- **Meetings via a link** (with guests without an account) are not end-to-end encrypted; guests have no key.
- **Opened mails only until reload or sign-out:** text and subject of an opened encrypted mail stay only in the tab's
  memory; after a reload it says “Encrypted” again until you open it. The S/MIME certificate stays unlocked only until
  then, and so does the key unless [“Keep unlocked”](#entsperrt-lassen) keeps it across a reload, never past signing
  out.
- **The copy for reading without a network** ([installed app](architecture-app.md#ohne-netz)) holds normal mails,
  appointments and contacts on the device, protected by the device's lock and disk encryption, not by a key of
  Kontext's own (it would have to lie beside it). Encrypted mails and what was decrypted never get into it.

### Attachments and drafts while sending confidentially { #anhange-und-entwurfe }

**Attachments and images** stay in the browser until they are encrypted with the mail; only the finished encrypted mail
goes to Stalwart. This also applies to files from “Attach from Documents”, to the link and to the attachments that go
along when forwarding an opened encrypted mail. The mail with the link itself takes no attachments and no images.

- **Turned on later:** already uploaded attachments are fetched into the browser and the previous draft, which held
  them (and the text) unencrypted, is deleted. **What was on the server until then was there** – if you write
  confidentially, turn it on first.
- **Turned off again:** the files go to Stalwart as usual the next time the draft is saved or when sending.
- **What is already on the server** (attachments of a forwarded unencrypted mail, or a mail sent with “Forward as
  attachment”) is loaded from there for encryption; nothing is uploaded again.
- **Size:** attachments and images together up to 25 MB. The encrypted mail is about 1.8 times as large, and the
  browser holds it in memory.

**Drafts:** while the switch is on, no draft is saved on the server.

- If you leave the mail, for example for the calendar, Kontext asks first, and what you wrote is gone then. **Signing
  out, also after inactivity, does not ask.** “Save as draft” is hidden, also under “More actions”.
- Turning it on deletes the previous draft, even while one is being saved; if the server does not delete it, the switch
  goes off again and Kontext says so.
- If the connection drops while saving, Kontext may not learn that the server kept a draft; that one stays in “Drafts”
  until you delete it.
- Turned off again, the mail is saved as a draft.

### S/MIME, open { #smime-offen }

- No search in authorities' directories (LDAP), only SMIMEA in DNS and certificates from signed mails. Deliberately not
  planned ([why](architecture-encryption.md#kein-ldap)).
- Revocation lists are only loaded over http/https, and only for the sender's certificate.
- Mails encrypted with AuthEnvelopedData can't be opened; the mail then says that it can't be decrypted.
- Some curves (such as Brainpool or Ed25519) show as “not verifiable”. Kontext can't encrypt to an EC certificate.
