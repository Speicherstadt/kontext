---
title: "Company account sign-in (SSO) and auto sign-out"
description: >-
  Let employees sign in with Microsoft Entra ID or Google Workspace, create accounts over SCIM and
  sign out idle computers automatically.
---

# Sign-in { #anmeldung }

Two company-wide settings: sign in with the company account, and sign out when nobody is at the computer.

Jump to: [Company account](#sso) · [Accounts over SCIM](#scim) · [Sign out after inactivity](#abmelden-bei-untatigkeit)

## Sign-in with company account (SSO) { #sso }

Only with [Stalwart Enterprise](installation-enterprise.md#stalwart-enterprise); in the Community edition the entry is missing. Employees of a domain then sign in with the company's account instead of with a password for Kontext: Microsoft Entra ID, Google Workspace, Keycloak or another OpenID Connect provider.

!!! warning "Passwords stop working for the domain"

    With the company account Stalwart **no longer accepts passwords** for the domain, not in mail programs either. There app passwords apply, which Stalwart still checks before the directory.

### Set it up { #sso-setup }

1. Open *Settings → Company → Sign-in with company account (SSO)*.
2. Under **Provider**, enter the data of the app you registered for Kontext at the provider, with the redirect URL shown, and choose “Save”.
3. Under **Domains**, choose per domain *Sign-in with company account* and *Accounts over SCIM*, then “Save”.
4. Choose **Test connection**: does the provider answer, and does Stalwart send the sign-in for each domain to it?

The steps for Entra ID are in the [installation guide](installation-sso.md#sso-entra-id).

| Field | What goes in |
| --- | --- |
| Issuer URL, client ID, client secret | of the app registered at the provider |
| Scopes, audience (`aud`) | audience empty means client ID |
| Claims | which carry address, name and groups |
| Token check | for providers whose access tokens are not JWTs (Google): “Ask the provider (UserInfo)” |

- **First sign-in:** whoever signs in for the first time gets their account automatically, unless SCIM is on.
- **On the sign-in page** enter the address. For such a domain the password field disappears, and **Continue with company account** leads to the provider and back.

## Accounts over SCIM { #scim }

The provider creates the accounts itself, changes names and addresses and blocks people who have left.

- **Endpoint and token:** the card shows the **SCIM endpoint** (`https://<Kontext>/scim/v2`) and generates the **token**, shown only once. A new one replaces the old one.
- **Old token not confirmed deleted:** the card warns that it probably still works. Create a new token once more, or delete the old ones in Stalwart, in the account `kontext-server@`.
- **In the employee list** these accounts carry the **SCIM** tag. Name, addresses and block cannot be changed there, because the next sync would reset them.
- **Reset password** is missing for accounts with a company account.
- **Deleting over SCIM** works because the setup command gives the role `Kontext-Server` the right `sysAccountDestroy`. On an older server only after it ran again; until then the provider only blocks.

## Remove the provider { #remove }

!!! warning "People may need a password again"

    **Remove provider** releases the domains. Whoever only had the company account then needs a password (*Reset password*). If that includes you, another admin has to reset yours.

## Sign out after inactivity { #abmelden-bei-untatigkeit }

For computers several people use (reception, front desk).

1. Open *Settings → Company → Sign out after inactivity*.
2. Choose a time: off (as at first), 15 or 30 minutes, 1, 4 or 8 hours.
3. Choose “Save”.

- **Warning:** if nobody has moved the mouse, clicked or typed that long, Kontext asks “Stay signed in?” and counts down one minute (for short times at most half).
- **Answer:** moving the mouse does not answer, only “Stay signed in” (or closing).
- **Without an answer** Kontext saves mails being written as drafts and signs out, back to the sign-in.
- **All tabs:** input in one tab counts for all tabs in the same browser, and so does a running call.
- **Browser closed longer** than the time allows: Kontext signs out right away the next time.
- **Documents:** whoever only writes there is asked too, because Kontext does not see input in its own frame.
- **Web app only:** mail programs over IMAP and calendar apps over CalDAV stay signed in.

![“Angemeldet bleiben?” (Stay signed in?) with a countdown over the inbox](screenshots/idle-logout.png)
