---
title: "Set up Stalwart from the command line"
description: >-
  Step 10 of the VPS guide: initial setup, certificate, port 587 and settings over Stalwart's API,
  lock the key and create the boss's account.
---

# VPS: Stalwart without the web interface { #10-stalwart-ohne-oberflache-einrichten }

Step 10 of [Setting up a VPS](vps.md). Everything from [Setting up Stalwart](installation.md#3-stalwart-einrichten) also works through Stalwart's management API (JMAP, `x:<Objekt>/get|set`), on the server against `127.0.0.1:8080`.

!!! danger "Otherwise Stalwart writes to DNS itself"

    With a Cloudflare token during initial setup, Stalwart creates **MX, SPF (`mx -all`) and DMARC (`p=reject`)** and with that immediately switches the domain's mail to the new server, even if it still runs elsewhere. So do the initial setup without DNS (`Manual`) and afterwards use the token only for the certificate and the DKIM keys.

Jump to: [Initial setup](#initial) · [Certificate](#tls) · [Settings](#settings) · [Setup command](#command) · [Lock the key](#schluessel-sperren) · [Boss](#vps-chef-konto)

## A small helper { #helper }

The credentials are in `/root/.stalwart-admin` as `name:passwort`:

```bash
cat > /root/stalwart-api.sh <<'SH'
#!/bin/sh
exec curl -s -u "$(cat /root/.stalwart-admin)" http://127.0.0.1:8080/jmap/ -H 'content-type: application/json' \
  -d "{\"using\":[\"urn:ietf:params:jmap:core\",\"urn:stalwart:jmap\"],\"methodCalls\":$1}"
SH
chmod 700 /root/stalwart-api.sh
```

## Initial setup { #initial }

Use the temporary password from `podman logs stalwart` (user `admin`; a new one after every restart before setup). Without a certificate and without DNS; Stalwart generates the DKIM keys, the log goes to `podman logs`.

```bash
curl -s -u 'admin:<vorläufiges-passwort>' http://127.0.0.1:8080/jmap/ -H 'content-type: application/json' -d '{
  "using":["urn:ietf:params:jmap:core","urn:stalwart:jmap"],
  "methodCalls":[["x:Bootstrap/set",{"update":{"singleton":{
    "defaultHostname":"mail.firma.de","defaultDomain":"firma.de",
    "requestTlsCertificate":false,"generateDkimKeys":true,"dnsServer":{"@type":"Manual"},
    "tracer":{"@type":"Stdout","ansi":false,"multiline":false,"enable":true,"level":"info",
              "lossy":false,"buffered":true,"events":{},"eventsPolicy":"exclude"}}}},"0"]]}'
```

1. The response contains the permanent admin (`admin@firma.de`) and its password.
2. Write it as `admin@firma.de:<passwort>` to `/root/.stalwart-admin` (`chmod 600`).
3. `systemctl restart stalwart`. Only after that do the mail ports run.

## Certificate and port 587 { #tls }

The certificate for `mail.firma.de` comes via DNS-01 through Cloudflare (Caddy has port 443). Stalwart only fetches it with DNS management; `publishRecords` needs at least one type, and `dkim` is harmless (its own names `v1-…._domainkey`, other DKIM records stay). Fill in the ids from the responses of `x:Domain/get`, `x:DnsServer/get`, `x:AcmeProvider/get`:

```bash
/root/stalwart-api.sh '[
 ["x:DnsServer/set",{"create":{"cf":{"@type":"Cloudflare","secret":{"@type":"Value","secret":"<cloudflare-token>"}}}},"0"],
 ["x:AcmeProvider/set",{"create":{"le":{"challengeType":"Dns01","contact":{"admin@firma.de":true},
   "directory":"https://acme-v02.api.letsencrypt.org/directory"}}},"1"]]'
/root/stalwart-api.sh '[["x:Domain/set",{"update":{"<domain-id>":{
   "certificateManagement":{"@type":"Automatic","acmeProviderId":"<acme-id>","subjectAlternativeNames":{"mail.firma.de":true}},
   "dnsManagement":{"@type":"Automatic","dnsServerId":"<dns-id>","origin":null,"publishRecords":{"dkim":true}}}}},"0"]]'
```

After one or two minutes the log shows `ACME order completed`; Stalwart renews on its own.

Stalwart's default listeners have 465 but not 587 (STARTTLS), which many mail programs use:

```bash
/root/stalwart-api.sh '[["x:NetworkListener/set",{"create":{"sub":{"name":"submission","protocol":"smtp",
  "bind":{"[::]:587":true},"useTls":true,"implicitTls":false}}},"0"]]'
```

## Settings { #settings }

These are the [settings from the installation](installation-stalwart.md): X-Forwarded-For, Kontext's network as allowed IP, ban period one day, German search, 16 concurrent JMAP requests, Stalwart's RSVP page off, authentication on 587 only after STARTTLS. The OAuth client and directory queries come with the [setup command](#command).

```bash
/root/stalwart-api.sh '[
 ["x:Http/set",{"update":{"singleton":{"clientIpSource":"xForwardedFor","forwardedHops":1}}},"0"],
 ["x:AllowedIp/set",{"create":{"k":{"address":"10.89.250.0/24","reason":"Kontext"}}},"1"],
 ["x:Security/set",{"update":{"singleton":{"authBanPeriod":86400000,"scanBanPeriod":86400000,
   "abuseBanPeriod":86400000,"loiterBanPeriod":86400000}}},"2"],
 ["x:Search/set",{"update":{"singleton":{"defaultLanguage":"de-DE"}}},"3"],
 ["x:Jmap/set",{"update":{"singleton":{"maxConcurrentRequests":16}}},"4"],
 ["x:CalendarScheduling/set",{"update":{"singleton":{"httpRsvpEnable":false}}},"5"],
 ["x:MtaStageAuth/set",{"update":{"singleton":{"saslMechanisms":{"match":{"0":{
   "if":"local_port != 25 && is_tls","then":"[plain, login, oauthbearer, xoauth2]"}},
   "else":"false"}}}},"6"],
 ["x:Action/set",{"create":{"r":{"@type":"ReloadSettings"}}},"7"]]'
```

- **`httpRsvpEnable`:** otherwise Stalwart's invitation mails have *Yes/No/Maybe* buttons pointing to `https://mail.firma.de/calendar/rsvp`; Caddy answers there, and the click ends in a TLS error.
- **Kontext's invitations** have buttons to its own page ([Invitations](architecture-calendar-invitations.md#einladungen)); Stalwart's mails only remain when a phone or mail program invites via CalDAV.
- **`saslMechanisms`:** Stalwart's default has a second rule that offers `oauthbearer` and `xoauth2` on 587 already **before** STARTTLS (an external scan reports this). Without it, 587 offers no `AUTH` at all in plain text, and all four as before after STARTTLS.
- **Check:** `printf 'EHLO test\r\nQUIT\r\n' | nc mail.firma.de 587 | grep -i auth` prints nothing. `ReloadSettings` loads this without a restart.

??? note "Silence “X-Forwarded-For header is missing” in the log"

    With `clientIpSource`, Stalwart expects the header on every HTTP request that doesn't come from `127.0.0.1`. Kontext talks to it directly, without the header, and every request writes that message (Stalwart then uses the connection's address). Remove the message from the log (id from `x:Tracer/get`); it only takes effect after a restart:

    ```bash
    /root/stalwart-api.sh '[["x:Tracer/set",{"update":{"<tracer-id>":{"events":{"http.x-forwarded-missing":true}}}},"0"]]'
    systemctl restart stalwart
    ```

## Setup command { #command }

The [setup command](installation.md#einrichtungsbefehl) sets up the OAuth client, directory queries and company admin. Here it takes the admin access from `/root/.stalwart-admin` (`-e STALWART_ADMIN` passes the variable through without writing it into the command line). The printed line `STALWART_ADMIN_KEY=…` goes into `deploy/kontext.env`. Run it again after every update.

```bash
STALWART_ADMIN="$(cat /root/.stalwart-admin)" podman exec -e STALWART_ADMIN kontext bun server/setup-stalwart.ts
nano /opt/kontext/deploy/kontext.env && systemctl restart kontext
```

By hand in the web interface (through the tunnel from [step 9](vps-kontext.md#9-kontext-mit-quadlet-starten)): [steps 12 and 13](installation-stalwart.md#sign-in) and [role, account and key](installation-company-admin.md#by-hand).

## Lock the key to the server { #schluessel-sperren }

The `Kontext-Server` role can impersonate every account and change accounts, so the key is worth as much as the admin password. Kontext only uses it from the container network.

!!! warning "Removes the account's password"

    Nothing needs it once the key exists (the setup command signs in with the admin). A wrong index removes the wrong credential: check it first.

1. Look up the account id with `x:Account/get` and the index of each credential in its `credentials` (the password is `"@type":"Password"`, the key `"@type":"ApiKey"`).
2. Allow the key only from the container network and remove the password:

    ```bash
    /root/stalwart-api.sh '[["x:Account/set",{"update":{"<kontext-server-id>":{
      "credentials/<password-index>":null,
      "credentials/<key-index>/allowedIps":{"10.89.250.0/24":true}}}},"0"]]'
    ```

3. Check that the lock holds: with a foreign address the key is refused, from the container network it works (`podman logs kontext` then shows no `401` from Stalwart either):

    ```bash
    K=$(grep '^STALWART_ADMIN_KEY=' /opt/kontext/deploy/kontext.env | cut -d= -f2-)
    curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $K" \
      -H 'X-Forwarded-For: 192.0.2.1' http://127.0.0.1:8080/jmap/session   # 403
    curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $K" \
      http://127.0.0.1:8080/jmap/session                                    # 200
    unset K
    ```

- **Covered:** a leaked key is useless from the internet, because every way in from outside (Caddy, the mail ports) passes Stalwart the real address.
- **Not covered:** whoever reaches port 8080 directly (on the server, through an SSH tunnel, or every device of the tailnet if the admin port is bound to Tailscale) can claim an address from `10.89.250.0/24`.
- **Why:** Stalwart takes it from `X-Forwarded-For` without a list of trusted proxies.
- **So** keep port 8080 to the server.
- **New key:** if it is deleted and the setup command makes a new one, it sets a new password for this account: repeat this step.

## The boss's account { #vps-chef-konto }

Kontext creates the role `Firmenverwaltung (Kontext)` the first time the company admin is opened, only with this name; you can just as well create it beforehand. The account gets *User* (`b`) and this role, plus an alias if wanted (`vorname.nachname@`, delivered to the same mailbox).

```bash
/root/stalwart-api.sh '[["x:Role/set",{"create":{"r":{"description":"Firmenverwaltung (Kontext)"}}},"0"]]'
/root/stalwart-api.sh '[["x:Account/set",{"create":{"c":{"@type":"User","name":"chef","domainId":"<domain-id>",
  "roles":{"@type":"Custom","roleIds":{"b":true,"<firmenrollen-id>":true}},
  "aliases":{"0":{"enable":true,"name":"vorname.nachname","domainId":"<domain-id>"}},
  "credentials":{"0":{"@type":"Password","secret":"<startpasswort>"}}}}},"0"]]'
```

After that, the boss creates all other employees and shared mailboxes **in Kontext**: Kontext also shares the calendars as “Availability only” with the colleagues. If you create accounts via the API, bypassing Kontext, catch up under *Settings → Company → Employees → Calendar availability → Turn on for everyone*.

Next: [backup and mail switchover](vps-go-live.md).
