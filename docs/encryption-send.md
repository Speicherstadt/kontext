---
title: "Send confidential mail to anyone"
description: >-
  One switch encrypts a mail with PGP, S/MIME or a link with a code, so recipients without a key
  can read it too.
---

# Send confidentially { #baustein-4-vertraulich-senden-fur-alle-empfanger }

One switch for outgoing mail; Kontext picks the way per recipient.

Jump to: [Send](#how) · [Link with code](#link-mit-code) · [S/MIME](#smime) · [Attachments and drafts](#anhange-und-entwurfe) · [Without the lock](#verschlusseln-durch-stalwart)

## Which way each recipient gets { #ways }

1. **Has a PGP key:** [PGP](encryption-mail.md).
2. **Has an S/MIME certificate** (common with authorities and law firms): S/MIME, encrypted and signed in the browser.
3. **Has neither:** a mail with a link, but only once you choose it for them.

The lock in “New mail” is called “Send confidentially”. With PGP and S/MIME it encrypts end to end, on top of the TLS that every mail gets where the other server allows it ([baseline protection](encryption.md#baustein-1-grundschutz-unsichtbar-fur-alles)).

## Send { #how }

!!! warning "Turn it on before you write"

    With the lock off, attachments and drafts go to the server unencrypted. What was on the server until then was there.

1. In “New mail” turn on the lock. The line below the bar says how many get PGP, S/MIME and a link.
2. If a recipient has no key and no certificate, choose in that line: **Find key**, **Send via link with code** or **Send without the lock**.
3. Press “Send”. It waits until one is chosen.

- **Never picked silently:** the line names them (“No key is known for …”). **Find key** searches WKD and keys.openpgp.org, as in Settings.
- **With a link** the line says you pass on the code. A recipient without a key added later is asked about again.

### When a mail goes out as several { #several }

Everyone in Bcc gets an encrypted mail of their own, so no one sees who else got it.

!!! warning "“Undo” and “Schedule send” only work with a single mail"

    Neither works with a link, or when the mail goes out as several: by PGP to some and by S/MIME to others, or one each for Bcc. Then there is no “Undo” period, and “Schedule send” is refused before anything is sent.

If an encrypted mail or a link fails after the first one went out, the others still go, and Kontext names who got none. Send it to these addresses again.

## Link with code { #link-mit-code }

Without a key or certificate, the recipient gets a link and needs a code.

!!! warning "A link does not keep content from your server's operator"

    The mail with the link is an ordinary mail and is stored like any other, also in your “Sent”. For content the operator of the server must not read, use a key (OpenPGP or S/MIME) or a confidential chat.

1. Your browser encrypts text, HTML and attachments with a new key. The key is part of the link.
2. After sending you see a **code** (eight characters, “K7QP-2MXR”). Pass it on another way (phone, text message, in person).
3. The recipient opens the page without signing in, enters the code, reads, downloads and replies there.

- **You pass the code on:** Kontext does not send it, not by SMS either.
- **Five wrong attempts** lock the message; a new code reopens it.
- **Replies** are encrypted the same way. Page and mail address the recipient formally (German “Sie”).
- **As the sender,** the page only names an address you are allowed to send as, with its name.
- **Links in the message** show their target and are checked as in any mail ([Where a link leads](mail-security.md#links)).

### Opened, answered, withdrawn { #status }

- **“Sent confidentially”** (mail sidebar) shows whether it was opened and answered, and content and replies (only after unlocking your key).
- **Notification** on first opening and on every reply, if your notifications are on.
- **Validity:** 30 days, or 7 or 90 as chosen when sending; then the server deletes the message. You can withdraw it at any time.

## S/MIME certificates { #smime }

- **Your own** comes as a .p12 file from a certificate authority, added under *Settings → Encryption*.
- **Storage:** the server keeps the file as it is, encrypted with its password, which only the browser gets. It stays open until reload; “Keep unlocked” doesn't apply.
- **Only a certificate, no PGP key?** You can send to S/MIME recipients; PGP and links need the PGP key.
- **Others' certificates** Kontext remembers from their signed mails: only for the sender's address, only with a confirmed sender, never in place of an imported one.
- **Or from a file** (.cer, .pem). Expired ones don't count.
- **Search DNS** (*Settings → Encryption*) finds an address's certificate in its domain, only from a DNSSEC-signed answer and only if it belongs to the address. No authorities' directories are searched.

### What an incoming mail says { #incoming }

S/MIME mails are decrypted and verified in the browser, and the mail says who vouches for the signature.

| The mail says | Meaning |
| --- | --- |
| “confirmed by …, not revoked” | a recognized authority vouches and says it is not revoked |
| “confirmed by …” | a recognized authority vouches; revocation could not be checked |
| “self-issued” | nobody else vouches for it |
| “an authority Kontext doesn’t recognize” | nobody Kontext knows vouches for it |
| “has expired” | the certificate or its authority has expired |
| “isn’t meant for email” | the certificate was issued for something else |
| “has been revoked” (in red) | don’t trust the signature |
| “not verifiable” | a signature type the browser can't check; it is not thereby forged |

Recognized: the authorities Mozilla lists, the company's own, and those set by the operator (`SMIME_ROOTS`, for example the root of a public administration). Only the sender's certificate is checked for revocation, not the intermediate authorities.

### Your company's own authorities { #authorities }

1. Open *Company admin → S/MIME authorities*.
2. Choose “Add an authority's certificate” and pick the file (.cer, .crt, .pem; PEM or DER), root or intermediate.

You see name, issuer, validity and fingerprint. Only currently valid certificates of an authority (CA), at most 100. An intermediate entered here counts as an anchor: certificates below it are confirmed even if their root is unknown.

![Company admin, S/MIME authorities: a root with validity and fingerprint](screenshots/smime-authorities.png)

## Attachments and drafts { #anhange-und-entwurfe }

!!! warning "Drafts are not saved while the lock is on"

    If you leave the mail, for example for the calendar, Kontext asks first, and what you wrote is gone then. **Signing out, also after inactivity, does not ask.**

- **Attachments and images** stay in the browser until encrypted with the mail; only the finished encrypted mail goes to Stalwart.
- **Also** files from “Attach from Documents”, the link, and attachments forwarded from an opened encrypted mail. The mail with the link itself takes no attachments or images.
- **Size:** attachments and images together up to 25 MB. The encrypted mail is about 1.8 times as large, and the browser holds it in memory.
- **“Save as draft”** is hidden, also under “More actions”.

### Turning the lock on late or off { #switching }

!!! warning "What was on the server was there"

    Already uploaded attachments are fetched into the browser and the previous draft, which held them and the text unencrypted, is deleted. But they were on the server.

- **Turning on** deletes the previous draft, even while one is being saved. If the server does not delete it, the switch goes off again and Kontext says so.
- **Connection lost while saving:** Kontext may not learn that the server kept a draft; it stays in “Drafts” until you delete it.
- **Already on the server** (attachments of a forwarded unencrypted mail, or “Forward as attachment”) is loaded from there; nothing is uploaded again.
- **Turning off:** the mail is saved as a draft, and files go to Stalwart as usual on the next save or when sending.

## Without the lock: Stalwart can encrypt { #verschlusseln-durch-stalwart }

This is not end-to-end encryption: the server receives the mail unencrypted, and your copy in “Sent” stays unencrypted.

The company admin can turn on “Automatically encrypt mail to recipients with a known key” (*Settings → Company → Email security*). Mail to outside then goes out encrypted when Stalwart knows the recipient's key.

!!! warning "Without a key it goes out unencrypted"

    Without a key the mail goes out as before, unencrypted by Stalwart. Kontext sets no per-recipient requirement that would reject it.

- **Who:** every recipient outside your own domains whose key (OpenPGP or S/MIME) Stalwart knows gets an own encrypted copy.
- **Keys** are listed below the switch. Paste one, or enter only the address and let Stalwart search (Web Key Directory of the recipient's domain or keys.openpgp.org; it keeps the key up to date).
- **Learned:** Stalwart also learns keys from mail arriving from outside with a key. Each can be removed. It doesn't search for unknown recipients.

## S/MIME: open points { #smime-offen }

- **No LDAP search** in authorities' directories, only SMIMEA in DNS and certificates from signed mails. Deliberately not planned ([why](architecture-encryption.md#kein-ldap)).
- **Revocation lists** only over http/https, and only for the sender's certificate.
- **AuthEnvelopedData** mails can't be opened; the mail then says it can't be decrypted.
- **Some curves** (Brainpool, Ed25519) show as “not verifiable”. Kontext can't encrypt to an EC certificate.
