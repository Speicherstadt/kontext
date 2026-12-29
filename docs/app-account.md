---
title: "Password, passkeys and sign-in with code"
description: >-
  Change your password, add a code or passkeys, create app passwords for mail programs, see who is
  signed in and what to do after a lost phone.
---

# Your account

Your profile, how you sign in, and who has access.

Jump to: [Password](#password) · [Code](#code) · [Passkeys](#passkeys) · [App passwords](#app-passwords) · [Access](#access) · [Lost phone](#lost-phone)

## Profile, password and sign-in with code { #profil-passwort-und-anmeldung-mit-code }

**Profile** (*Settings → Profile*): name and photo. Colleagues see the photo in chat, on calls, on tasks and next to the mails.

### Change your password { #password }

1. Open *Settings → Password and security*.
2. Enter the current password and the new one twice.
3. Choose “Change password”.

It applies to Kontext, phones and mail programs.

### Sign-in with code { #code }

In addition to the password, Kontext asks for a code from an authenticator app (e.g. Google Authenticator, Microsoft Authenticator, 1Password).

1. On the same page choose “Set up”.
2. Scan the QR code with the app, or enter the key by hand.
3. Enter the code shown and your password, then choose “Turn on”.

To turn it off you need the password and a current code. The page shows at a glance whether it is on.

### Passkeys { #passkeys }

Sign in with fingerprint, face or the device PIN, without a password.

1. On the same page choose “Add a passkey” and give it a name, for example “MacBook”.
2. Enter your password (and code) and choose “Create passkey”.
3. Confirm the passkey in the browser's or phone's dialog.

- **Sign in** with “Sign in with a passkey” on the sign-in page, without email address and code.
- **Manage:** each passkey can be renamed and deleted. Deleting signs out all sessions.
- **Mail programs and phones** keep signing in with a password or app password. The mail server stores the passkeys next to the password ([more](architecture-sign-in.md#passkeys)).

## App passwords for mail programs { #app-passwords }

Each device that signs in directly at the mail server (Outlook, Apple Mail, Thunderbird) gets its own app password. You need one with sign-in with code, and if your company requires a second step.

1. Under *Settings → Password and security → Mail programs and phones* choose “Add app password”.
2. Give it a name and choose “Create app password”.
3. Enter it in the program instead of your password. It is shown only once.

- **Program already set up?** Only replace the password there.
- **Device lost?** Revoke only its app password.
- **Tasks over CalDAV** are available as task lists ([Tasks](tasks.md)); those app passwords are under *Tasks in other apps*.

## If your company requires a second step { #required }

A notice across the top names the date and leads to the page where you set up a code or a passkey ([Company admin](company-second-step.md#zweite-stufe-pflicht)).

!!! warning "Before the date"

    From that date your password no longer works in mail programs while you have no second step; with sign-in with code it does not work there either. Create an app password for them before that date: afterwards you can only do so once your second step is set up.

    AI agents and app passwords marked “Created without a second step” have to be created again.

From that date, Kontext shows only the setup page until you have signed in with a code or passkey.

## Access: who is signed in { #access }

*Settings → Access* shows who and what accesses your account ([more](architecture-sessions.md#zugange)).

- **Signed-in browsers** (“Firefox on Windows”, “Safari on iPhone”) with “signed in”, “last active” and IP address; yours is marked “This device”.
- **Sign out** each other one, or all others at once, for example after a lost phone.
- **With [Documents](documents.md),** either also signs you out there everywhere, including in this browser; “Sign out all others” does so even if only this browser is listed.
- **Also listed,** each with a way to manage it: programs signed in with the mail server via OAuth (“Revoke access”), app passwords for mail programs and tasks, AI agents, further mailboxes.

## Lost the phone { #lost-phone }

If your authenticator app or a passkey was on it, the company admin resets the second step (*Settings → Company → Employees*).

- **What happens:** code and all passkeys are removed, and you are signed out of Kontext everywhere, also on the lost phone.
- **Agents:** AI agents and app passwords from Kontext stop working.
- **Then** sign in with the password only and set up the code or a passkey again. Change the password too if it was saved on the phone.

[What else keeps working](company-second-step.md#zweite-stufe-zurucksetzen).

## Outlook and phone apps via Exchange (Beta) { #exchange }

If Exchange is turned on in the company admin (*Settings → Company → Email security*), *Settings → Sync* shows the instructions for Outlook (Windows and Mac), iPhone/iPad (ActiveSync) and Android.

- **Sync:** mail, calendar and contacts then sync directly, with push.
- **With sign-in with code** this needs an app password from *Settings → Password and security → Mail programs and phones*.
- **Not that one:** app passwords under *Tasks in other apps* only apply to tasks over CalDAV.
