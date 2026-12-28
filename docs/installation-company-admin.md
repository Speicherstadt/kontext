---
description: >-
  Turn on Company admin, migrate data, and help people who are locked out by the second step.
---

# Company admin on the server

## Turning on Company admin { #firmenverwaltung-einschalten }

Under *Settings → Company*, the boss (or the office manager) creates employees and shared
mailboxes, resets passwords and sign-in with a code, and locks accounts. For this,
the Kontext server needs a powerful API key from Stalwart (`STALWART_ADMIN_KEY`): treat it like an admin
password.

!!! warning "Without the key, a lot is missing"
    Kontext starts without `STALWART_ADMIN_KEY` too, but then these are missing:

    - **Company admin** entirely – employees, shared mailboxes, company signature,
      backup, telephony settings and the [migration](#umzug);
    - **Other mailboxes** (Gmail, GMX …): the entry is missing in the settings, because the
      server puts the fetched mails into the mailbox with the key;
    - the **reply buttons** in invitations: Kontext sends them without Yes / No / Maybe,
      because the reply is entered with the key
      ([Invitations](architecture-calendar.md#einladungen));
    - in [Documents](installation-modules.md#dokumente), the **folders per shared mailbox**: Kontext reads the
      members with the key;
    - the [**logos of senders**](mail-reading.md#pictures), because the switch for them is in Company admin.

    That is why it is part of the setup (step 4 under [Setting up Stalwart](installation.md#3-stalwart-einrichten)).

The [setup command](installation.md#einrichtungsbefehl) creates the role, account and key (steps 1–3);
by hand in Stalwart's admin interface, it goes like this:

1. Create a **role** `Kontext-Server`: it inherits the role *User* and additionally gets all rights in
   the two tables.

| Rights | What for |
| --- | --- |
| `sysAccountGet`, `sysAccountQuery`, `sysAccountCreate`, `sysAccountUpdate`, `sysRoleGet`, `sysRoleCreate`, `sysDomainGet`, `sysAuthenticationGet` | accounts and roles |
| `impersonate` | work in the employees' mailboxes (out of office, read access for shared mailboxes) and enter replies to invitations; the app never shows the boss other people's mails in doing so |
| `sysAccountDestroy` | delete [rooms and equipment](company.md#gemeinsame-postfacher) |
| `sysIndexQueueStatusGet` | show when Stalwart is building the search index |
| `sysEncryptionGet`, `sysEncryptionUpdate`, `sysExternalPublicKeyGet`, `sysExternalPublicKeyCreate`, `sysExternalPublicKeyDestroy` | turn on [encryption by Stalwart](encryption.md#verschlusseln-durch-stalwart), manage the recipients' keys |
| `sysExchangeGet`, `sysExchangeUpdate` | Exchange and ActiveSync |
| `sysActionCreate`, `actionReloadSettings` | have Stalwart reload the settings |

Only needed with [Stalwart Enterprise](installation-enterprise.md#stalwart-enterprise):

| Rights | What for |
| --- | --- |
| `sysMetricGet`, `sysMetricQuery`, `sysTraceGet`, `sysTraceQuery`, `sysMetricsStoreGet`, `sysTracingStoreGet` | read what [Server health](installation-enterprise.md#serverzustand) shows |
| `sysEnterpriseGet` | the license |
| `sysBrandingGet`, `sysBrandingUpdate` | [company logo](company.md#server) in Stalwart's calendar mails |
| `sysArchivedItemGet`, `sysArchivedItemQuery`, `sysArchivedItemUpdate`, `sysArchivedItemDestroy`, `sysDataRetentionGet`, `sysDataRetentionUpdate` | restore deleted items |
| `sysAiModelGet`, `sysAiModelCreate`, `sysAiModelUpdate`, `sysAiModelDestroy`, `sysSpamAiGet`, `sysSpamAiUpdate` | [AI spam filter](installation-enterprise.md#ki-spamfilter) |
| `sysTaskGet`, `sysTaskQuery`, `sysTaskDestroy`, `taskDestroyAccount` | delete employees (with `sysAccountDestroy` above) and restore [deleted accounts](company.md#geloschte-konten) |
| `sysDirectoryGet`, `sysDirectoryCreate`, `sysDirectoryUpdate`, `sysDirectoryDestroy`, `sysDomainUpdate`, `scimAccess` | [sign-in with company account](installation-enterprise.md#sso-entra-id) |

2. Create an **account** `kontext-server@firma.de` with this role (instead of *User*) and a long
   random password.
3. With this account, generate an **API key** (*Credentials → API Key*, permissions
   *Inherit*). It starts with `API_`; enter it in `deploy/.env` as `STALWART_ADMIN_KEY` and
   restart Kontext (`docker compose -f deploy/compose.yaml up -d`); with Quadlet in
   `deploy/kontext.env`, then `systemctl restart kontext`. Without the interface, use the
   [setup command](installation.md#einrichtungsbefehl).
4. Give the boss's account the role `Firmenverwaltung (Kontext)`:
   [The boss's account](installation.md#chef-konto).

Stalwart does not let the key grant rights it does not have itself; so an employee never
becomes admin this way. Kontext shows and changes only accounts with the normal role *User*.
But it can read all mailboxes and change the password of Stalwart admin accounts (Stalwart
does not check the rights of the target account in that case). To accept the key only from Kontext's
container network: [Lock the key to the server](vps.md#schluessel-sperren) (commands for Quadlet).

## Migration { #umzug }

Under *Settings → Company → Migration*, the boss brings over the employees' data:

- **Connect mailbox** for Gmail, GMX, WEB.DE, Telekom, IONOS, STRATO or another
  IMAP server. Gmail needs an app password (turn on 2-Step Verification in the Google account,
  then *App passwords*), GMX and WEB.DE need IMAP access turned on. The
  sync runs every 15 minutes until the migration is complete; after that, set up forwarding at the old provider
  or switch the MX record of your own domain. The server needs
  outgoing port 993 for this.
- **Microsoft 365**: once per customer, in the
  [Microsoft Entra admin center](https://entra.microsoft.com) under *App registrations*, create an app
  “Kontext Umzug”, under *API permissions* add the **application permissions**
  `Mail.Read`, `Contacts.Read`, `Calendars.Read` and `User.Read.All` for Microsoft Graph
  (optionally `MailboxSettings.Read`, so Outlook categories keep their colors)
  and grant admin consent, and under *Certificates & secrets* create a
  client secret. Enter the directory (tenant) ID, application (client) ID and secret on the first
  “Connect mailbox → Microsoft 365”. The app can read all mailboxes of the tenant;
  after the migration, delete the secret or remove the app.
- **Upload file**: Outlook data file (`.pst`), contacts (`.vcf`) and calendars (`.ics`), for example
  from the Google export (*Google Contacts → Export → vCard*, *Google Calendar → Settings →
  Export*). The file stays in the data volume until the end of the migration and is then unpacked: for
  a 10 GB PST, have a good 20 GB free for a while.

A large migration takes several hours, with Gmail several days because of its daily limit, and with
Microsoft 365, Graph throttles when there are many requests; the
progress is shown on the same page, even after a restart.

Stalwart also takes only so many uploaded mails per account and hour (1000 or 50 MB by default).
A large first run stops there with a note: a migration via IMAP or from Microsoft 365 goes on by
itself in a later run, an Outlook file import has to be started again (mails already there are
skipped). To bring a large mailbox over in one go, raise `maxUploadCount` and `uploadQuota` in
Stalwart's JMAP settings and reload the settings (or restart Stalwart).
[More](architecture-company.md#umzug)

## If someone loses their phone with the authenticator app { #wenn-jemand-sein-handy-mit-der-authenticator-app-verliert }

Employees turn on sign-in with a code themselves under *Settings → Password and security*.
If the phone is lost, the boss resets the second step for the employee under *Settings → Company → Employees*
([what that ends](company.md#zweite-stufe-zurucksetzen)); after that, the employee signs in with just the password
again and sets up the code or a passkey anew.

## If nobody gets past the required second step { #zweite-stufe-notausgang }

If the company [requires a second step](company.md#zweite-stufe-pflicht) and nobody in Company admin gets in anymore, turn the
requirement off on the server. It applies at once, without a restart; codes and passkeys that are set up stay, and
the activity log notes it:

```bash
docker compose -f deploy/compose.yaml exec kontext bun server/second-step-off.ts
podman exec -it kontext bun server/second-step-off.ts      # with Quadlet
docker compose -f deploy/compose.yaml run --rm kontext bun server/second-step-off.ts   # if Kontext is not running
```

It also makes the passwords work again in mail programs that had expired in Stalwart because of the requirement, and names those
people. For this it needs `STALWART_ADMIN_KEY` and a running Stalwart. If it cannot reach Stalwart, the requirement is off
all the same, but it says so and ends with an error: run it again later. Doing so is always safe.

**Run it before you remove Kontext**, take away its `STALWART_ADMIN_KEY`, or go back to a Kontext version whose settings do
not have “Mail programs and phones” yet, while a second step is required. Otherwise those passwords stay expired, and only a
Stalwart admin can lift that, by clearing the password's expiry date (3 February 2001) on each account.

With `--show` it only prints the deadline and whose password has expired. If just one person is locked out, another admin
[resets their second step](company.md#zweite-stufe-zurucksetzen) instead.

If Kontext cannot read the deadline from its database, it lets nobody in and says so on the page; the same command
helps there too.
