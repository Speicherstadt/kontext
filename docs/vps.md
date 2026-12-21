---
description: >-
  Set up a new VPS for Kontext: SSH with keys only, mail block and reverse DNS at the
  provider, Podman and Quadlet, DNS at Cloudflare, firewall with nftables, Stalwart without
  the web interface, backup to Cloudflare R2, mail switchover, automatic updates.
---

# Setting up a VPS – first steps

Before Kontext goes onto a new server ([Installation](installation.md)), access is
secured: sign-in only with an SSH key, no more password login. The examples
assume a fresh Debian/Ubuntu VPS (for example at netcup) with the IP `203.0.113.10`.

What happens where:

| Step                            | Where                  |
| ------------------------------- | ---------------------- |
| 1. Set the root password        | Provider's customer area |
| 2. Key onto the server          | your own computer      |
| 3. Short name in `~/.ssh/config` | your own computer     |
| 4. Turn off password login      | Server                 |
| 5. Lift the mail block          | Provider's customer area |
| 6. Install Podman               | Server                 |
| 7. DNS at Cloudflare            | Cloudflare and server  |
| 8. Firewall                     | Server                 |
| 9. Start Kontext with Quadlet   | Server                 |
| 10. Set up Stalwart without the web interface | Server   |
| 11. Backup to Cloudflare R2     | Cloudflare and server  |
| 12. Switch over mail            | Cloudflare and server  |
| 13. Store the credentials       | Password manager       |
| 14. Automatic updates           | Server                 |
| 15. Logs and monitoring         | Server and elsewhere   |

## 1. Set the root password { #1-root-passwort-setzen }

You often can't sign in to a new VPS yet: `ssh root@…` ends with **Permission denied**.
Then `root` has no password set yet (or one you don't know). At netcup, set a new root password
in the Server Control Panel under *Server → Access*; after that it works:

```bash
ssh root@203.0.113.10
```

If it still doesn't work, `ssh -v root@203.0.113.10` shows what the server allows in the line
`Authentications that can continue:`. If it only says `publickey`, password login is
already off. The provider's console remains as emergency access (at netcup
*Screen*); it is a local login and doesn't need SSH.

## 2. Key onto the server { #2-schlussel-auf-den-server }

On **your own computer**. No key yet? Create one:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/privat_ed25519
```

Copy the public part to the server – `ssh-copy-id` asks for the root password one last time
and appends the key to `~/.ssh/authorized_keys` on the server:

```bash
ssh-copy-id -i ~/.ssh/privat_ed25519.pub root@203.0.113.10
```

Without `ssh-copy-id` (Windows, PowerShell):

```powershell
type $env:USERPROFILE\.ssh\privat_ed25519.pub | ssh root@203.0.113.10 "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys"
```

!!! tip "Keybund"
    With [Keybund](https://github.com/firsttris/keybund) you can do this without a terminal too: add the
    server, assign the key, **Add key**, then **Test**.

## 3. Short name in `~/.ssh/config` { #3-kurzname-in-sshconfig }

If you have several keys, specify the right one – otherwise `ssh` tries them all and the
server aborts with *Too many authentication failures*. On **your own computer** in
`~/.ssh/config`:

```
Host kunde-vps
    HostName 203.0.113.10
    User root
    IdentityFile ~/.ssh/privat_ed25519
    IdentitiesOnly yes
```

After that, `ssh kunde-vps` is enough. Check that it gets in **without a password prompt** before
you continue.

## 4. Turn off password login { #4-passwort-login-abschalten }

On the **server**. Keep the signed-in session open until a new sign-in with the key
has worked.

Create a separate file under `sshd_config.d/` (one line, for copying):

```bash
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\nX11Forwarding no\n' > /etc/ssh/sshd_config.d/00-keyonly.conf
```

The `00-` in the name matters: for `sshd` the **first** value found wins, and many images
ship a `50-cloud-init.conf` with `PasswordAuthentication yes` that would otherwise win.

Test, restart and check:

```bash
sshd -t && systemctl restart ssh && sshd -T | grep -Ei 'passwordauth|permitroot|x11forwarding'
```

Expected:

```
permitrootlogin without-password
passwordauthentication no
x11forwarding no
```

`X11Forwarding` is on in Debian's default but a server without a desktop doesn't need it. Leave
`AllowTcpForwarding` on: the tunnel to Stalwart's admin interface (step 9) uses it.

Finally, from a **second terminal**, `ssh kunde-vps` – if the sign-in gets through, the
server can only be reached with a key.

!!! note "Locked out?"
    Sign in through the provider's console with the root password,
    `rm /etc/ssh/sshd_config.d/00-keyonly.conf && systemctl restart ssh`, repeat step 2.

## 5. Lift the mail block { #5-mail-sperre-aufheben }

A new netcup VPS isn't allowed to send mail: the firewall in the Server Control Panel comes with the
rule group **“netcup Mail block”**, which drops outgoing ports **25, 465 and 587**.
Kontext needs all three: Stalwart delivers to other mail servers over 25, and connected
external mailboxes (Gmail, GMX …) send over 465 or 587 (`server/external/smtp.ts`).

In the Server Control Panel under *Server → Firewall*, **delete the group “netcup Mail block”** and
save. Incoming, the firewall there lets everything through; the lockdown happens on the server itself.

Check on the **server** (it can take a few minutes for the change to take effect):

```bash
timeout 5 bash -c 'echo > /dev/tcp/gmail-smtp-in.l.google.com/25' && echo offen || echo gesperrt
```

At netcup you don't set the **reverse DNS** (PTR) in the Server Control Panel but in the
**Customer Control Panel** under *Products → (the server) → rDNS*: for the IPv4 address, enter the
mail server's name (`mail.firma.de`) as hostname, *Change hostname*. Without a matching PTR, mail
quickly ends up in spam. IPv6 doesn't need an entry: the containers only have IPv4, Stalwart
sends over the IPv4 address. Check: `dig +short -x 203.0.113.10`.

## 6. Install Podman { #6-podman-installieren }

Kontext runs with Podman and Quadlet: each service is a systemd unit, starts with the server
and needs no daemon. The files are in `deploy/quadlet/`. On the **server**:

```bash
apt-get update && apt-get install -y git podman
git clone https://github.com/Speicherstadt/kontext /opt/kontext
```

Debian 13 ships Podman 5.4, Quadlet included. Don't install Docker as well: it creates
its own firewall rules that get in the way of Podman's network. If it was already there, remove it with
`apt-get purge docker-ce docker-ce-cli containerd.io docker-compose-plugin` and delete the
leftover tables (`nft list tables` shows them, `nft delete table ip nat` etc.).

## 7. DNS at Cloudflare { #7-dns-bei-cloudflare }

If the domain is at Cloudflare, the server gets an **API token**: Stalwart uses it to fetch its
certificate for `mail.firma.de` (ACME DNS-01, see [Installation](installation.md#3-stalwart-einrichten)),
and the records can be set from the server.

In the Cloudflare dashboard under *Profile → API Tokens → Create Token*, the template **“Edit zone DNS”**:

- *Zone Resources*: only the one zone (`firma.de`), not all zones of the account;
- *Client IP Address Filtering*: the server's IPv4 address and its IPv6 network (`…::/64`) –
  then the token is useless anywhere else;
- *TTL*: no expiry, Stalwart renews the certificate every few weeks.

Store the token on the server, readable only by root:

```bash
umask 077 && nano /root/.cloudflare-token
```

Test it and look at the existing records:

```bash
T=$(cat /root/.cloudflare-token)
curl -s -H "Authorization: Bearer $T" "https://api.cloudflare.com/client/v4/zones?name=firma.de" \
  | grep -o '"id":"[a-f0-9]\{32\}"' | head -1        # the zone ID
curl -s -H "Authorization: Bearer $T" "https://api.cloudflare.com/client/v4/zones/<zonen-id>/dns_records"
```

If the domain's mail currently runs through **Cloudflare Email Routing** (MX pointing to
`route1.mx.cloudflare.net` …), that stays until the very end: only once the server is running is
Email Routing turned off and the MX switched over.

For the server, first only the A records, all **DNS only** (gray cloud), pointing to the server's IP:
`kontext`, `mail`, `dokumente`, `mta-sts` and `openpgpkey`. The website and the existing mail
are not affected.

Check (after a few minutes at all resolvers; the provider's resolver remembers an earlier
“doesn't exist” a bit longer):

```bash
apt-get install -y bind9-dnsutils
for n in kontext mail dokumente mta-sts openpgpkey; do dig +short $n.firma.de @1.1.1.1; done
```

Create the records **before** the first start and wait until the server itself resolves them too
(`getent hosts kontext.firma.de`): if it already asked before, the provider's resolver remembers
the “doesn't exist” for up to 30 minutes (at Cloudflare), and Schreibzeug doesn't find Kontext
at startup.

## 8. Firewall { #8-firewall }

From outside, only SSH should reach the server itself. Podman forwards the containers' ports
(web, mail, calls) (netavark: DNAT, then *forward*); they don't pass through the server's input
chain and need no rule there. **No ufw**: it drops forwarded packets and
with them the container ports. Use nftables instead, in `/etc/nftables.conf`:

```
#!/usr/sbin/nft -f
# No "flush ruleset": that would also throw away Podman's rules.
table inet hostfw
delete table inet hostfw

table inet hostfw {
	chain input {
		type filter hook input priority filter; policy drop;
		ct state established,related accept
		ct state invalid drop
		iif lo accept
		meta l4proto { icmp, ipv6-icmp } accept
		tcp dport 22 accept
		# Containers only query Podman's DNS (aardvark) at the bridge gateway, nothing else on
		# the host
		iifname "podman*" meta l4proto { tcp, udp } th dport 53 accept
	}
}
```

```bash
nft -c -f /etc/nftables.conf && nft -f /etc/nftables.conf && systemctl enable --now nftables
```

Keep the signed-in SSH session open and check from a second terminal that `ssh`
still works.

## 9. Start Kontext with Quadlet { #9-kontext-mit-quadlet-starten }

Each service only gets its own settings, in a file under `/opt/kontext/deploy/`,
readable only by root (they are in `.gitignore`). The secrets for LiveKit and Schreibzeug as
hex, because the LiveKit secret also appears in YAML:

```bash
cd /opt/kontext/deploy && umask 077
KS=$(openssl rand -base64 48 | tr -d '\n'); LS=$(openssl rand -hex 32); SS=$(openssl rand -hex 32)
printf '%s\n' "BETTER_AUTH_URL=https://kontext.firma.de" "BETTER_AUTH_SECRET=$KS" \
  "STALWART_ADMIN_KEY=" "LIVEKIT_API_SECRET=$LS" \
  "SCHREIBZEUG_URL=https://dokumente.firma.de" "SCHREIBZEUG_CLIENT_SECRET=$SS" > kontext.env
printf '%s\n' "SCHREIBZEUG_URL=https://dokumente.firma.de" \
  "SCHREIBZEUG_EMBED_ORIGIN=https://kontext.firma.de" \
  "OIDC_ISSUER=https://kontext.firma.de/api/auth" "OIDC_CLIENT_SECRET=$SS" > schreibzeug.env
echo "LIVEKIT_KEYS=kontext: $LS" > livekit.env
echo "SIP_CONFIG_BODY={api_key: kontext, api_secret: \"$LS\", ws_url: \"ws://livekit:7880\", redis: {address: \"redis:6379\"}, sip_port: 5060, rtp_port: \"20000-20100\", use_external_ip: true, symmetric_rtp: true, hide_inbound_port: true, logging: {level: warn}}" > livekit-sip.env
echo "STALWART_BLOB_KEY=$(openssl rand -base64 32)" > stalwart.env
umask 022
```

`stalwart.env` holds the [storage key](installation.md#speicher-verschlusseln) that Stalwart uses to
encrypt mail and files; put it in the password manager ([step 13](#13-zugangsdaten-sichern)).

`SIP_CONFIG_BODY` is on one line (YAML in flow style): an env file doesn't support
values spanning several lines.

Copy the Quadlet files and fill in your domain and Let's Encrypt address (Quadlet doesn't
substitute variables) – in the `.container` files and in the `kontext.env` and
`schreibzeug.env` you just wrote, which also contain the example domain. The phone box (`kontext-box.container`)
runs in the office, not here:

```bash
cp quadlet/*.network quadlet/*.container /etc/containers/systemd/
rm /etc/containers/systemd/kontext-box.container
sed -i 's/firma\.de/meinefirma.de/g' kontext.env schreibzeug.env
cd /etc/containers/systemd
sed -i 's/firma\.de/meinefirma.de/g' *.container
sed -i 's/^Environment=ACME_EMAIL=.*/Environment=ACME_EMAIL=admin@meinefirma.de/' caddy.container
sed -i 's|^#EnvironmentFile=|EnvironmentFile=|' stalwart.container
grep -h 'firma\.de' *.container /opt/kontext/deploy/*.env   # every line now names your own domain
systemctl daemon-reload
```

Run each `sed` only once: `meinefirma.de` itself contains `firma.de`.

Pull the images and start. After that they start with the server on their own (`[Install]` in each
file):

```bash
for i in $(grep -h '^Image=' *.container | cut -d= -f2); do podman pull $i; done
systemctl start unbound stalwart redis livekit livekit-sip kontext schreibzeug caddy
podman ps
```

Caddy fetches the certificates right at startup (`podman logs caddy`). If Schreibzeug doesn't find
Kontext at startup (DNS not there yet, Kontext still starting), its log shows
`Discovery fetch failed … Provider skipped` and Kontext's shows `Schreibzeug antwortet nicht`: harmless,
Better Auth asks again on the first “Anmelden mit Kontext” (“Sign in with Kontext”) (`retryDiscovery` in
`better-auth/plugins/generic-oauth`), no restart needed. Stalwart's log contains the
temporary admin password (`podman logs stalwart`). Stalwart's admin interface can only be reached on the server
itself; from your own computer through a tunnel, then `http://localhost:8080` in the browser:

```bash
ssh -L 8080:127.0.0.1:8080 kunde-vps
```

Then continue with [Setting up Stalwart](installation.md#3-stalwart-einrichten) – in the
web interface or, as below, directly on the server.

## 10. Set up Stalwart without the web interface { #10-stalwart-ohne-oberflache-einrichten }

Everything from [Setting up Stalwart](installation.md#3-stalwart-einrichten) also works through Stalwart's
management API (JMAP, `x:<Objekt>/get|set`, the objects in Stalwart's
`crates/registry/src/schema/structs.rs`), on the server against `127.0.0.1:8080`.

!!! danger "Otherwise Stalwart writes to DNS itself"
    With a Cloudflare token during initial setup, Stalwart creates **MX, SPF (`mx -all`) and DMARC
    (`p=reject`)** and with that immediately switches the domain's mail to the new server – even
    if it still runs elsewhere. So do the initial setup without DNS (`Manual`) and afterwards use the
    token only for the certificate and the DKIM keys.

A small helper (the credentials are in `/root/.stalwart-admin` as `name:passwort`):

```bash
cat > /root/stalwart-api.sh <<'SH'
#!/bin/sh
exec curl -s -u "$(cat /root/.stalwart-admin)" http://127.0.0.1:8080/jmap/ -H 'content-type: application/json' \
  -d "{\"using\":[\"urn:ietf:params:jmap:core\",\"urn:stalwart:jmap\"],\"methodCalls\":$1}"
SH
chmod 700 /root/stalwart-api.sh
```

**Initial setup.** With the temporary password from `podman logs stalwart` (user `admin`;
a new one after every restart before setup). Without a certificate and without DNS; Stalwart
generates the DKIM keys, the log goes to `podman logs`:

```bash
curl -s -u 'admin:<vorläufiges-passwort>' http://127.0.0.1:8080/jmap/ -H 'content-type: application/json' -d '{
  "using":["urn:ietf:params:jmap:core","urn:stalwart:jmap"],
  "methodCalls":[["x:Bootstrap/set",{"update":{"singleton":{
    "defaultHostname":"mail.firma.de","defaultDomain":"firma.de",
    "requestTlsCertificate":false,"generateDkimKeys":true,"dnsServer":{"@type":"Manual"},
    "tracer":{"@type":"Stdout","ansi":false,"multiline":false,"enable":true,"level":"info",
              "lossy":false,"buffered":true,"events":{},"eventsPolicy":"exclude"}}}},"0"]]}'
```

The response contains the permanent admin (`admin@firma.de`) and its password: write it as
`admin@firma.de:<passwort>` to `/root/.stalwart-admin` (`chmod 600`), then
`systemctl restart stalwart`. Only after that do the mail ports run.

**Certificate for `mail.firma.de`** via DNS-01 through Cloudflare (Caddy has port 443). Stalwart
only fetches it with DNS management; `publishRecords` needs at least one type, and `dkim` is
harmless (its own names `v1-…._domainkey`, other DKIM records stay). Fill in the ids from the responses
of `x:Domain/get`, `x:DnsServer/get`, `x:AcmeProvider/get`:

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

**Port 587.** Stalwart's default listeners have 465 but not 587 (STARTTLS), which many
mail programs use:

```bash
/root/stalwart-api.sh '[["x:NetworkListener/set",{"create":{"sub":{"name":"submission","protocol":"smtp",
  "bind":{"[::]:587":true},"useTls":true,"implicitTls":false}}},"0"]]'
```

**Settings from the installation** (X-Forwarded-For, Kontext's network as allowed IP,
ban period one day, German search, 16 concurrent JMAP requests, Stalwart's RSVP page off,
authentication on 587 only after STARTTLS; Kontext as OAuth client and the directory queries
are set up by the setup command below):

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

- `httpRsvpEnable`: otherwise Stalwart's invitation mails have *Yes/No/Maybe* buttons pointing to
  `https://mail.firma.de/calendar/rsvp` – Caddy answers there, not Stalwart, and the click ends
  in a TLS error. Kontext sends invitations itself, with buttons pointing to its own page
  (see [Invitations](architecture.md#einladungen)); Stalwart's mails only remain when a
  phone or mail program invites via CalDAV.
- `saslMechanisms`: Stalwart's default has a second rule that offers `oauthbearer` and
  `xoauth2` on 587 already **before** STARTTLS (an external scan reports this). Without it, 587
  offers no `AUTH` at all in plain text, and all four as before after STARTTLS. Check:
  `printf 'EHLO test\r\nQUIT\r\n' | nc mail.firma.de 587 | grep -i auth` prints nothing.
  `ReloadSettings` loads this without a restart.

With `clientIpSource`, Stalwart expects the header on every HTTP request that doesn't come from
`127.0.0.1`; Kontext talks to it
directly, without the header, and every request writes `X-Forwarded-For header is missing` to the log
(Stalwart then uses the connection's address, `crates/http/src/request.rs`). Remove the message from
the log (id from `x:Tracer/get`) – it only takes effect after a restart:

```bash
/root/stalwart-api.sh '[["x:Tracer/set",{"update":{"<tracer-id>":{"events":{"http.x-forwarded-missing":true}}}},"0"]]'
systemctl restart stalwart
```

**Kontext as OAuth client, directory queries, company admin.** The
[setup command](installation.md#einrichtungsbefehl) in the Kontext container sets all of this up: the OAuth client
`kontext` with the scope `full`, the directory queries, availability only through the calendars'
sharing, the role `Kontext-Server`, the account
`kontext-server@firma.de` and its API key. Here it takes the admin access from
`/root/.stalwart-admin` (`-e STALWART_ADMIN` passes the variable through without writing it into the
command line); the printed line `STALWART_ADMIN_KEY=…` goes into
`deploy/kontext.env`. Run it again after every update; it only adds what is missing:

```bash
STALWART_ADMIN="$(cat /root/.stalwart-admin)" podman exec -e STALWART_ADMIN kontext bun server/setup-stalwart.ts
nano /opt/kontext/deploy/kontext.env && systemctl restart kontext
```

By hand it works like this: OAuth client and directory queries as in
[Setting up Stalwart](installation.md#3-stalwart-einrichten), steps 12–13, as
`x:OAuthClient/set` (`clientId`, `redirectUris`, `scopes: {"full": true}`) and `x:Sharing/set`
(`allowDirectoryQueries`, then `ReloadSettings`). Then the role `Kontext-Server` (inherits *User*,
id `b`), the account `kontext-server@firma.de` with it and a random password; put the id of the new
role from the first response into the account:

```bash
PW=$(openssl rand -hex 24); echo "kontext-server@firma.de:$PW" > /root/.stalwart-kontext-server
chmod 600 /root/.stalwart-kontext-server
/root/stalwart-api.sh '[["x:Role/set",{"create":{"ks":{"description":"Kontext-Server","roleIds":{"b":true},
  "enabledPermissions":{"sysAccountGet":true,"sysAccountQuery":true,"sysAccountCreate":true,
  "sysAccountUpdate":true,"sysRoleGet":true,"sysRoleCreate":true,"sysDomainGet":true,
  "sysAuthenticationGet":true,"sysIndexQueueStatusGet":true,"sysMetricGet":true,"sysMetricQuery":true,
  "sysTraceGet":true,"sysTraceQuery":true,"sysMetricsStoreGet":true,"sysTracingStoreGet":true,
  "sysAccountDestroy":true,"sysTaskGet":true,"sysTaskQuery":true,"sysTaskDestroy":true,
  "taskDestroyAccount":true,"sysDataRetentionGet":true,"sysDataRetentionUpdate":true,
  "impersonate":true}}}},"0"]]'
/root/stalwart-api.sh '[["x:Account/set",{"create":{"a":{"@type":"User","name":"kontext-server",
  "domainId":"<domain-id>","roles":{"@type":"Custom","roleIds":{"<rollen-id>":true}},
  "credentials":{"0":{"@type":"Password","secret":"'"$PW"'"}}}}},"0"]]'
```

The account creates the API key for itself; it appears once in the response (`secret`,
starts with `API_`) and goes into `deploy/kontext.env` as `STALWART_ADMIN_KEY`:

```bash
curl -s -u "$(cat /root/.stalwart-kontext-server)" http://127.0.0.1:8080/jmap/ -H 'content-type: application/json' \
  -d '{"using":["urn:ietf:params:jmap:core","urn:stalwart:jmap"],"methodCalls":[["x:ApiKey/set",
  {"create":{"k":{"description":"Kontext","permissions":{"@type":"Inherit"}}}},"0"]]}'
nano /opt/kontext/deploy/kontext.env && systemctl restart kontext
```

**Lock the key to the server.** The role can impersonate every account and change accounts, so the key
is worth as much as the admin password. Kontext only uses it from the container network: allow it from
there only and remove the account's password, which nothing needs once the key exists (the setup
command signs in with the admin). Look up the account id with `x:Account/get` and the index of each
credential in its `credentials` (the password is `"@type":"Password"`, the key `"@type":"ApiKey"`):

```bash
/root/stalwart-api.sh '[["x:Account/set",{"update":{"<kontext-server-id>":{
  "credentials/<password-index>":null,
  "credentials/<key-index>/allowedIps":{"10.89.250.0/24":true}}}},"0"]]'
rm /root/.stalwart-kontext-server
```

Check that the lock holds: with a foreign address the key is refused, from the container network it
works (`podman logs kontext` then shows no `401` from Stalwart either):

```bash
K=$(grep '^STALWART_ADMIN_KEY=' /opt/kontext/deploy/kontext.env | cut -d= -f2-)
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $K" \
  -H 'X-Forwarded-For: 192.0.2.1' http://127.0.0.1:8080/jmap/session   # 403
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $K" \
  http://127.0.0.1:8080/jmap/session                                    # 200
unset K
```

What the lock covers: a key that leaks is useless from the internet, because every way in from
outside (Caddy, the mail ports) passes Stalwart the real address. It does not cover whoever reaches
port 8080 directly – on the server itself, through an SSH tunnel, or every device of the tailnet if
Stalwart's admin port is bound to a Tailscale address: Stalwart takes the client address from
`X-Forwarded-For` (`clientIpSource` above) without a list of trusted proxies, so such a client can claim
an address from `10.89.250.0/24`. Keep port 8080 to the server.

If the key is ever deleted and the setup command makes a new one, it sets a new password for this
account (`server/stalwart-setup.ts`): repeat this step for the new key.

**The boss's account.** Kontext creates the role `Firmenverwaltung (Kontext)` the first time the
company admin is opened, only with this name (`server/company/management.ts`); you can just as well
create it beforehand. The account gets *User* (`b`) and this role, plus an
alias if wanted (`vorname.nachname@`, delivered to the same mailbox). After that, the boss creates all other
employees and shared mailboxes **in Kontext**: Kontext also shares the calendars as
“Availability only” with the colleagues (`newcomerPatches` in `server/company/availability.ts`).
If you create accounts via the API, bypassing Kontext, catch up under *Settings → Company → Employees
→ Calendar availability → Turn on for everyone*.

```bash
/root/stalwart-api.sh '[["x:Role/set",{"create":{"r":{"description":"Firmenverwaltung (Kontext)"}}},"0"]]'
/root/stalwart-api.sh '[["x:Account/set",{"create":{"c":{"@type":"User","name":"chef","domainId":"<domain-id>",
  "roles":{"@type":"Custom","roleIds":{"b":true,"<firmenrollen-id>":true}},
  "aliases":{"0":{"enable":true,"name":"vorname.nachname","domainId":"<domain-id>"}},
  "credentials":{"0":{"@type":"Password","secret":"<startpasswort>"}}}}},"0"]]'
```

## 11. Backup to Cloudflare R2 { #11-backup-auf-cloudflare-r2 }

As in [Backups](installation.md#5-backups): an R2 bucket with location EU, an R2 API token
(*Object Read & Write*, only this bucket, IP filter with the server's IPv4 **and** IPv6 network).
The token can also delete, so whoever takes over the server could wipe the backups too: give the bucket
**bucket lock rules** of 14 days for `data/`, `snapshots/`, `keys/` and `config` (not for `locks/` and
`index/`, see [Backups](installation.md#5-backups)); the token cannot change them.
The settings for Quadlet go in `deploy/backup.env`, the restic password random:

```bash
cd /opt/kontext/deploy && umask 077
printf '%s\n' "KONTEXT_DOMAIN=kontext.firma.de" \
  "RESTIC_REPOSITORY=s3:https://<konto-id>.eu.r2.cloudflarestorage.com/<bucket>" \
  "RESTIC_PASSWORD=$(openssl rand -base64 36)" \
  "AWS_ACCESS_KEY_ID=<access-key-id>" "AWS_SECRET_ACCESS_KEY=<secret-access-key>" > backup.env
apt-get install -y restic
./backup.sh                                   # first backup, creates the repository
./backup-control.sh install                   # units for the nightly backup
systemctl enable --now kontext-backup.timer kontext-backup-control.path
```

If you started the backup via cron so far, remove the entry as soon as the timer runs:
`crontab -l | grep -v 'deploy/backup.sh' | crontab -`. After that, the company admin shows the target,
last run and storage under *Backup*; the time and “Back up now” are handled from there.

**Store the restic password** (`grep RESTIC_PASSWORD backup.env`) outside the server as well,
for example in the password manager: without it the backup can't be read if the server is gone.

## 12. Switch over mail { #12-mail-umstellen }

Finally, the domain's mail moves to the server. First create the addresses that have been
receiving mail so far: with **Cloudflare Email Routing** they are under *Routing rules* (individual addresses
and a catch-all). Individual addresses become aliases of an account, a catch-all becomes the
domain's `catchAllAddress`:

```bash
/root/stalwart-api.sh '[
 ["x:Account/set",{"update":{"<konto-id>":{"aliases":{"0":{"enable":true,"name":"info","domainId":"<domain-id>"}}}}},"0"],
 ["x:Domain/set",{"update":{"<domain-id>":{"catchAllAddress":"chef@firma.de"}}},"1"]]'
```

(`aliases` replaces the list: include existing aliases.)

Then in Cloudflare under *Email → Email Routing → Settings*, at the very bottom, **Disable Email
Routing**; Cloudflare removes its MX, SPF and DKIM records in the process. Website records
stay. Set your own right after (until then there is no MX; sending servers
try again later):

| Type | Name | Value |
| --- | --- | --- |
| MX | `firma.de` | `10 mail.firma.de` |
| TXT | `firma.de` | `v=spf1 mx -all` |
| TXT | `mail.firma.de` | `v=spf1 a -all` |
| TXT | `_dmarc.firma.de` | `v=DMARC1; p=none; rua=mailto:postmaster@firma.de` |
| TXT | `_mta-sts.firma.de` | `v=STSv1; id=…` (from Stalwart, `x:Domain/get` → `dnsZoneFile`) |
| TXT | `_smtp._tls.firma.de` | `v=TLSRPTv1; rua=mailto:postmaster@firma.de` |

Stalwart has already set the DKIM records (step 10). Stalwart suggests DMARC with
`p=reject` right away; start with `p=none` and after a few weeks without failure reports `quarantine`. Stalwart's
MTA-STS policy starts in `testing` mode too; once the TLS reports (`_smtp._tls`) show no failures, switch it
to `enforce`, then other servers only deliver over TLS with a valid certificate. The policy gets a new id,
which the TXT record has to carry, otherwise senders keep the old policy:

```bash
/root/stalwart-api.sh '[["x:MtaSts/set",{"update":{"singleton":{"mode":"enforce"}}},"0"],
 ["x:Action/set",{"create":{"r":{"@type":"ReloadSettings"}}},"1"]]'
/root/stalwart-api.sh '[["x:Domain/get",{"ids":null,"properties":["dnsZoneFile"]},"0"]]' | grep -o 'v=STSv1; id=[0-9]*'
curl -s https://mta-sts.firma.de/.well-known/mta-sts.txt      # mode: enforce
```

Put the new `id=…` into the TXT record `_mta-sts.firma.de`. The
records for autoconfig and SRV (`autoconfig.`, `_imaps._tcp` …) that Stalwart also suggests
point to `mail.firma.de:443` – Caddy answers there, not Stalwart: leave them out.

Check, then send a mail in from outside and one back (in the original at the recipient: SPF, DKIM and
DMARC *pass*):

```bash
dig +short MX firma.de @1.1.1.1
echo QUIT | openssl s_client -starttls smtp -connect mail.firma.de:25 -verify_return_error | grep -E "subject=|Verify"
```

!!! warning "Blocklists"
    VPS providers reassign IP addresses; the new one may be on a blocklist because of a previous
    tenant (with the first server: Spamhaus CSS). GMX, WEB.DE, T-Online and many
    company servers reject mail from there, Gmail sorts it into spam. Check before the switchover
    – through Stalwart, which asks through its own resolver ([Blocklists](installation.md#sperrlisten)).
    Public resolvers such as 1.1.1.1 and netcup's only get
    `127.255.255.254` (“blocked”) from Spamhaus; that is not a listing of your own IP:

    ```bash
    R=10.113.0.203   # the IP reversed, for 203.0.113.10
    for bl in zen.spamhaus.org b.barracudacentral.org bl.spamcop.net bl.mailspike.net; do
      echo "$bl: $(podman exec stalwart getent ahostsv4 $R.$bl | head -1)"; done
    ```

    Empty means not listed. At Spamhaus, check the IP on *check.spamhaus.org* and request
    removal – only once reverse DNS and SPF/DKIM/DMARC are right:

    - Spamhaus accepts **no freemail address** (Gmail, GMX …), only one from your own domain.
      So the confirmation only arrives once mail is already running on the server – which is why removal
      comes **after** the switchover.
    - *Most recently seen HELO values* shows how the IP last identified itself. Foreign
      names from before your own start belong to the previous tenant. Do **not** follow the recommendation
      to set the PTR to this name: PTR, HELO and A record stay `mail.firma.de`.
    - In the form, *Immediate removal*; as the reason: new tenant since <date>, the HELOs seen
      belong to the previous tenant, own mail server with PTR/HELO `mail.firma.de`, SPF, DKIM,
      DMARC, no open relay. Type of mail “Personal and business correspondence”, volume per
      week, *new IP: Yes*. Then the link in the confirmation mail; a staff member reviews the case
      and replies by mail.

    If it can't be removed: ask the provider for a different IP or send outgoing mail through a
    relay service (smarthost).

    A new server's first mails often land in spam at Gmail, even without a blocklist:
    mark “Not spam” at the recipient, register the domain in Google Postmaster Tools. Microsoft
    (Outlook, Hotmail, Microsoft 365) runs its own block without a public list; if sending
    there gets a rejection with `S3140`, have the IP unblocked at *sender.office.com*.
    All public lists at once: *mxtoolbox.com/blacklists.aspx*.

**Folder for reports.** From now on, `postmaster@` receives DMARC and TLS reports daily (Google,
Microsoft …), and `noreply-dmarc@` receives the bounces to Stalwart's own DMARC reports to other
domains. Both addresses land in the boss's inbox via the `catchAllAddress`. In Kontext,
create a folder *Berichte* (reports) in the boss's mailbox and a rule: *Recipient contains*
`postmaster@firma.de` **or** `noreply-dmarc@firma.de` → into *Berichte*, also for existing
mail. Real bounces to your own mails go to your own address and stay in the inbox.
Whether Gmail accepts your mails is in the attachment of the Google reports (ZIP with XML): per
sender IP `dkim`, `spf` and `result` – all `pass` means a spam folder at the recipient isn't due to
the setup but to the new IP's missing reputation.

A test mail injected on the server itself into port 25 is no good for checking: without DKIM,
Stalwart's spam filter rates it as spam, and spam goes into the spam folder before the rules
(`server/rules/script.ts`). The next real reports show whether the rule works.

## 13. Store the credentials { #13-zugangsdaten-sichern }

What belongs in a password manager outside the server – not in a text file:

| Entry | What for | On the server |
| --- | --- | --- |
| **Restic password** | Without it the backup can't be read | `deploy/backup.env` |
| **Storage key** (`STALWART_BLOB_KEY`) | Without it Stalwart can't read the mail, not even from the backup | `deploy/stalwart.env` |
| **Stalwart admin** (`admin@firma.de`) | Emergency access to Stalwart's admin interface | `/root/.stalwart-admin` |
| **The boss's account** | Sign-in to Kontext and mail programs (the new one after changing it) | – |
| **SSH key, provider access** | Server and panel | – |
| `deploy/kontext.env`, `deploy/backup.env` (as a secure note) | Faster recovery; the backup saves them without the restic password and storage key (tag `config`) | `deploy/` |

The temporary password from Stalwart's log (user `admin`) is no longer valid after initial
setup. Not needed, because they can be regenerated at any time: the account `kontext-server@` and its
API key, the Cloudflare token, the R2 keys. View them on the server, for example
`cat /root/.stalwart-admin`; delete initial passwords there afterwards.

## 14. Automatic updates { #14-automatische-updates }

Debian patches security holes on its own – important for a server with port 25 open. Daily,
and when an update (such as the kernel) needs it, a reboot at 4:30 a.m., after the backup at
3:00 a.m.; the services start again on their own afterwards (Quadlet):

```bash
apt-get install -y unattended-upgrades
printf '%s\n' 'APT::Periodic::Update-Package-Lists "1";' 'APT::Periodic::Unattended-Upgrade "1";' \
  > /etc/apt/apt.conf.d/20auto-upgrades
printf '%s\n' 'Unattended-Upgrade::Automatic-Reboot "true";' \
  'Unattended-Upgrade::Automatic-Reboot-Time "04:30";' \
  'Unattended-Upgrade::Remove-Unused-Dependencies "true";' > /etc/apt/apt.conf.d/52kontext-unattended
unattended-upgrade --dry-run -v | grep -i "allowed origins"
```

This only covers Debian (kernel, SSH, Podman …), **not the containers**: their versions are pinned
in the Quadlet files and only change by hand, see [Updates](installation.md#6-updates).

## 15. Logs and monitoring { #15-logs-und-uberwachung }

The containers log into the system journal. With Stalwart at log level `info` that grows to several GB
within weeks; limit it:

```bash
mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nSystemMaxUse=1G\n' > /etc/systemd/journald.conf.d/10-size.conf
systemctl restart systemd-journald
```

Nobody watches a server on their own. At least:

- **From outside:** a free uptime check (for example UptimeRobot or Better Stack) on
  `https://kontext.firma.de/` and on port 25 of `mail.firma.de` sends a mail to an address that does
  **not** run on this server, so an outage reaches someone.
- **Backups:** the company admin shows the last run under *Backup*; look there now and then, or have the
  server report it: `systemctl list-units --failed` lists a failed `kontext-backup.service`.
- **Small servers:** with 4 GB of RAM and further services next to Kontext, give those a memory limit
  (`PodmanArgs=--memory=512m --memory-swap=512m` in their unit), so a runaway service only restarts
  itself instead of pushing the mail server into swap.
- **Limits of the helpers:** `deploy/quadlet/` and `compose.yaml` give LiveKit 512 MB, LiveKit SIP and
  Redis 256 MB, Caddy 384 MB, enough for a small company. With many calls at the same time, raise
  LiveKit's limit in your copy of the unit (`podman stats` shows what it uses).
