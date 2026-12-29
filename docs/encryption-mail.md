---
title: "Encrypted mail with PGP in the browser"
description: >-
  Read, sign and send PGP mail in Kontext, and let the server store new mail encrypted to your key,
  with what stays readable.
---

# PGP in mail { #baustein-3-pgp-in-mails }

Read and send encrypted mail with [your key](encryption-keys.md).

Jump to: [Send](#send) · [Read](#read) · [Reply](#reply) · [Store encrypted](#auf-dem-server-verschlusselt-ablegen)

## Send encrypted { #send }

1. In “New mail” choose the lock, “Send confidentially”.
2. Check that there is a key for you and every recipient; otherwise it says for whom one is missing.
3. Press “Send”.

- **What it does:** encrypts to all recipients and to yourself (so the copy in “Sent” stays readable) and signs. You need your own key for the sender address.
- **Your own address** among the recipients is one like any other: it stays in “To” or “Cc”, and the mail arrives in your inbox, encrypted to your key (or your S/MIME certificate, if that belongs to the sender address).
- **If nothing would go out** to any of the addresses, Kontext says so and the mail stays open.
- **With the lock on from the start,** text, attachments and subject reach the server only encrypted ([turned on late?](encryption-send.md#switching)). Sender, recipients, date and size stay readable.
- **Bcc:** everyone there gets an encrypted mail of their own.
- **“Undo” and “Schedule send”** only work if [a single mail goes out](encryption-send.md#several).
- **Drafts** are not saved while the lock is on.

Recipients without a key: [Send confidentially](encryption-send.md).

## Sign only { #sign }

“Sign” in “New mail” signs without encrypting: readable for everyone, but provably from you and unchanged. It uses the S/MIME certificate if there is one for the address (every mail program verifies it), otherwise the PGP key.

## Read { #read }

- **Encrypted mail** shows “Encrypted”, in the list with a lock instead of a preview.
- **Unlock** your key (until reload, or as long as [chosen](encryption-keys.md#entsperrt-lassen)); the app decrypts in the browser and shows text or HTML (without internet images) and attachments to download.
- **Risky attachments** in a mail from outside carry the same warning as usual ([Risky attachments](architecture-mail-attachments.md#riskante-anhange)).
- **Signatures** are verified with the sender's known key: “Signed by … – verified”; a mismatch gives a red warning, a missing key a notice. Signed-only mails too.

## Reply, forward, subject { #reply }

- **Reply** to an encrypted mail is encrypted too, unless only Stalwart encrypted it ([below](#auf-dem-server-verschlusselt-ablegen)).
- **If you have opened the mail** since the last reload, its text is quoted, and forwarding takes content and attachments along (never the encrypted parts).
- **If you haven't,** Kontext says you have to open it first.
- **With the lock switched off** (also “Send without the lock”), the quoted text and attachments are sent and kept in “Sent” unencrypted.
- **In the list** and conversation, opened mails show the beginning of their text instead of “Encrypted”.
- **Subject** is encrypted too (as Thunderbird does); outside it only says “Confidential message”. Once opened, list, view and reply show the real subject. Applies to PGP and S/MIME.

## Store mail encrypted on the server { #auf-dem-server-verschlusselt-ablegen }

Stalwart then encrypts mail to your own key when it arrives. Whoever gets hold of the disk or a backup can't read the content of these mails.

Sender, recipients, date and subject stay readable, and so do older mails, drafts and “Sent”. The server receives each mail unencrypted, so this is not end-to-end encryption.

!!! warning "Without the secret key, these mails are lost"

    Without the secret key or the recovery code they cannot be opened. Search can't look into their text afterwards; the assistant and agents see only sender, recipients, date and subject.

1. Open *Settings → Encryption*.
2. Switch on “Store emails encrypted on the server”.
3. Optionally also “Also encrypt emails stored by mail programs or an import”.

- **Only new mail:** what is already there stays as it is.
- **Imports:** the second option adds mail coming in via IMAP (for example “Sent” from Thunderbird) or via import.
- **Never encrypted by Stalwart:** drafts and the copy in “Sent” that Kontext stores when sending.
- **Stays readable:** sender, recipients, date and **subject**. Stalwart rejects a hidden subject for this encryption.
- **Shared mailboxes** stay unencrypted. They have no settings of their own and several people read them.

Kontext opens these mails like any PGP mail after unlocking.

### Replying to such a mail { #stored-reply }

It shows “Encrypted on the server” instead of “Encrypted”, and replying or forwarding starts without the lock, as the sender sent a normal mail.

!!! warning "The quoted text is then unencrypted"

    It lies unencrypted in Drafts and Sent, like any reply.

- **If the sender encrypted it,** once the opened content shows that, it shows “Encrypted” and the answer has the lock ([how it decides](architecture-encryption.md#vom-server-oder-vom-absender)).
- **Before opening,** a mail marked that way may really come from the sender; then nothing is quoted, and you can switch the lock on by hand.
- **Also wrapped by Stalwart:** S/MIME mails encrypted then signed, and inline PGP with attachments. Their answer starts without the lock and quotes nothing readable.

### Delete or replace your key { #delete-key }

!!! warning "Deleting the key makes old encrypted mails unreadable"

    Mails, chats and what is under “Sent confidentially” encrypted to the old key can no longer be opened, not with the recovery code either, unless you still have the key elsewhere. A new key does not help with them.

Kontext first turns the server encryption off, so Stalwart doesn't encrypt for a key nobody has anymore, and removes the key from Stalwart (at most five keys per account). With the new key you turn it back on.

If Stalwart still encrypts for another key, the card warns, and the switch can be turned off even without a key.
