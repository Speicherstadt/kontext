---
title: "Extra steps per Stalwart version"
description: >-
  What to do when you update Stalwart past 1.0.3, 1.1.1, 1.2.2, 1.2.3, 1.2.4 or 1.3.1: roles,
  logo, spam rules, relay routes and clients.
---

# Older Stalwart versions

Follow the sections for every version you skip, here and on [Updates](installation-updates.md#stalwart-140) (1.4.0, 1.3.2, 1.2.1, 1.1.0). How to update: [Updates](installation-updates.md#6-updates).

Jump to: [1.3.1](#stalwart-131) · [1.2.4](#stalwart-124) · [1.2.3](#stalwart-123) · [1.2.2](#stalwart-122) · [1.1.1](#stalwart-111) · [1.0.3](#stalwart-103)

## Stalwart 1.3.1 { #stalwart-131 }

Stalwart has withdrawn 1.3.1; raise to [1.3.2](installation-updates.md#stalwart-132) instead. Coming from 1.2, run the [setup command](installation.md#einrichtungsbefehl) once more after the update.

Kontext needs nothing else from 1.3. With an older Kontext version, a sign-in refused because the OAuth client is missing only logs “unavailable”, without the hint to run the setup command.

- **Default roles (optional):** 1.3 adds rights for booking pages, polls and video providers (`sysBooking*`, `sysPoll*`, `sysVideoProvider*` and others). Kontext does not use them.
- **Only Stalwart's own default roles** lack them on a server set up before 1.3. To add them, start Stalwart once with `STALWART_UPDATE_ROLE_PERMISSIONS=true` ([how](installation-updates.md#role-permissions)) and remove the variable again.
- **Booking pages and polls:** their public pages (`/book`, `/poll`, `/video`) are not routed by Caddy, so not reachable from outside; Kontext's own `/rsvp` page stays as it is.
- **The setup command** turns booking pages and polls off until Kontext supports them ([details](installation-setup-command.md#sets-up)).
- **Calendar items from Outlook** (Exchange, ActiveSync) now keep their HTML description instead of being flattened to text.
- **WebUI** 2.3.0 is not needed by Kontext.

## Stalwart 1.2.4 { #stalwart-124 }

Raise `STALWART_VERSION=1.2.4` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.2.4`) together with the new Kontext version, not before: 1.2.4 moves the company logo (Enterprise) from its *Enterprise* settings to the new *Branding* settings, and only this Kontext version reads it there.

!!! warning "Logo and templates can be lost"

    On its first start, 1.2.4 moves an existing logo by itself. A logo larger than 256 KB is dropped. Your own HTML templates for its calendar mails are deleted.

1. **Default roles:** on a server set up before 1.2.4, the admin role lacks `sysBrandingGet` and `sysBrandingUpdate` (and `sysMessagingGateway*`, which Kontext does not use). Start Stalwart once with `STALWART_UPDATE_ROLE_PERMISSIONS=true` ([how](installation-updates.md#role-permissions)) and remove the variable again.
2. Run the [setup command](installation.md#einrichtungsbefehl): it gives `Kontext-Server` the two rights.

If step 1 is missing, the command says so (“Hinweis: Stalwarts Admin-Rolle fehlen die Rechte für das Firmenlogo”) and sets up everything else.

- **Dropped logo:** its mails carry Stalwart's own logo until you upload a smaller one under *Company logo*.
- **Deleted templates:** Stalwart no longer supports them. The mails use built-in templates with the logo, and *Administration* no longer offers templates.
- **New limits:** PNG, JPEG, WebP or SVG up to 256 KB (before 1 MB, also GIF and ICO).
- **Old GIF or ICO:** a smaller one stays stored, but Stalwart no longer shows an ICO in its mails; upload it again as PNG.
- **WebUI:** Stalwart's changelog also asks for 2.2.0, which shows the new branding settings; Kontext does not need it. Stalwart fetches new versions itself (`autoUpdateInterval`, 90 days by default); to get it at once, run the action `UpdateApps`.

## Stalwart 1.2.3 { #stalwart-123 }

Raise `STALWART_VERSION=1.2.3` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.2.3`) together with the new Kontext version, not before.

1.2.3 renames the setting for how long deleted mails are kept (*Administration → Backup*) from `archiveDeletedItemsFor` to `archiveDeletedEmailsFor`, and only this Kontext version uses the new name. Stalwart keeps the stored value; there is nothing else to do.

## Stalwart 1.2.2 { #stalwart-122 }

Raise `STALWART_VERSION=1.2.2` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.2.2`). Two notes for existing servers:

!!! warning "Relay routes lose their credentials"

    If you set up your own SMTP relay routes with `authUsername` and `authSecret` in Stalwart, enter the credentials again in the new `auth` setting after the update; the old fields are not carried over.

- **Spam filter rules:** after the update, update them to at least version 3.0.5 (maintenance task `SpamFilterMaintenance` with `maintenanceType: "updateRules"`) so that the new QR code signals are scored.
- **Deleting a passkey** now ends all signed-in sessions of the account (as with a password change). Kontext says so in the confirmation and signs the session out right afterwards.

## Stalwart 1.1.1 { #stalwart-111 }

**Masked addresses** are available in every edition, even without an Enterprise license: under *Settings → Masked addresses*, everyone creates their own addresses per website or shop ([Mail](mail-addresses.md#maskierte-adressen)). The *User* role already has the permissions.

Raise `STALWART_VERSION=1.1.1` in `deploy/.env` (Quadlet: `Image=…/stalwart:v1.1.1`) together with the new Kontext version; coming from 1.0.x, also do the step under [1.1.0](installation-updates.md#stalwart-110). With an older Stalwart without a license, the page says that Stalwart 1.1.1 is needed.

## Stalwart 1.0.3 { #stalwart-103 }

1.0.3 no longer knows *First-party* clients: a registered client only gets the scopes it requests and that it allows. Kontext requests `urn:stalwart:oauth:scope:full` from this version on.

!!! warning "Without the scope nobody can sign in anew"

    The client `kontext` needs the scope **Full**, otherwise Stalwart rejects every new sign-in.

The [setup command](installation.md#einrichtungsbefehl) adds it: run it once after updating Kontext and Stalwart. By hand, it is under *Management → Directory → OAuth Clients* (as superuser), or with the [API helper](vps-stalwart.md#10-stalwart-ohne-oberflache-einrichten):

```bash
/root/stalwart-api.sh '[["x:OAuthClient/get",{"ids":null,"properties":["clientId","scopes"]},"0"]]'
/root/stalwart-api.sh '[["x:OAuthClient/set",{"update":{"<id von kontext>":{"scopes/full":true}}},"0"]]'
```

- **Update together:** with Compose, raise `KONTEXT_VERSION` and `STALWART_VERSION=1.0.3` in `deploy/.env` at the same time. With a Kontext up to 0.1.22, 1.0.3 no longer lets anyone sign in anew, because the old Kontext does not request the scope.
- **Everyone signs in once again:** Stalwart discards grants from the *First-party* time as soon as Kontext renews the token (`invalid_grant`); Kontext then ends the session and shows the sign-in.
- **Default roles:** started once with `STALWART_UPDATE_ROLE_PERMISSIONS=true`, Stalwart adds the permissions added since 1.0.0 (for example encryption in the administration); afterwards remove the variable again. Kontext needs this only for the [storage key](installation.md#speicher-verschlusseln), if the setup command points it out.
