---
title: "Your encryption key: create, recover, unlock"
description: >-
  Create or import your OpenPGP key, keep the recovery code, unlock with a passkey and choose how
  long the key stays unlocked on your device.
---

# Your key { #baustein-2-ein-schlussel-pro-person }

Each person has one personal OpenPGP key (Curve25519) to sign and decrypt mail. It also carries confidential chats.

Jump to: [Create](#creating) · [Lost passphrase](#recovering) · [Keep unlocked](#entsperrt-lassen) · [Passkey](#mit-passkey-entsperren)

!!! warning "Without passphrase and recovery code the key is lost"

    With it, whatever was encrypted to it is lost. Print the recovery code and keep it safe.

## Create your key { #creating }

1. Open *Settings → Encryption* and choose “Create key”.
2. Choose a passphrase that only you know (at least 10 characters).
3. Print or write down the recovery code (24 characters of letters and digits that can't be confused with each other).
4. Confirm “I’ve stored the code safely.” and choose “Save key”.

To bring an existing key (e.g. from Thunderbird), choose “Import existing”, paste the secret key, enter its current passphrase and a new one (at least 10 characters). You then get a recovery code too (steps 3 and 4).

The key is created in the browser and can also be read by GnuPG and Thunderbird.

## Lost your passphrase? { #recovering }

With the recovery code you can set a new passphrase. **Without both, the key is lost – and with it, whatever was encrypted to it.**

## Where the key is kept { #storing }

- **Encrypted only:** the secret part leaves the browser only encrypted with your passphrase, and is stored that way on the Kontext server for all your devices.
- **The server can't open it.**
- **In the browser,** after unlocking, it stays in the tab's memory; for longer only if you choose so ([Keep unlocked](#entsperrt-lassen)).

## Delete your key { #delete }

!!! warning "Deleting the key makes old encrypted mails unreadable"

    Mails, chats and what is under “Sent confidentially” encrypted to it can no longer be opened, not with the recovery code either, unless you still have the key elsewhere.

What happens to encrypted storage on the server: [Delete or replace your key](encryption-mail.md#delete-key).

## Keys of others { #sharing }

- **Your public key** goes along with every mail from the key's address, can be downloaded and is found via WKD.
- **WKD:** if `openpgpkey.firma.de` points to the Kontext server, Thunderbird and others find it on their own.
- **Other people's keys:** Kontext picks them up when you open a mail, only for the sender address and only if the mail really comes from there.
- **Also:** it looks them up via WKD and on keys.openpgp.org, and accepts them by hand or as a file.
- **Stored** per person on the server, with source and fingerprint.
- **A different key** for a known address is shown clearly next to it. A key from a mail never replaces one that someone imported or looked up.

## Keep the key unlocked { #entsperrt-lassen }

!!! warning "Choose longer periods only on your own encrypted computer"

    With “8 hours” or “Until sign-out”, whoever has your unlocked device can read your encrypted mails and confidential chats. Use them only on your own computer with disk encryption.

Disk encryption means FileVault, BitLocker or LUKS. Whoever gets at the browser profile (a copy of an unencrypted disk, a backup, malware running as the same user) or runs script in Kontext's origin can open your key. It can stay on disk for a while after it is deleted.

1. Open *Settings → Encryption*.
2. Under “Keep unlocked” choose “Until reload” (default, nothing is stored), “8 hours” or “Until sign-out”. It applies per device.

With the longer ones, the unlocked key is kept encrypted in the browser, so it survives a reload, an app update or a new tab. All tabs share it, and a new choice in one tab applies to the others. Nothing of it goes to the server.

- **Lock:** “Lock now” (in the card and next to the lock of an encrypted mail), signing out and the end of the period remove it and lock every tab. Signing out counts also if the session ended elsewhere.
- **Back to “Until reload”** only removes it; open tabs stay unlocked until reload.
- **Deleting the key** removes it and locks this tab.
- **Without IndexedDB** it stays at “Until reload”.
- **PGP only:** not for the S/MIME certificate.

## Unlock with a passkey { #mit-passkey-entsperren }

A passkey of your Kontext account can open your own key instead of the passphrase.

!!! warning "Who can use your passkey can open your key"

    That is anyone with your device unlocked and your fingerprint or PIN.

1. Open *Settings → Encryption* and choose “Set up unlock with passkey”.
2. Enter the passphrase once (or have the key already unlocked).
3. Choose the passkey. Each further passkey gets its own copy.

You then use it at an encrypted mail and when sending (“Unlock with passkey” comes first, the passphrase stays below), and right after signing in with that passkey, without another dialog.

- **A new passphrase** keeps the passkey copies valid. Deleting or replacing the key removes them all; “Remove” takes one away.
- **Deleting a passkey under *Password and security* doesn't remove its copy:** the passkey may still be on your device and still open the key, so remove it here too.

??? note "Which passkeys work"

    - Shown only where the browser offers the needed WebAuthn extension (PRF). A browser that can't tell shows it and says so if the passkey gives no secret.
    - Passkeys stored by the platform (password manager of the browser or phone) usually work.
    - On a security key only passkeys created with PRF can. Kontext asks for it on every new passkey, so one added before may have to be added again.
    - Only for the PGP key, not for the S/MIME certificate.
