---
title: "Stalwart settings for Kontext"
description: >-
  The values to set in Stalwart after the setup command: client IP, allowed network, ban time,
  search language, requests, invitations and sign-in.
---

# Stalwart settings

Steps 5–13 of [Setting up Stalwart](installation.md#3-stalwart-einrichten), in Stalwart's admin interface. To do the same from the command line, see [Stalwart without the web interface](vps-stalwart.md).

Jump to: [Addresses and bans](#addresses) · [Search and requests](#search) · [Invitations and sign-in](#sign-in)

## Addresses and bans { #addresses }

!!! warning "Do step 6, or everyone can get locked out"

    Kontext signs everyone in from its one address. Without the entry, Stalwart blocks it after 100 failed attempts a day (`authBanRate`), and with it Kontext for everyone.

5. **Client IP source:** under *Settings → Network → HTTP → General*, section *Proxy*, choose *X-Forwarded-For header* (`clientIpSource: xForwardedFor`). Leave *Trusted proxy hops* at 1 (`forwardedHops`).
6. **Allowed IPs:** under *Security → Allowed IPs*, enter the container network **`10.89.250.0/24`** (`AllowedIp`).
7. **Ban duration:** under *Security*, set one (`authBanPeriod`, `scanBanPeriod`, e.g. one day). Without a duration, a ban lasts forever.

With step 5, Stalwart sees the real IP addresses for CalDAV/CardDAV and Autoconfig (through Caddy); it takes the last entry, which Caddy sets. Kontext itself slows down password guessing: 10 failed attempts per username in 15 minutes, plus 10 sign-ins per IP address per minute.

## Search and requests { #search }

8. **Search:** under *Search*, set the **default language** to German (`de-DE`). Stalwart then builds German word stems, even for short mails whose language it cannot detect reliably.
9. **JMAP:** under *JMAP*, set **concurrent requests** (`maxConcurrentRequests`) to 16.

??? note "Why 16 concurrent requests"

    Otherwise Stalwart allows 4 per person, for all tabs and devices together. Kontext sends more at once on startup (folders of each mailbox, list, conversations), and Stalwart rejects anything above that. Kontext retries a request rejected this way a few more times after a short pause; only then does it show an error.

## Invitations and sign-in { #sign-in }

10. **Invitations:** in the calendar settings (`x:CalendarScheduling`), **turn off HTTP RSVP** (`httpRsvpEnable: false`), but leave scheduling itself (`enable`) on.
11. **SMTP sign-in:** in `x:MtaStageAuth`, `saslMechanisms`, delete the second rule, so that only `local_port != 25 && is_tls` → `[plain, login, oauthbearer, xoauth2]` remains.
12. **Kontext as an OAuth client:** required, otherwise nobody can sign in. The setup command (step 4) does it ([by hand](#oauth)).
13. **Directory queries:** required. The setup command does it ([by hand](#directory)).

Why 10 and 11:

- **Invitations:** Kontext sends them with its own buttons; Stalwart's buttons would point to an address where Caddy answers ([Invitations](architecture-calendar-invitations.md#einladungen)).
- **Buttons in Kontext's invitations** need Company admin (`STALWART_ADMIN_KEY`).
- **The deleted rule** offers `oauthbearer` and `xoauth2` on 587 **without TLS**: a token would travel in plain text if someone strips STARTTLS. Kontext itself sends via JMAP, not via SMTP.

## OAuth client by hand { #oauth }

Only needed if you don't use the setup command.

1. Under *Management → Directory → OAuth Clients*, create a client with the *Client ID* `kontext`.
2. Enter the *Redirect URI* `https://kontext.invalid/oauth` (never called) and the scope **Full** (`full`), without a secret.
3. Save the client. Only a superuser may set the scope `full`.

- **Why `full`:** Stalwart 1.0 accepts only clients it knows, and gives a token only the scopes the client allows. `full` gives Kontext's token all rights of the account that the settings and Company admin need ([Sign-in](architecture-sign-in.md#anmeldung)).
- **Entry missing:** Kontext writes `Stalwart lehnt die Anmeldung für Kontext ab (Unknown client id)` to the log on sign-in.
- **Scope missing:** it writes `… ab (invalid_scope)`.

## Directory queries by hand { #directory }

Under *Settings → Sharing* (`x:Sharing`), set `allowDirectoryQueries: true`, then reload the settings (*Reload*).

Without it, Kontext finds no colleagues (sharing, new chat, free times when inviting): Stalwart 1.0 otherwise rejects `Principal/query` (`The administrator has disabled directory queries`).

Next: back to [the setup command](installation.md#einrichtungsbefehl), [the boss's account](installation.md#chef-konto) and [disk and storage encryption](installation.md#4-platte-verschlusseln).
