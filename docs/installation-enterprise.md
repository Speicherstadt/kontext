---
description: >-
  The optional Stalwart Enterprise license: server health, AI spam filter and sign-in with a company account.
---

# Stalwart Enterprise (optional) { #stalwart-enterprise }

Kontext runs fully with Stalwart's free Community edition; an
Enterprise license is not needed. If you still want Stalwart's Enterprise features (such as
restoring deleted items on the server, AI spam filter, SCIM), buy the license from Stalwart
Labs ([pricing](https://stalw.art/pricing/), 30 days to try) and enter it in Stalwart, not
in Kontext: it is the same image, only the key unlocks it.

1. In Stalwart's web interface, under *Settings → Enterprise*, enter the key in `licenseKey`.
2. Reload the settings (action `ReloadSettings`). The log then says
   “Stalwart Enterprise Edition license key is valid”.

Kontext notices within ten minutes; Company admin shows “Enterprise (license active)” under *Employees*
and below it how many mailboxes are in use. The key applies to
the domain of the server hostname and to a number of mailboxes; Stalwart counts every account,
including shared mailboxes and the Kontext server's account. Above that, Stalwart rejects new
accounts, and Company admin shows Stalwart's message. If the license expires, Stalwart
keeps working as Community, without data loss; with an `apiKey` under *Settings → Enterprise*,
Stalwart renews it itself beforehand.

Kontext reads the license's limit, term and domain (“12 of 25 mailboxes in use”, “Valid until …”, with a
warning from 90% or 30 days before the end) from the key. Stalwart only hands it
out when `includeSecrets` is on in the system settings (the setup command gives the role `Kontext-Server`
the right `sysEnterpriseGet`). This is optional: `includeSecrets` also shows everyone with
read access in Stalwart's admin interface the other secrets (relay passwords,
keys). Without it, Company admin shows only the mailboxes in use.

Masked addresses ([Mail](mail.md#maskierte-adressen)) no longer need a
license since Stalwart 1.1.1. What Kontext additionally offers with Enterprise (on an existing installation only after
the [setup command](installation.md#einrichtungsbefehl) has run once more, which gives the role
`Kontext-Server` the rights for it):

- **Restoring deleted items:** Stalwart keeps mails deleted for good for as many days
  as Company admin sets under *Backup* (`archiveDeletedEmailsFor` in
  Stalwart's *DataRetention*; nothing at the start). Each person gets back their own mails and those of their
  shared mailboxes under *Settings → Deleted items*, Company admin
  those of every employee ([Company admin](company.md#server)).
- **Deleted accounts:** delete employees, who stay restorable for a while
  ([Deleted accounts](company.md#geloschte-konten)).
- **Company logo** in Company admin: the logo in Stalwart's calendar mails
  ([Company admin](company.md#server)).
- **Sign-in with company account (SSO) and SCIM** ([Company admin](company.md#sso)).
- **Server health**, **AI spam filter** and **sign-in with company account with Entra ID**, see
  the following sections.

## Server health { #serverzustand }

With Enterprise, Company admin gets *Server health*: received, sent,
spam and undeliverable mails, failed sign-ins, queue and storage, and why
outgoing mails did not arrive ([Company admin](company.md#server)). It
reads what Stalwart records itself; Stalwart does that only once it is turned on:

1. In Stalwart, set the **metrics store** (`MetricsStore`) and the **tracing store**
   (`TracingStore`) to *Default* – at the start both are set to *Disabled*. Without the
   interface, it is one call ([VPS, step 10](vps.md#10-stalwart-ohne-oberflache-einrichten)):

    ```bash
    /root/stalwart-api.sh '[["x:MetricsStore/set",{"update":{"singleton":{"@type":"Default"}}},"0"],
      ["x:TracingStore/set",{"update":{"singleton":{"@type":"Default"}}},"1"]]'
    ```

2. **Restart** Stalwart: it opens both stores only at startup.
3. Run the [setup command](installation.md#einrichtungsbefehl) once more: it gives the role
   `Kontext-Server` the read rights for metrics and traces if they are missing (or by hand as
   in step 1 under [Turning on Company admin](installation-company-admin.md#firmenverwaltung-einschalten)).

Stalwart writes the numbers hourly and keeps them for 90 days, the traces for 30 days
(`metricsCollectionInterval`, `holdMetricsFor`, `holdTracesFor` under *Data retention*). Until the
first hour is over, the page says so; if a right is missing, it says that too.

## AI spam filter { #ki-spamfilter }

With an Enterprise license, for the mails its spam filter is unsure about, Stalwart additionally asks
a language model what they are: personal or business mail, confirmation,
newsletter, unwanted advertising, bulk spam, phishing or malware. Set it up in
Company admin under *Email security → AI spam filter*:

- **Provider** Anthropic, OpenAI, Google Gemini or an Ollama server of your own, the **model**
  (such as `claude-haiku-5-5`) and the **API key**; with Ollama, the server's address instead of the
  key. If a Claude key is already entered for the [assistant in the chat](installation-modules.md#ki-agenten),
  the spam filter can share it (checkbox “Use the assistant's key from the chat”);
  both costs then run over the same key.
- **Effect:** “Counts in the spam score” (the verdict raises or lowers Stalwart's spam score) or
  “Only observe” (the verdict is only written into the mail, the score stays as it was) – good for
  trying it out.

Kontext writes this to Stalwart (`AiModel` “Kontext-Spamfilter” and `SpamAi`) and reloads Stalwart's
settings; if Stalwart rejects something (wrong address, key), its message is shown there.
The key then lives in Stalwart's database (and in its backup), not in Kontext;
Company admin only shows that one is stored. “Remove” turns the filter off and
deletes model and key from Stalwart. Stalwart writes the verdict as the header `X-Spam-AI`
into the mail; Kontext shows it when reading ([Mail → Security](mail.md#sicherheit)). Which mails
go to the model is determined by Stalwart's default: only those with a spam score in the borderline range, not
the clearly good or clearly bad ones. Anyone who wants to set up the filter for a server without a license
gets “Needs Stalwart Enterprise”; without a license, Stalwart would not
use it. A server set up before this feature needs the
[setup command](installation.md#einrichtungsbefehl) once for the rights `sysAiModel…` and `sysSpamAi…`.

**Privacy:** For each of these mails, Stalwart sends the sender and reply-to address, subject, the
recipients' domains, the results of SPF, DKIM and DMARC, the links with their targets, the
names of the attachments and the beginning of the text (up to 6000 characters) to the chosen provider – for
Anthropic, OpenAI and Google, to the USA. This belongs in the privacy notice, along with the provider's
data processing agreement (AVV). If you do not want to send any mails outside, use an
Ollama server of your own.

## Sign-in with company account with Microsoft Entra ID { #sso-entra-id }

Stalwart checks the provider's access tokens itself (an OIDC directory that Kontext creates);
Kontext fetches them as the provider's app and keeps them on the server like Stalwart's own tokens
([Architecture](architecture-sign-in.md#anmeldung-uber-firmenkonto)). Google Workspace and Keycloak work
the same way, with their own names for the same values.

1. Run the [setup command](installation.md#einrichtungsbefehl) once more: it gives the role
   `Kontext-Server` the rights `sysDirectoryGet`, `sysDirectoryCreate`, `sysDirectoryUpdate`,
   `sysDirectoryDestroy`, `sysDomainUpdate` and `scimAccess`.
2. In the [Microsoft Entra admin center](https://entra.microsoft.com), under *App registrations →
   New registration*, create an app “Kontext” (this directory only), redirect URI of type
   *Web*: `https://kontext.firma.de/api/auth/sso/callback` (Kontext shows it under *Provider*).
3. *Certificates & secrets → New client secret*; note down the **Value**.
4. *Expose an API*: set the Application ID URI (`api://<Client-ID>`) and add a
   scope `kontext` (admins and users). In the *Manifest*, under `api`, set
   `"requestedAccessTokenVersion": 2`: only then does Entra issue tokens with the issuer
   `https://login.microsoftonline.com/<Mandanten-ID>/v2.0` and the client ID as `aud`, which
   Stalwart accepts.
5. *API permissions*: for Microsoft Graph, `openid`, `email`, `profile` and `offline_access`
   (delegated), and grant admin consent.
6. In Kontext under *Settings → Company → Sign-in with company account (SSO)*:
   issuer URL `https://login.microsoftonline.com/<Mandanten-ID>/v2.0`, client ID, secret,
   scopes `openid email profile offline_access api://<Client-ID>/kontext`; audience empty
   (= client ID), claim with the email address `preferred_username` (the
   user principal name must be the mail address, otherwise `email`), verification *Signed tokens*.
   Save, check the domain under *Domains*, save, **Test connection**.
7. Stalwart must reach `login.microsoftonline.com` over HTTPS (the provider's keys and
   discovery).

For **SCIM**, additionally:

1. In Kontext, check *Accounts over SCIM* for the domain, and under *Accounts over SCIM*, **Create
   token** and copy it.
2. In Entra, under *Enterprise applications → Kontext → Provisioning*, set the mode to *Automatic*,
   enter the tenant URL `https://kontext.firma.de/scim/v2` and the token as the secret token,
   *Test connection*, assign users or groups and start provisioning. As
   `userName`, the user principal name goes to Stalwart; it must be an address of the domain.

Caddy forwards `/scim/v2` to Stalwart (`deploy/Caddyfile`, from this version on). What does not
work: Stalwart's own sign-in page does not hand off to the provider, so Kontext handles the flow
itself; in a domain with a company account, Stalwart no longer accepts passwords, and mail programs
(IMAP, SMTP, CalDAV) sign in with app passwords or via OAuth (OAUTHBEARER) with a token
from the provider. What asks for the password in Kontext (app passwords for tasks, keys
for agents, changing the password) does not work for these accounts. Deleting via SCIM works with the right
`sysAccountDestroy`, which the setup command gives the role `Kontext-Server`.
