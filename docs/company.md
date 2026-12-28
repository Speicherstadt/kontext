---
description: >-
  Company admin without IT skills: create and block employees, shared mailboxes with
  permissions, out of office with a deputy, company signature, offboarding with handover, migration from
  Microsoft 365, Gmail, GMX, Outlook (PST) and Google export.
---

# Company admin and migration

Under *Settings → Company* the boss (or the office manager) runs the company themselves – without
Stalwart's admin interface and without IT skills.

## Employees and mailboxes { #mitarbeiter-und-postfacher }

Under *Employees*.

- **Add employees** with a starting password, reset password, **Block access** (mail keeps arriving), further
  addresses like buchhaltung@. You change your own password under
  [*Settings → Password and security*](app.md#profil-passwort-und-anmeldung-mit-code); if you no longer know it,
  another admin resets it for you.
- **Second step:** the list shows for each person whether a code, a passkey, both or no second step is set up, and
  above it for how many (blocked people do not count).
    - People who sign in with the [company account](#sso) show “Via company account” and are counted separately:
      whether it asks for a second step is up to the provider.
    - Set up does not mean required: with only a passkey, the password alone still signs in, in Kontext and in mail
      programs, unless you [require it](#zweite-stufe-pflicht).
- **Lost phone:** [Reset second step](#zweite-stufe-zurucksetzen) on the person's entry.
- **Out of office for colleagues** (for example during illness) with the deputy in the reply.
- **Rules for employees:** *Rules* on the person's entry, for example “mails from the supplier into the
  Bestellungen (orders) folder” for a new colleague.
    - They are the same rules as under *Settings → Rules* of the person: she sees the ones the boss created there
      like her own and can change or delete them; conversely the boss sees her own.
    - “Also apply to mail already in the Inbox” acts on her inbox.
    - Only those who may open the company admin can get to other people's rules.

    ![Rules of Anna Weber in the company admin: mails from the wholesaler as read, emergency service flagged](screenshots/employee-rules.png)

- **Offboarding:** block access, hand the mailbox over to a colleague, forward new mails and reply automatically –
  nothing is deleted.
- **Delete account** on the person's entry, only with Stalwart Enterprise: the dialog says how many days it can
  still be restored ([Deleted accounts](#geloschte-konten)), or, as long as no retention is set, that it is gone for
  good with all mails, calendars, contacts and files. With Stalwart Community there is no deleting, only offboarding:
  that way nothing there is lost with one click. Your own account cannot be deleted.
- **Stalwart Community or Enterprise:** Kontext runs with both. Under *Employees* you see which edition the server
  has; Kontext detects an Enterprise license by itself ([Installation](installation-enterprise.md#stalwart-enterprise)). With
  a license, below that you see how many mailboxes are in use (for example “12 of 25 mailboxes in use”, shared
  mailboxes count too), until when it is valid and for which domain; from 90 % in use or 30 days before it ends, it
  warns.

### Require a second step { #zweite-stufe-pflicht }

Under *Employees*, **Second step for everyone → Require** makes a code or a passkey mandatory from a deadline. One of
the two is enough, and signing in with the [company account](#sso) counts as well. The dialog says first who has
none yet and what stops working. You can only turn it on, move the deadline or turn it off while signed in with a second step yourself.

- **Until the deadline**, people signed in without a second step see a notice across the top with the date and the
  way to set it up. Closed, it comes back the next day. AI agents and app passwords that will stop working are
  marked in the settings.
- **From the deadline**, Kontext shows everyone signed in with just a password only the page to set up a code or a
  passkey. They then sign in with it once and carry on.
    - This also applies to new people the first time they sign in, and to a page that is still open.
    - A mail being written then is saved as a draft just before, except one to be sent confidentially, which has no
      draft. A call or download that is already running finishes.
- **AI agents and app passwords from Kontext** created without a second step stop working and have to be created
  again. The main password no longer works for [tasks over CalDAV](tasks.md); use an app password.
- **Mail programs and phones** that sign in directly at the mail server (Outlook, Apple Mail, Thunderbird; IMAP, SMTP,
  calendar, contacts, Exchange) need an app password.
    - From the deadline, the password of everyone without a second step no longer works there, within five minutes;
      people with a code already need an app password.
    - Each person creates one per device under *Settings → Password and security → Mail programs and phones*, best
      before the deadline: after it, this only works once the second step is set up.
    - New mail keeps arriving, and forwarding, out-of-office replies and scheduled mails keep running.
    - A phone connected over Exchange ActiveSync does not ask for a password then, but shows an empty mailbox; with
      the app password everything is back.
- **Not covered:** someone with only a passkey and no code can still sign in to mail programs with the password; the
  mail server cannot ask for more there. An app password from the mail server keeps working whenever it was created. Each
  person sees theirs under *Settings → Access*.
- **New app passwords are reported.** Someone with a stolen password could create one and keep reading mail with it, before
  the deadline or, with direct access to the mail server's own interface, after it. So once a second step is required:
    - every new app password for mail programs and every API key at the mail server is in the
      [activity log](#protokoll) within a few minutes and goes to the person as a mail;
    - if it was created after the deadline without a second step, the mail also goes to everyone in Company admin.

    Kontext does not block it. If it was not the person, issue a new password and have the app password revoked: it
    keeps working otherwise. Those that existed before you turned on the requirement are not reported.

- **Other password expiry stays.** If you gave a password an expiry date in Stalwart yourself, Kontext does not change it,
  and that password works in mail programs until then. Shared mailboxes, rooms and Stalwart's own admin accounts are left
  alone; an account for a device such as a scanner counts as a person if it has the normal role, so give it an app password.
- **If a second step goes away**, for example because someone turns their code off or you reset it, it no longer
  counts for the devices signed in with it: Kontext asks for a new one within a few minutes.
- **Someone who only has a stolen password** could set up a second step before the person does. Kontext cannot
  prevent that, but reports it:
    - Once it is required, every code or passkey that is added is in the [activity log](#protokoll) and goes to the
      person as a mail; from the deadline also to everyone in Company admin if the account had none before. If it was
      added in the settings or directly at the mail server, this takes a few minutes.
    - If it was not the person, reset the password and then the second step.
    - To keep the risk small, choose a short deadline and ask those who are left to set it up before it.
- **With an external directory** (LDAP or SQL) checking the passwords, it cannot be turned on: the mail server
  then offers neither codes nor passkeys. If one is connected later, codes and passkeys no longer count and those
  people do not get in: turn it off [on the server](installation-company-admin.md#zweite-stufe-notausgang).
- **If nobody gets in anymore**, the person looking after the server
  [turns it off there](installation-company-admin.md#zweite-stufe-notausgang).

### Reset second step after a lost phone { #zweite-stufe-zurucksetzen }

**Reset second step** on the person's entry removes the sign-in with code and all passkeys. It is there as soon
as either is set up, but not for people who sign in with the company account. After that:

| Access | After the reset |
| --- | --- |
| Kontext on all devices, including the lost one, and [Documents](documents.md) | signed out |
| AI agents and app passwords from Kontext | stop working, have to be set up again |
| Other programs signed in directly with the mail server via OAuth | signed out if a passkey was removed; otherwise they stay signed in |
| App passwords from the mail server (Stalwart) | keep working |
| Mail programs with the password | the password alone is enough, also where a code blocked it before; if a second step is [required](#zweite-stufe-pflicht), it no longer works there |
| Signing in to Kontext | with the password alone, until the person sets up a second step again; if it is [required](#zweite-stufe-pflicht), only to set it up |

- **Reset the password too** if someone could know it, or it is saved on the lost device (mail program, browser).
  App passwords from the mail server outlast that as well; the person revokes them under *Settings → Access*.
- **Your own account:** you are signed out as well, in this browser too, and only your password gets you back in.
  Reset it only if you know the password. If someone else could know it, change it afterward under
  *Settings → Password and security*.
- **Blocked people** stay blocked.
- If the signing out fails after the code and passkeys are gone, the dialog says so and stays open: “Reset” again
  makes up for it. The [activity log](#protokoll) marks that change as “Only partly done”.

### Deleted accounts { #geloschte-konten }

Only with Stalwart Enterprise ([Installation](installation-enterprise.md#stalwart-enterprise)); with Community
the section is missing. With a license Stalwart keeps a deleted account for a while, together with
mails, calendars and files, and only deletes it for good after that. Under *Employees →
Deleted accounts* you find:

- **Keep for (days):** how long Stalwart keeps deleted accounts (in Stalwart
  `archiveDeletedAccountsFor` under *Data Retention*). At first 0: even with a license
  Stalwart then deletes for good right away. A new time applies to accounts deleted after that.
- **the accounts that are still there**, with address, when deleted and when gone for good – also
  ones deleted in Stalwart's interface, if they belong to the company's domains, and shared
  mailboxes.
- **Restore:** The account is back, with its mails, calendars, contacts and
  files. Stalwart only recreates it with name and domain; Kontext gives a person a new
  password (shown once) and gives back their shared mailboxes, as far as they still exist.
  The company admin enters the name, further addresses, the right for the company admin and a blocked access
  again afterwards; folders the person had shared, she shares
  again.

## Shared mailboxes and rooms { #gemeinsame-postfacher }

- **Shared mailboxes** with permissions per person: no access, read only, read and send; separate rules per mailbox.
- **Keep sent mails** (in the mailbox's dialog):

    | Choice | Where draft and sent mail are |
    | --- | --- |
    | *Only in the shared mailbox* (default) | in its folders, also when someone writes as this address from their own mailbox |
    | *In the shared mailbox and with the sender* | plus a read copy in the writer's Sent folder |
    | *Only with the sender* | from their own mailbox: in their own mailbox, without “(mailbox)” in the sender name |

    Whoever writes in the shared mailbox itself always sends through the mailbox. [More](mail-writing.md#as-shared)

- **Remind of open mails** (in the mailbox's dialog): off (default) or after more than one, two, three or five
  working days. [More](mail-team.md#overdue)
    - From then on overdue mails are marked in the list, and the person in charge, or without one every member, is
      notified once per mail.
    - Switching it on for a mailbox with many old open mails sends each person one notification with their number.
    - A mail reminded of once stays so, also when you change the period or switch it off and on again.
- **Rooms and equipment** (*Settings → Company → Rooms and equipment*): meeting rooms, company cars or equipment as
  separate resource accounts (`x:Account` with `@type: "Resource"`) with type (room or equipment), location, seats,
  managers and booking rule – automatic (optionally with double bookings, recurring events, external invitations,
  lead time and maximum duration) or by hand.

## Texts for the whole company { #firmenweite-texte }

### Company signature

For everyone at once, with `[Name]` and `[E-Mail]` per sender and `[Telefon]`, `[Mobil]`, `[Position]`,
`[Abteilung]`:

- Each person enters the latter four once under *Settings → Profile* (“Details for the signature”), and their
  signature is updated right away. A line whose value is missing is left out – nobody has “Mobil:” without a number.
- A logo and a finished signature as HTML work as in [your own signature](mail-signatures.md);
  `[Name]` and the other fields work in the HTML too, and the preview fills them with sample details.
- With “Another template” there can be several, each with a name; you choose which one is the default for new mails
  and which one for replies and forwarded mails.
- Employees see changes only after “Apply to everyone”. It puts the default into every sender address; a signature
  somebody wrote themselves is kept under “More signatures” in their settings.
- If that fails for somebody, for example because the mailbox is full, their signature stays as it was, and a message
  says for how many people it failed.

![Details for the signature in the profile: position, department, phone, mobile](screenshots/signature-details.png)

### Legal footer

*Settings → Company → Legal footer*: what has to be under every business mail – company with legal form, registered
office, register court and commercial register number, managing directors, VAT ID (§ 35a GmbHG, § 37a HGB).

- Once entered, Kontext adds the text when sending under every mail of all employees, also from shared mailboxes,
  encrypted and signed; unlike the signature, nobody can leave it out or change it.
- Plain text only, line breaks are kept; if empty (as it is at first) Kontext adds nothing.
- Whoever sends with another mail program over IMAP and SMTP (for example on the phone) does not get it: Kontext
  cannot add anything there.

### Out-of-office templates

*Settings → Company → Out-of-office templates*: a few texts with a title (“Urlaub” (holiday), “Krank” (sick)) that
each person can pick for their out-of-office reply, and the company admin under “Set out of office”. Kontext fills
in `{Name}`, `{Bis}` and `{Vertretung}`; a line whose value is missing (no end date, no deputy) is left out. At first
there are none.

## Email security { #e-mail-sicherheit }

### External recipients and lookalikes

**External recipients** (“External” notice, off until turned on):

- Mails from outside carry the “External” tag when reading and its globe in the list, recipients outside are marked
  while writing, and before sending or inviting outside Kontext asks once ([Mail](mail-sending.md#external)).
- Your own domains count as internal, and so do the **Partner domains** entered here (one per line, for example the
  tax advisor's office).
- Mails from domains that only look like one of these warn even while the notice is off
  ([Lookalike domains](mail-security.md#lookalike)).
- A real customer whose domain only resembles one of yours (`schmitt.de` beside `schmidt.de`) goes under **Trusted
  domains**, not under partners: it stays external, but no longer counts as a lookalike once its sender is verified.
  Every other check stays (unverified sender, different reply address, “Name mismatch”, links, attachments, spam
  filter and AI).

**Sender logos** (on the same page, off until you turn it on): whether Kontext shows the
[logo of companies you know](mail-reading.md#pictures) next to their mail.

- For this, the server asks the senders' websites.
- Partner and trusted domains count for everyone, the domains in a shared address book for those who can see it; a
  contact in an address book you share with nobody does not count.
- Both switching on and off take effect at once. Turned off, the server asks no website and deletes the stored logos.

### Phishing, spam and checks

Under *Settings → Company → Email security* unless named otherwise.

- **Report phishing:** an address, for example that of your own IT or the IT service provider. Once entered, every
  mail has **Report as phishing** under “More actions”: Kontext sends the mail as an attachment (.eml, with all
  headers) to this address, without a copy in “Sent”, and moves it to spam. If empty (as it is at first), the item
  does not exist. The same address receives **Report false alarm** from the lookalike warning
  ([Lookalike domains](mail-security.md#lookalike)).
- **AI spam filter** (only with Stalwart Enterprise; with Community there is only a notice): provider (Anthropic,
  OpenAI, Google Gemini or your own Ollama server), model, API key – or the one of the assistant in chat – and
  whether the verdict counts in the spam score or is only observed. Stalwart asks the model about the mails its
  filter is unsure about; Kontext shows the verdict when reading ([Mail](mail-security.md#ai)). What goes to the
  provider is described under [Installation → AI spam filter](installation-enterprise.md#ki-spamfilter).
- **Check security:** SPF, DMARC, MTA-STS, TLS-RPT, DANE and HTTPS of your own domain
  ([Encryption](encryption.md#baustein-1-grundschutz-unsichtbar-fur-alles)).

### Encryption

- **Encrypt when sending** (*Settings → Company → Email security*): a switch with which Stalwart itself encrypts mails to recipients outside the company if
  it knows their key, and the list of these keys – pasted, looked up by Stalwart (Web Key Directory,
  keys.openpgp.org) or learned from received mails; each can be removed
  ([Encryption](encryption.md#verschlusseln-durch-stalwart)).
- **S/MIME authorities** (*Settings → Company → S/MIME authorities*): certificates of authorities the company trusts
  for S/MIME, in addition to Mozilla's list – for example the root of a state administration or a chamber (.cer,
  .crt, .pem). Each is shown with name, issuer, validity and fingerprint and can be removed again
  ([Encryption](encryption.md#baustein-4-vertraulich-senden-fur-alle-empfanger)).

### Outlook and phone apps (Exchange, Beta)

*Settings → Company → Email security* turns on Exchange and ActiveSync in Stalwart (`x:Exchange.enable`), so that Outlook, iPhone and Android can sync
mail, calendar and contacts directly ([App](app.md#profil-passwort-und-anmeldung-mit-code),
[Installation](installation-updates.md#stalwart-121)).

## Sign out after inactivity { #abmelden-bei-untatigkeit }

*Settings → Company → Sign out after inactivity*, for computers several people use (reception, front desk). The
company admin chooses a time – off (as it is at first), 15 or 30 minutes, 1, 4 or 8 hours.

- If nobody has moved the mouse, clicked or typed for that long, Kontext asks “Stay signed in?” and counts down one
  minute (for short times at most half).
- Moving the mouse does not answer the question, only “Stay signed in” (or closing).
- Without an answer Kontext saves mails being written as drafts and signs out, back to the sign-in.
- Input in one tab counts for all tabs in the same browser, and so does a running call.
- If the browser was closed longer than the time allows, Kontext signs out right away the next time it is opened.
- Whoever only writes in *Documents* is also asked: Kontext does not see input in its own frame.
- It applies to the web app; mail programs over IMAP and calendar apps over CalDAV stay signed in.

![“Angemeldet bleiben?” (Stay signed in?) with a countdown over the inbox](screenshots/idle-logout.png)

## Calendar, chat and telephony { #kalender-chat-telefonie }

- **Calendar availability:** turn on for everyone.
- **Team chat:** retention period.
- **Telephony:** the phone system (Fritzbox or cloud phone system), who rings, voicemail, opening hours
  ([Telephony](telephony.md)).

## Server, backup and records { #server }

- **Backup:** where backups go, how the last run went, how full the storage is, the time of the nightly backup and
  “Back up now”, plus the log. For this the units must be set up on the server
  ([Installation → Backups](installation.md#5-backups)); otherwise it says “Control isn’t set up on the server”.
- **Activity log:** who changed what in Company admin, when, and for whom ([below](#protokoll)).
- **Server health** (only with Stalwart Enterprise; with Community the entry is missing) under *Settings → Company →
  Server health*, for the last 24 hours or 7 days:
    - how many mails arrived, were filed as spam, were sent or were undeliverable, plus a small chart per hour or day;
    - failed sign-ins (and how many addresses Stalwart blocked because of them), what is waiting in the queue and how
      much storage the mailboxes use;
    - **Delivery problems**: mails to recipients outside that did not arrive, with the reply of the other server
      (“550 5.1.1 User unknown”) and whether Stalwart has given up or will try again.

    For this Stalwart must record metrics and deliveries ([Installation](installation-enterprise.md#serverzustand)).

- **Company logo** (only with Stalwart Enterprise; with Community the entry is missing) under *Settings → Company →
  Company logo*. Stalwart sends some mails itself – the **reminder by mail** for an event and mails about invitations
  when someone invites from the phone or a calendar program (CalDAV) or replies in the calendar. There the company
  logo then appears instead of Stalwart's (PNG, JPEG, WebP or SVG up to 256 KB; PNG is shown by all mail programs,
  Stalwart turns SVG and WebP into PNG for the mails). The mails themselves follow Stalwart's built-in templates
  ([how it works](architecture-company-texts.md#firmenlogo)).
- **Deleted items** (only with Stalwart Enterprise; with Community neither of the following exists):
    - Under *Backup* the company admin sets how many days Stalwart keeps permanently deleted mails – 0 (as it is at
      first) keeps nothing; the duration applies to what is deleted from then on.
    - For that long each person gets their mails back themselves under *Settings → Deleted items*
      ([Mail](mail-organize.md#restore)).
    - On an employee's entry and on every shared mailbox, **Deleted items** opens the same list for that account:
      restore (into the inbox) or delete permanently.
    - For this the Kontext server needs the permissions `sysArchivedItem…` and `sysDataRetention…`, which the
      [setup command](installation.md#einrichtungsbefehl) grants.

### Activity log { #protokoll }

Under *Settings → Company → Activity log*.

Every change in Company admin leaves one entry: who made it, when, what it was (“New password issued”,
“Mailbox changed”) and for whom – so a company with several admins can answer who gave Anna access to
rechnung@, and when. The list shows the newest first and can be filtered by person or account (as the one who
acted and as the one affected) and by type. **Export as CSV** saves the current selection, all of it and not
only what is on the page, ready for Excel. Only people who may use Company admin see it.

- **What is stored:** time, name and address of the person who acted and of the accounts affected (they stay
  readable after an account is deleted), the kind of change, and for settings what was set, for example “Switched
  on” or the number of days.
- **What is not:** passwords, codes, keys and tokens, the text of signatures, rules and replies, or anything about
  who read which mail. A new password only shows as “New password issued”.
- **What does not appear:**
    - changes that were refused;
    - what people change for themselves (their own password, their own deleted items), except that while a
      second step is [required](#zweite-stufe-pflicht), adding one and new app passwords for mail programs
      do appear;
    - changes made outside Kontext, in Stalwart's own interface or by an identity provider over SCIM.
- An entry marked **Only partly done** means that a later step failed after the first had taken effect: after such
  an offboarding the person is locked out, but the mailbox may not have been handed over yet.
  After a new SCIM token it means that the old one probably still works.
- **Retention:** one year at first; under the list you can choose 3 months to 10 years. Kontext deletes older
  entries by itself, right away when you shorten the time. There is no “forever”, because entries name people.
  Changing the retention is an entry too.
- Nobody can change or delete a single entry, not even an admin. Whoever runs the server can reach the database;
  the log is no proof against them.

The log starts with the update that brought it; earlier changes are not in it.

## Sign-in with company account (SSO) { #sso }

Only with [Stalwart Enterprise](installation-enterprise.md#stalwart-enterprise); in the Community edition
the entry is missing. Under *Settings → Company → Sign-in with company account (SSO)* the
employees of a domain sign in with the company's account – Microsoft Entra ID, Google Workspace,
Keycloak or another OpenID Connect provider – instead of with a password for Kontext. The
steps for Entra ID are in the [installation guide](installation-sso.md#sso-entra-id).

- **Provider:** issuer URL, client ID and secret of the app registered with the provider for Kontext
  (with the redirect URL shown), the scopes, the audience of the tokens
  (`aud`, empty means client ID) and which claims carry address, name and groups. For
  providers whose access tokens are not JWTs (Google), choose “Ask the provider
  (UserInfo)”. **Test connection** checks whether the provider answers and whether Stalwart sends the
  sign-in for each domain to it.
- **Domains:** per domain *Sign-in with company account* and *Accounts over SCIM*. With the company account
  Stalwart **no longer accepts passwords** for the domain – not in mail programs either; there
  app passwords apply, which Stalwart still checks before the directory. Whoever signs in for the
  first time gets their account automatically, unless SCIM is on.
- **Sign in:** On the sign-in page enter the address; if it belongs to such a domain,
  the password field disappears and **Continue with company account** leads to the provider and back.
- **Accounts over SCIM:** The provider creates the accounts itself, changes names and addresses and blocks people
  who have left.
    - The card shows the **SCIM endpoint** (`https://<Kontext>/scim/v2`) and generates the **token** for it, which is
      shown only once; a new one replaces the old one.
    - If Stalwart does not confirm that the old one is deleted, the card shows the new token with a warning that the
      old one probably still works: create a new token once more, or delete the old ones in Stalwart, in the account
      `kontext-server@`.
    - In the employee list these accounts carry the **SCIM** tag; name, addresses and block cannot be changed there,
      because the next sync would reset them.
    - For accounts with a company account “Reset password” is missing.
    - Deleting over SCIM works because the setup command gives the role `Kontext-Server` the right
      `sysAccountDestroy`; on an older server only after it has run again, until then the provider only blocks.
- **Remove provider** releases the domains; whoever only had the company account then needs a
  password (*Reset password*). If that includes you, another admin has to reset yours.

## Migration to Kontext { #umzug-nach-kontext }

Under *Settings → Company → Migration* the boss fetches an employee's data from the old
system; a migration can be repeated safely, duplicates are skipped.

| From | How | What comes along |
| --- | --- | --- |
| **Gmail, GMX, WEB.DE, Telekom, IONOS, STRATO, your own server** | IMAP with (app) password, synced every 15 minutes until finished | Mails with folders or labels and keywords |
| **Microsoft 365** | an app in the company's Microsoft account (Graph) | Mails with folders and Outlook categories, contacts, events and series |
| **Outlook (PST file)** | upload | Mails, contacts, events |
| **Google export** | upload vCard and iCalendar | Contacts and calendars |

A mailbox holds up to 30 categories. If the old one brings more, those already in the new mailbox stay, and
the migration's entry lists the categories without room; all mails come along. Create one of them later under the
same name, once there is room, and it shows on its mails.

Whoever wants to keep their old address permanently connects it as a
[further mailbox](mail-addresses.md#weitere-postfacher-gmail-gmx-webde-co).

Setup: [Installation → Turn on company admin](installation-company-admin.md#firmenverwaltung-einschalten)
and [Migration](installation-company-admin.md#umzug). Technical details: [Architecture → Company admin](architecture-company.md#firmenverwaltung)
and [Migration](architecture-migration.md#umzug).
