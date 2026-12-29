---
title: "Require a second step or reset it"
description: >-
  Make a code or passkey mandatory for everyone from a deadline, see what stops working, and reset
  it for someone who lost their phone.
---

# Second step for sign-in

Make a code or a passkey mandatory for everyone, and help someone who lost their phone.

Jump to: [Lost phone](#zweite-stufe-zurucksetzen) · [Require](#zweite-stufe-pflicht) · [Mail programs](#mail-programs) · [Cannot turn it on](#not-possible)

## Reset after a lost phone { #zweite-stufe-zurucksetzen }

The button is there as soon as a code or a passkey is set up, but not for people who sign in with the company account.

!!! warning "Read before you reset"

    **Your own account:** you are signed out as well, also in this browser, and only your password gets you back in. Reset it only if you know the password.

1. Open the person's entry and choose **Reset second step**.
2. Choose “Reset”. The sign-in with code and all passkeys are removed.
3. Then reset the password too if someone could know it, or it is saved on the lost device (your own: change it under *Settings → Password and security*).

### What keeps working { #after-reset }

| Access | After the reset |
| --- | --- |
| Kontext on all devices, including the lost one, and [Documents](documents.md) | signed out |
| AI agents and app passwords from Kontext | stop working, set them up again |
| Other programs signed in with the mail server via OAuth | signed out if a passkey was removed, otherwise they stay signed in |
| App passwords from the mail server (Stalwart) | keep working |
| Mail programs with the password | the password alone is enough, also where a code blocked it before (see below) |
| Signing in to Kontext | with the password alone, until a new second step is set up (see below) |

If a second step is [required](#zweite-stufe-pflicht), the password no longer works in mail programs, and Kontext only offers to set the second step up.

- **App passwords from the mail server** also outlast a new password; the person revokes them under *Settings → Access*.
- **Your own account:** if someone else could know your password, change it afterwards under *Settings → Password and security*.
- **Blocked people** stay blocked.

??? note "If signing out fails"

    If the signing out fails after the code and passkeys are gone, the dialog says so and stays open: “Reset” again makes up for it. The [activity log](company-server.md#protokoll) marks that change as “Only partly done”.

## Require a second step { #zweite-stufe-pflicht }

A code or a passkey is enough, and signing in with the [company account](company-sign-in.md#sso) counts as well.

!!! warning "Stops working from the deadline"

    AI agents and app passwords from Kontext created without a second step stop working. Mail programs and phones need an app password ([details](#mail-programs)).

1. Sign in with a second step yourself. Only then can you turn it on, move the deadline or turn it off.
2. Under *Employees*, choose **Second step for everyone → Require**.
3. Pick the deadline. It applies from the start of that day. The dialog says first who has none yet and what stops working.
4. Choose “Require”.

## Before and after the deadline { #deadline }

- **Until the deadline,** people signed in without a second step see a notice across the top with the date and the way to set it up. Closed, it comes back the next day.
- **Marked in the settings:** AI agents and app passwords that will stop working.
- **From the deadline,** Kontext shows everyone signed in with just a password only the page to set up a code or a passkey. They then sign in with it once and carry on.
- **Also** new people the first time they sign in, and a page that is still open.
- **A mail being written** then is saved as a draft just before, except one to be sent confidentially, which has no draft.
- **A call or download** that is already running finishes.

## Agents, app passwords and tasks { #agents }

- **AI agents and app passwords from Kontext** created without a second step stop working and have to be created again.
- **Tasks over CalDAV:** the main password no longer works there; use an [app password](tasks.md).

## Mail programs and phones { #mail-programs }

Programs that sign in directly at the mail server need an app password: Outlook, Apple Mail, Thunderbird; IMAP, SMTP, calendar, contacts, Exchange.

- **From the deadline,** the password of everyone without a second step no longer works there, within five minutes. People with a code already need an app password.
- **Create it per device** under *Settings → Password and security → Mail programs and phones*, best before the deadline: after it, this only works once the second step is set up.
- **Keeps running:** new mail keeps arriving, and so do forwarding, out-of-office replies and scheduled mails.
- **Exchange ActiveSync:** a phone then does not ask for a password but shows an empty mailbox. With the app password everything is back.

!!! warning "Not covered"

    Someone with only a passkey and no code can still sign in to mail programs with the password; the mail server cannot ask for more there. An app password from the mail server keeps working whenever it was created.

Each person sees their app passwords from the mail server under *Settings → Access*.

## New app passwords are reported { #reported }

Someone with a stolen password could create an app password and keep reading mail with it, before the deadline or, with direct access to the mail server's own interface, after it. So once a second step is required:

- **Logged and mailed:** every new app password for mail programs and every API key at the mail server is in the [activity log](company-server.md#protokoll) within a few minutes and goes to the person as a mail.
- **After the deadline,** if it was created without a second step, the mail also goes to everyone in Company admin.
- **Not blocked:** if it was not the person, issue a new password and have the app password revoked, or it keeps working.
- **Older ones,** from before you turned on the requirement, are not reported.

## Someone else sets it up first { #stolen }

Someone who only has a stolen password could set up a second step before the person does. Kontext cannot prevent that, but reports it.

- **Once it is required,** every added code or passkey is in the [activity log](company-server.md#protokoll) and goes to the person as a mail.
- **From the deadline** also to everyone in Company admin, if the account had none before.
- **Delay:** a few minutes, if it was added in the settings or directly at the mail server.
- **If it was not the person,** reset the password and then the second step.
- **To keep the risk small,** choose a short deadline and ask those who are left to set it up before it.

## Other accounts and passwords { #other-accounts }

- **Exception, own password expiry:** if you gave a password an expiry date in Stalwart yourself, Kontext does not change it. It keeps working in mail programs until that date, also after the deadline.
- **Left alone:** shared mailboxes, rooms and Stalwart's own admin accounts.
- **Devices such as a scanner** count as a person if the account has the normal role, so give it an app password.
- **If a second step goes away while it is required** (the person turns the code off, or you reset it), it no longer counts for devices signed in with it. Kontext asks for a new one within a few minutes.

## Cannot turn it on, or locked out { #not-possible }

!!! warning "External directory (LDAP or SQL)"

    If a directory checks the passwords, you cannot turn it on: the mail server then offers neither codes nor passkeys. If one is connected later, codes and passkeys no longer count and those people do not get in.

If people do not get in, the person looking after the server [turns it off there](installation-company-admin.md#zweite-stufe-notausgang).

