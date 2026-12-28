---
title: "Set up sign-in with Microsoft Entra ID"
description: >-
  Register Kontext as an app in Microsoft Entra ID, connect the company sign-in and create
  accounts automatically over SCIM. Needs Stalwart Enterprise.
---

# Sign-in with Microsoft Entra ID { #sso-entra-id }

Needs [Stalwart Enterprise](installation-enterprise.md). Google Workspace and Keycloak work the same way, with their own names for the same values.

!!! warning "Passwords stop working for the domain"

    In a domain with a company account, Stalwart no longer accepts passwords. Mail programs (IMAP, SMTP, CalDAV) sign in with app passwords, or via OAuth (OAUTHBEARER) with a token from the provider.

Jump to: [Register the app](#register) · [Connect in Kontext](#connect) · [SCIM](#scim) · [What does not work](#limits)

## Register the app in Entra { #register }

1. Run the [setup command](installation.md#einrichtungsbefehl) once more: it gives `Kontext-Server` the rights `sysDirectoryGet`, `sysDirectoryCreate`, `sysDirectoryUpdate`, `sysDirectoryDestroy`, `sysDomainUpdate` and `scimAccess`.
2. In the [Microsoft Entra admin center](https://entra.microsoft.com), under *App registrations → New registration*, create an app “Kontext” (this directory only).
3. Set the redirect URI, type *Web*: `https://kontext.firma.de/api/auth/sso/callback` (Kontext shows it under *Provider*).
4. *Certificates & secrets → New client secret*; note down the **Value**.
5. *Expose an API*: set the Application ID URI (`api://<Client-ID>`) and add a scope `kontext` (admins and users).
6. In the *Manifest*, under `api`, set `"requestedAccessTokenVersion": 2`.
7. *API permissions*: for Microsoft Graph, `openid`, `email`, `profile` and `offline_access` (delegated), and grant admin consent.

Only with token version 2 does Entra issue tokens with the issuer `https://login.microsoftonline.com/<Mandanten-ID>/v2.0` and the client ID as `aud`, which Stalwart accepts.

## Connect in Kontext { #connect }

Stalwart must reach `login.microsoftonline.com` over HTTPS (the provider's keys and discovery).

1. Open *Settings → Company → Sign-in with company account (SSO)*.
2. Under **Provider**, enter the values from the table and choose “Save”.
3. Under **Domains**, check the domain and choose “Save”.
4. Choose **Test connection**.

| Field | Value |
| --- | --- |
| Issuer URL | `https://login.microsoftonline.com/<Mandanten-ID>/v2.0` |
| Client ID and secret | from the app |
| Scopes | `openid email profile offline_access api://<Client-ID>/kontext` |
| Audience | empty (= client ID) |
| Claim with the email address | `preferred_username` (the user principal name must be the mail address, otherwise `email`) |
| Verification | *Signed tokens* |

Stalwart checks the provider's access tokens itself (an OIDC directory that Kontext creates). Kontext fetches them as the provider's app and keeps them on the server like Stalwart's own tokens ([Architecture](architecture-sign-in.md#anmeldung-uber-firmenkonto)).

## Accounts over SCIM { #scim }

1. In Kontext, under **Domains**, check *Accounts over SCIM* for the domain and choose “Save”.
2. Under *Accounts over SCIM*, choose **Create token** and copy it.
3. In Entra, under *Enterprise applications → Kontext → Provisioning*, set the mode to *Automatic*.
4. Enter the tenant URL `https://kontext.firma.de/scim/v2` and the token as the secret token.
5. *Test connection*, assign users or groups and start provisioning.

As `userName`, the user principal name goes to Stalwart; it must be an address of the domain.

## What does not work { #limits }

- **Stalwart's own sign-in page** does not hand off to the provider, so Kontext handles the flow itself.
- **What asks for the password in Kontext** does not work for these accounts: app passwords for tasks, keys for agents, changing the password.
- **Deleting via SCIM** works with the right `sysAccountDestroy`, which the setup command gives the role `Kontext-Server`.
- **Caddy** forwards `/scim/v2` to Stalwart (`deploy/Caddyfile`, from this version on).
