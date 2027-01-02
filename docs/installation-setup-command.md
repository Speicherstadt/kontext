---
title: "What the setup command does"
description: >-
  What the Kontext setup command changes in Stalwart, what happens to existing roles and keys,
  storage encryption and what to do if it reports something.
---

# The setup command

Details on the command from [Installation](installation.md#einrichtungsbefehl). Run it after the installation and after every update.

Jump to: [What it sets up](#sets-up) · [Existing setup](#existing) · [Storage](#storage) · [Older Stalwart](#older)

## What it sets up { #sets-up }

- **OAuth client** `kontext` with the redirect URI `https://kontext.invalid/oauth` and the scope `full` (step 12); for an older client without `full`, it adds the scope.
- **Directory queries** are allowed, then it reloads the settings (step 13).
- **Availability** is visible only through calendar sharing: it turns off Stalwart's `shareFreeBusy` (from Stalwart 1.2).
- **Booking pages and polls** are turned off (`bookingEnable`, `pollEnable`).
- **Role** `Kontext-Server` with the rights from [Turning on Company admin](installation-company-admin.md#firmenverwaltung-einschalten); it inherits *User*.
- **Account** `kontext-server@firma.de` with this role and a random password, and an **API key** for it.
- **Storage** is encrypted and compressed ([below](#storage)).

It also checks, without changing anything, whether the default roles allow [passkeys](installation-updates.md#stalwart-110), working hours and [links for people outside](installation-updates.md#calendar-links), and says what is missing.

??? note "Why availability, booking pages and polls are switched off"

    `shareFreeBusy` otherwise shows everyone's availability to everyone, even when someone has chosen “No access” in Kontext.

    Stalwart 1.3 turns on `bookingEnable` and `pollEnable` in `x:CalendarScheduling` by default, but Kontext does not support them yet and Caddy does not route their public pages (`/book`, `/poll`). People could create bookings and polls that nobody can reach. Only the two switches change, no data; turning them on again in Stalwart brings everything back.

## Running it on an existing setup { #existing }

!!! warning "It removes a few rights from the role"

    On an existing `Kontext-Server` role it adds missing rights and removes only these obsolete rights if granted directly: `sysEnterpriseUpdate`, `sysCalendarAlarmGet`, `sysCalendarAlarmUpdate`, `sysCalendarSchedulingGet`, `sysCalendarSchedulingUpdate` and `actionInvalidateCaches`.

It lists the removed rights under “entfernt”. Other rights you added and inherited roles stay in place.

- **Account and key:** the command reuses the existing ones.
- **Key lost:** delete it in Stalwart on the account `kontext-server@` and run the command again.
- **Several domains:** `--domain firma.de` picks the one for the account the first time; after that it sticks to the account's domain.
- **Without a terminal** (for example in a script), it takes the credentials from the environment variable `STALWART_ADMIN` (`name:passwort`).

## Encrypting and compressing storage { #storage }

With `STALWART_BLOB_KEY` set ([Installation](installation.md#speicher-verschlusseln)), the command:

- **creates the key** `Kontext` in Stalwart (a `SymmetricKey` that reads its secret from the variable),
- **switches** mail (`Email`) and files (`FileStorage`) to Zstandard and this key and reloads the settings,
- **starts** the `BlobRecode` task, which rewrites everything already stored in the background.

That takes minutes to hours; the mail stays readable meanwhile. Later runs see that everything is in place and do nothing.

- **Variable missing:** Stalwart rejects the key; the command then only compresses and says so in a notice.
- **Own key:** if the admin has already set one up, it stays.
- **Updated from before 1.0.3:** the admin role may lack the permissions for keys (`sysSymmetricKey…`) and for rewriting (`taskBlobRecode`). The command still completes and says so.
- **Then** start Stalwart once with `STALWART_UPDATE_ROLE_PERMISSIONS=true` ([Stalwart 1.0.3](installation-stalwart-versions.md#stalwart-103)) and run the command again.
- **Rewrite did not happen:** run it with `--recode`, which starts it even without changed settings.

## If Stalwart is older { #older }

- **Too old for this Kontext version:** Stalwart refuses rights it does not know yet and the command says so. First raise `STALWART_VERSION` to the version from `deploy/.env.example` ([Updates](installation-updates.md#6-updates)), then run it again.
- **Updated from before 1.0.2:** the admin role lacks the rights for encryption (`sysEncryption…`, `sysExternalPublicKey…`). Stalwart lets the admin pass on only rights it has itself.
- **The command then** sets up everything else and leaves out only the rights for [encryption by Stalwart](encryption-send.md#verschlusseln-durch-stalwart); a notice says so.
- **To use it,** give the admin role these rights as Stalwart's [changelog for 1.0.2](https://github.com/stalwartlabs/stalwart/blob/main/CHANGELOG.md) describes, and run the command again.
