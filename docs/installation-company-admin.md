---
title: "Turn on Company admin on the server"
description: >-
  Give Kontext the Stalwart key for Company admin, set the rights by hand, prepare the migration
  and help people locked out by the second step.
---

# Company admin on the server

Under *Administration*, the boss (or the office manager) creates employees and shared mailboxes, resets passwords and sign-in with a code, and locks accounts.

Jump to: [Turn on](#firmenverwaltung-einschalten) · [By hand](#by-hand) · [Migration](#umzug) · [Lost phone](#wenn-jemand-sein-handy-mit-der-authenticator-app-verliert) · [Locked out](#zweite-stufe-notausgang)

## Turning on Company admin { #firmenverwaltung-einschalten }

The Kontext server needs a powerful API key from Stalwart (`STALWART_ADMIN_KEY`).

!!! warning "Treat the key like an admin password"

    It can read all mailboxes and change the password of Stalwart admin accounts.

1. Run the [setup command](installation.md#einrichtungsbefehl): it creates the role, account and key.
2. Enter the printed line in `deploy/.env` (Quadlet: `deploy/kontext.env`) and restart Kontext (`docker compose -f deploy/compose.yaml up -d`; Quadlet: `systemctl restart kontext`).
3. Give the boss's account the role `Firmenverwaltung (Kontext)`: [The boss's account](installation.md#chef-konto).

Kontext shows and changes only accounts with the normal role *User*. Stalwart does not let the key grant rights it does not have itself, so an employee never becomes admin this way. Stalwart does not check the rights of the target account when the key changes an admin's password.

To accept the key only from Kontext's container network: [Lock the key to the server](vps-stalwart.md#schluessel-sperren) (commands for Quadlet).

### What is missing without the key { #without-key }

Kontext starts without `STALWART_ADMIN_KEY` too, but then these are missing:

- **Company admin** entirely: employees, shared mailboxes, company signature, backup, telephony settings and the [migration](#umzug).
- **Other mailboxes** (Gmail, GMX …): the entry is missing in the settings, because the server puts the fetched mails into the mailbox with the key.
- **Reply buttons** in invitations: Kontext sends them without Yes / No / Maybe, because the reply is entered with the key ([Invitations](architecture-calendar-invitations.md#einladungen)).
- **Folders per shared mailbox** in [Documents](installation-modules.md#dokumente): Kontext reads the members with the key.
- **[Logos of senders](mail-reading.md#pictures),** because their switch is in Company admin.

That is why the key is part of the setup (step 4 under [Setting up Stalwart](installation.md#3-stalwart-einrichten)).

## Role and key by hand { #by-hand }

Only if you don't use the setup command. Without the web interface, use the [setup command](installation.md#einrichtungsbefehl).

1. Create a **role** `Kontext-Server` in Stalwart's admin interface: it inherits *User* and gets all rights in the tables below.
2. Create an **account** `kontext-server@firma.de` with this role (instead of *User*) and a long random password.
3. With this account, generate an **API key** (*Credentials → API Key*, permissions *Inherit*). It starts with `API_`.
4. Enter it in `deploy/.env` as `STALWART_ADMIN_KEY` and restart Kontext (`docker compose -f deploy/compose.yaml up -d`). With Quadlet: `deploy/kontext.env`, then `systemctl restart kontext`.
5. Give the boss's account the role `Firmenverwaltung (Kontext)`: [The boss's account](installation.md#chef-konto).

### Rights for every setup { #rights }

| Rights | What for |
| --- | --- |
| `sysAccountGet`, `sysAccountQuery`, `sysAccountCreate`, `sysAccountUpdate`, `sysRoleGet`, `sysRoleCreate`, `sysDomainGet`, `sysAuthenticationGet` | accounts and roles |
| `impersonate` | work in employees' mailboxes and enter replies to invitations ([details](#impersonate)) |
| `sysAccountDestroy` | delete [rooms and equipment](company-mailboxes.md) |
| `sysIndexQueueStatusGet` | show when Stalwart is building the search index |
| `sysEncryptionGet`, `sysEncryptionUpdate`, `sysExternalPublicKeyGet`, `sysExternalPublicKeyCreate`, `sysExternalPublicKeyDestroy` | turn on [encryption by Stalwart](encryption-send.md#verschlusseln-durch-stalwart), manage recipients' keys |
| `sysExchangeGet`, `sysExchangeUpdate` | Exchange and ActiveSync |
| `sysCalendarGet`, `sysCalendarUpdate` | allow [calendar links for people outside](company-email-security.md#calendar-links) |
| `sysActionCreate`, `actionReloadSettings` | have Stalwart reload the settings |

#### What impersonate is used for { #impersonate }

Out of office and read access for shared mailboxes, and entering replies to invitations. The app never shows the boss other people's mails in doing so.

### Only with Stalwart Enterprise { #rights-enterprise }

| Rights | What for |
| --- | --- |
| `sysMetricGet`, `sysMetricQuery`, `sysTraceGet`, `sysTraceQuery`, `sysMetricsStoreGet`, `sysTracingStoreGet` | read what [Server health](installation-enterprise.md#serverzustand) shows |
| `sysEnterpriseGet` | the license |
| `sysBrandingGet`, `sysBrandingUpdate` | [company logo](company-texts.md#firmenlogo) in Stalwart's calendar mails |
| `sysArchivedItemGet`, `sysArchivedItemQuery`, `sysArchivedItemUpdate`, `sysArchivedItemDestroy`, `sysDataRetentionGet`, `sysDataRetentionUpdate` | restore deleted items |
| `sysAiModelGet`, `sysAiModelCreate`, `sysAiModelUpdate`, `sysAiModelDestroy`, `sysSpamAiGet`, `sysSpamAiUpdate` | [AI spam filter](installation-enterprise.md#ki-spamfilter) |
| `sysTaskGet`, `sysTaskQuery`, `sysTaskDestroy`, `taskDestroyAccount` | delete employees (with `sysAccountDestroy` above) and restore [deleted accounts](company-employees.md#geloschte-konten) |
| `sysDirectoryGet`, `sysDirectoryCreate`, `sysDirectoryUpdate`, `sysDirectoryDestroy`, `sysDomainUpdate`, `scimAccess` | [sign-in with company account](installation-sso.md) |

## Migration { #umzug }

Under *Administration → Migration*, the boss brings over the employees' data. What to prepare:

### Gmail, GMX and other IMAP servers { #migration-imap }

**Connect mailbox** works for Gmail, GMX, WEB.DE, Telekom, IONOS, STRATO or another IMAP server.

- **Gmail** needs an app password (turn on 2-Step Verification in the Google account, then *App passwords*).
- **GMX and WEB.DE** need IMAP access turned on.
- **Server:** it needs outgoing port 993.
- **Sync:** every 15 minutes until the migration is complete; after that, set up forwarding at the old provider or switch the MX record of your own domain.

### Microsoft 365 { #migration-m365 }

Once per customer, in the [Microsoft Entra admin center](https://entra.microsoft.com):

!!! warning "The app can read all mailboxes of the tenant"

    After the migration, delete the secret or remove the app.

1. Under *App registrations*, create an app “Kontext Umzug”.
2. Under *API permissions*, add the **application permissions** `Mail.Read`, `Contacts.Read`, `Calendars.Read` and `User.Read.All` for Microsoft Graph (optionally also `MailboxSettings.Read`, so Outlook categories keep their colors).
3. Grant admin consent.
4. Under *Certificates & secrets*, create a client secret.
5. On the first “Connect mailbox → Microsoft 365”, enter the directory (tenant) ID, application (client) ID and secret.

### Upload a file { #migration-file }

Outlook data file (`.pst`), contacts (`.vcf`) and calendars (`.ics`), for example from the Google export (*Google Contacts → Export → vCard*, *Google Calendar → Settings → Export*). The file stays in the data volume until the end of the migration and is then unpacked: for a 10 GB PST, have a good 20 GB free for a while.

### Large migrations { #migration-large }

It takes several hours, with Gmail several days because of its daily limit, and with Microsoft 365, Graph throttles when there are many requests. The progress is shown on the same page, even after a restart.

- **Stalwart's limit:** only so many uploaded mails per account and hour (1000 or 50 MB by default). A large first run stops there with a note.
- **IMAP or Microsoft 365** goes on by itself in a later run.
- **Outlook file import** has to be started again (mails already there are skipped).
- **All in one go:** raise `maxUploadCount` and `uploadQuota` in Stalwart's JMAP settings and reload the settings (or restart Stalwart).

[More](architecture-migration.md#umzug).

## Lost phone with the authenticator app { #wenn-jemand-sein-handy-mit-der-authenticator-app-verliert }

Employees turn on sign-in with a code themselves under *Settings → Password and security*.

If the phone is lost, the boss resets it:

1. Open *Administration → Employees* and reset the second step for the employee ([what that ends](company-second-step.md#zweite-stufe-zurucksetzen)).
2. The employee signs in with just the password again and sets up the code or a passkey anew.

## Nobody gets past the required second step { #zweite-stufe-notausgang }

If the company [requires a second step](company-second-step.md#zweite-stufe-pflicht) and nobody in Company admin gets in anymore, turn the requirement off on the server.

!!! warning "Turn the requirement off before you remove Kontext"

    While a second step is required, run the command below before you remove Kontext, take away its `STALWART_ADMIN_KEY`, or go back to a Kontext version whose settings do not have “Mail programs and phones” yet.

    Otherwise the mail-program passwords that expired in Stalwart because of the requirement stay expired, and only a Stalwart admin can lift that, by clearing the password's expiry date (3 February 2001) on each account.

```bash
docker compose -f deploy/compose.yaml exec kontext bun server/second-step-off.ts
podman exec -it kontext bun server/second-step-off.ts      # with Quadlet
docker compose -f deploy/compose.yaml run --rm kontext bun server/second-step-off.ts   # if Kontext is not running
```

It applies at once, without a restart; codes and passkeys that are set up stay, and the activity log notes it.

- **Mail programs:** it also makes passwords work again that had expired in Stalwart because of the requirement, and names those people.
- **Needs** `STALWART_ADMIN_KEY` and a running Stalwart.
- **Stalwart not reachable:** the requirement is off all the same, but it says so and ends with an error. Run it again later; doing so is always safe.
- **`--show`** only prints the deadline and whose password has expired.
- **Just one person locked out:** another admin [resets their second step](company-second-step.md#zweite-stufe-zurucksetzen) instead.
- **Deadline unreadable:** if Kontext cannot read it from its database, it lets nobody in and says so on the page; the same command helps there too.
