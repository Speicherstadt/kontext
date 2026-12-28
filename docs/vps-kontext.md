---
title: "Install Podman and start Kontext"
description: >-
  Steps 6 to 9 of the VPS guide: install Podman, set DNS at Cloudflare, close the firewall and
  start Kontext with Quadlet.
---

# VPS: Podman, DNS, firewall and start

Steps 6–9 of [Setting up a VPS](vps.md), after access and mail ports are done.

Jump to: [Podman](#6-podman-installieren) · [DNS](#7-dns-bei-cloudflare) · [Firewall](#8-firewall) · [Start](#9-kontext-mit-quadlet-starten)

## 6. Install Podman { #6-podman-installieren }

Kontext runs with Podman and Quadlet: each service is a systemd unit, starts with the server and needs no daemon. The files are in `deploy/quadlet/`. On the **server**:

```bash
apt-get update && apt-get install -y git podman
git clone https://github.com/Speicherstadt/kontext /opt/kontext
```

Debian 13 ships Podman 5.4, Quadlet included.

!!! warning "Don't install Docker as well"

    It creates its own firewall rules that get in the way of Podman's network.

If Docker was already there, this removes it and its firewall tables: `apt-get purge docker-ce docker-ce-cli containerd.io docker-compose-plugin`, then delete the leftover tables (`nft list tables` shows them, `nft delete table ip nat` etc.).

## 7. DNS at Cloudflare { #7-dns-bei-cloudflare }

If the domain is at Cloudflare, the server gets an **API token**: Stalwart uses it to fetch its certificate for `mail.firma.de` (ACME DNS-01, see [Installation](installation.md#certificate)), and the records can be set from the server.

1. In the Cloudflare dashboard under *Profile → API Tokens → Create Token*, use the template **“Edit zone DNS”**.
2. *Zone Resources*: only the one zone (`firma.de`), not all zones of the account.
3. *Client IP Address Filtering*: the server's IPv4 address and its IPv6 network (`…::/64`); then the token is useless anywhere else.
4. *TTL*: no expiry, Stalwart renews the certificate every few weeks.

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

If the domain's mail currently runs through **Cloudflare Email Routing** (MX pointing to `route1.mx.cloudflare.net` …), that stays until the very end: only once the server is running is Email Routing turned off and the MX switched over.

### Records before the first start { #records }

For the server, first only the A records, all **DNS only** (gray cloud), pointing to the server's IP: `kontext`, `mail`, `dokumente`, `mta-sts` and `openpgpkey`. The website and the existing mail are not affected.

Check (after a few minutes at all resolvers; the provider's resolver remembers an earlier “doesn't exist” a bit longer):

```bash
apt-get install -y bind9-dnsutils
for n in kontext mail dokumente mta-sts openpgpkey; do dig +short $n.firma.de @1.1.1.1; done
```

Create the records **before** the first start and wait until the server itself resolves them too (`getent hosts kontext.firma.de`). If it already asked before, the provider's resolver remembers the “doesn't exist” for up to 30 minutes (at Cloudflare), and Schreibzeug doesn't find Kontext at startup.

## 8. Firewall { #8-firewall }

From outside, only SSH should reach the server itself. Podman forwards the containers' ports (web, mail, calls) (netavark: DNAT, then *forward*); they don't pass through the server's input chain and need no rule there.

!!! warning "On the server itself, only SSH on port 22 stays reachable"

    Apart from ping and the containers' DNS, the rules drop everything else coming to the server itself. If your SSH runs on another port, change `tcp dport 22` first. **No ufw:** it drops forwarded packets and with them the container ports.

Use nftables instead, in `/etc/nftables.conf`:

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

Keep the signed-in SSH session open and check from a second terminal that `ssh` still works.

## 9. Start Kontext with Quadlet { #9-kontext-mit-quadlet-starten }

Each service only gets its own settings, in a file under `/opt/kontext/deploy/`, readable only by root (they are in `.gitignore`). The secrets for LiveKit and Schreibzeug are hex, because the LiveKit secret also appears in YAML.

!!! danger "Run this only once"

    It writes new files with new secrets and a new storage key, over existing ones. With a new storage key, Stalwart can no longer read the stored mail.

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

`stalwart.env` holds the [storage key](installation.md#speicher-verschlusseln) that Stalwart uses to encrypt mail and files; put it in the password manager ([step 13](vps-go-live.md#13-zugangsdaten-sichern)). `SIP_CONFIG_BODY` is on one line (YAML in flow style): an env file doesn't support values spanning several lines.

### Copy the Quadlet files { #quadlet-files }

Fill in your domain and Let's Encrypt address (Quadlet doesn't substitute variables), in the `.container` files and in the `kontext.env` and `schreibzeug.env` you just wrote, which also contain the example domain. The phone box (`kontext-box.container`) runs in the office, not here.

!!! warning "Overwrites your own unit files"

    `cp` replaces files of the same name in `/etc/containers/systemd/`, including your domain and changes there. Run each `sed` only once: `meinefirma.de` itself contains `firma.de`.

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

### Pull and start { #start }

After that the services start with the server on their own (`[Install]` in each file):

```bash
for i in $(grep -h '^Image=' *.container | cut -d= -f2); do podman pull $i; done
systemctl start unbound stalwart redis livekit livekit-sip kontext schreibzeug caddy
podman ps
```

Caddy fetches the certificates right at startup (`podman logs caddy`). Stalwart's log contains the temporary admin password (`podman logs stalwart`).

??? note "Schreibzeug does not find Kontext at startup"

    If DNS is not there yet or Kontext is still starting, its log shows `Discovery fetch failed … Provider skipped` and Kontext's shows `Schreibzeug antwortet nicht`. Harmless: Schreibzeug asks again on the first “Anmelden mit Kontext” (“Sign in with Kontext”), no restart needed.

Stalwart's admin interface can only be reached on the server itself; from your own computer through a tunnel, then `http://localhost:8080` in the browser:

```bash
ssh -L 8080:127.0.0.1:8080 kunde-vps
```

Next: set up Stalwart, in the [web interface](installation.md#3-stalwart-einrichten) (then come back for [steps 11–15](vps-go-live.md)) or [directly on the server](vps-stalwart.md).
