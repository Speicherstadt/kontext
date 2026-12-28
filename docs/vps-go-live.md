---
title: "Back up, switch over mail, keep running"
description: >-
  Steps 11 to 15 of the VPS guide: backup to R2, move the domain's mail, check blocklists, store
  credentials, automatic updates and monitoring.
---

# VPS: backup, mail switchover and operation

Steps 11–15 of [Setting up a VPS](vps.md).

Jump to: [Backup](#11-backup-auf-cloudflare-r2) · [Switch over](#12-mail-umstellen) · [Blocklists](#sperrlisten-pruefen) · [Credentials](#13-zugangsdaten-sichern) · [Updates](#14-automatische-updates) · [Monitoring](#15-logs-und-uberwachung)

## 11. Backup to Cloudflare R2 { #11-backup-auf-cloudflare-r2 }

Create an R2 bucket with location EU and an R2 API token (*Object Read & Write*, only this bucket, IP filter with the server's IPv4 **and** IPv6 network). The token can also delete, so whoever takes over the server could wipe the backups too: turn on [Object Lock](installation-backups.md#object-lock) (bucket lock rules).

The settings for Quadlet go in `deploy/backup.env`, the Restic password random.

!!! danger "Run this only once"

    It writes `backup.env` anew with a new Restic password. Backups made with the old password can't be read with the new one.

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

- **Store the Restic password** (`grep RESTIC_PASSWORD backup.env`) outside the server too, for example in the password manager: without it the backup can't be read if the server is gone.
- **Old cron entry:** remove it once the timer runs: `crontab -l | grep -v 'deploy/backup.sh' | crontab -`.
- **In Company admin,** *Backup* then shows target, last run and storage; time and “Back up now” are handled there.

## 12. Switch over mail { #12-mail-umstellen }

Finally, the domain's mail moves to the server.

!!! warning "Check the IP first"

    VPS providers reassign IP addresses; the new one may be on a blocklist because of a previous tenant. [Check the IP](#sperrlisten-pruefen) **before** the switchover.

First create the addresses that have been receiving mail so far. With **Cloudflare Email Routing** they are under *Routing rules* (individual addresses and a catch-all). Individual addresses become aliases of an account, a catch-all becomes the domain's `catchAllAddress`.

!!! warning "`aliases` replaces the list"

    Include the existing aliases, or they are removed.

```bash
/root/stalwart-api.sh '[
 ["x:Account/set",{"update":{"<konto-id>":{"aliases":{"0":{"enable":true,"name":"info","domainId":"<domain-id>"}}}}},"0"],
 ["x:Domain/set",{"update":{"<domain-id>":{"catchAllAddress":"chef@firma.de"}}},"1"]]'
```

### Turn off Email Routing and set records { #mx }

!!! warning "This removes the old mail records"

    **Disable Email Routing** makes Cloudflare remove its MX, SPF and DKIM records. Set your own right after: until then there is no MX; sending servers try again later.

In Cloudflare under *Email → Email Routing → Settings*, at the very bottom, **Disable Email Routing**. Website records stay. Then set:

| Type | Name | Value |
| --- | --- | --- |
| MX | `firma.de` | `10 mail.firma.de` |
| TXT | `firma.de` | `v=spf1 mx -all` |
| TXT | `mail.firma.de` | `v=spf1 a -all` |
| TXT | `_dmarc.firma.de` | `v=DMARC1; p=none; rua=mailto:postmaster@firma.de` |
| TXT | `_mta-sts.firma.de` | `v=STSv1; id=…` (from Stalwart, `x:Domain/get` → `dnsZoneFile`) |
| TXT | `_smtp._tls.firma.de` | `v=TLSRPTv1; rua=mailto:postmaster@firma.de` |

Stalwart has already set the DKIM records ([step 10](vps-stalwart.md#tls)). Its records for autoconfig and SRV (`autoconfig.`, `_imaps._tcp` …) point to `mail.firma.de:443`, where Caddy answers, not Stalwart: leave them out.

### Tighten after a few weeks { #tighten }

Stalwart suggests DMARC with `p=reject` right away; start with `p=none` and after a few weeks without failure reports use `quarantine`. Stalwart's MTA-STS policy starts in `testing` mode too.

Once the TLS reports (`_smtp._tls`) show no failures, switch it to `enforce`; other servers then only deliver over TLS with a valid certificate:

```bash
/root/stalwart-api.sh '[["x:MtaSts/set",{"update":{"singleton":{"mode":"enforce"}}},"0"],
 ["x:Action/set",{"create":{"r":{"@type":"ReloadSettings"}}},"1"]]'
/root/stalwart-api.sh '[["x:Domain/get",{"ids":null,"properties":["dnsZoneFile"]},"0"]]' | grep -o 'v=STSv1; id=[0-9]*'
curl -s https://mta-sts.firma.de/.well-known/mta-sts.txt      # mode: enforce
```

Put the new `id=…` into the TXT record `_mta-sts.firma.de`, otherwise senders keep the old policy.

### Check { #check-mail }

Check, then send a mail in from outside and one back (in the original at the recipient: SPF, DKIM and DMARC *pass*):

```bash
dig +short MX firma.de @1.1.1.1
echo QUIT | openssl s_client -starttls smtp -connect mail.firma.de:25 -verify_return_error | grep -E "subject=|Verify"
```

## Check the blocklists { #sperrlisten-pruefen }

With the first server, the IP was on Spamhaus CSS. GMX, WEB.DE, T-Online and many company servers reject mail from a listed IP, Gmail sorts it into spam.

Check through Stalwart, which asks through its own resolver ([Blocklists](installation-hardening.md#sperrlisten)). Public resolvers such as 1.1.1.1 and netcup's only get `127.255.255.254` (“blocked”) from Spamhaus; that is not a listing of your own IP.

```bash
R=10.113.0.203   # the IP reversed, for 203.0.113.10
for bl in zen.spamhaus.org b.barracudacentral.org bl.spamcop.net bl.mailspike.net; do
  echo "$bl: $(podman exec stalwart getent ahostsv4 $R.$bl | head -1)"; done
```

Empty means not listed.

### Removal at Spamhaus { #spamhaus-entfernen }

Check the IP on *check.spamhaus.org* and request removal, only once reverse DNS and SPF/DKIM/DMARC are right.

- **No freemail address:** Spamhaus accepts no freemail address (Gmail, GMX …), only one from your own domain. So the confirmation only arrives once mail runs on the server, and removal comes **after** the switchover.
- **Old names:** *Most recently seen HELO values* shows how the IP last identified itself. Foreign names from before your start belong to the previous tenant.
- **Do not** follow the recommendation to set the PTR to such a name: PTR, HELO and A record stay `mail.firma.de`.

??? note "What to enter in the removal form"

    *Immediate removal*; as the reason: new tenant since &lt;date>, the HELOs seen belong to the previous tenant, own mail server with PTR/HELO `mail.firma.de`, SPF, DKIM, DMARC, no open relay. Type of mail “Personal and business correspondence”, volume per week, *new IP: Yes*. Then the link in the confirmation mail; a staff member reviews the case and replies by mail.

If it can't be removed: ask the provider for a different IP or send outgoing mail through a relay service (smarthost).

## After the switchover { #after-switchover }

### Spam folder at Gmail and Microsoft { #neue-ip }

A new server's first mails often land in spam at Gmail, even without a blocklist: mark “Not spam” at the recipient, register the domain in Google Postmaster Tools.

Microsoft (Outlook, Hotmail, Microsoft 365) runs its own block without a public list; if sending there gets a rejection with `S3140`, have the IP unblocked at *sender.office.com*. All public lists at once: *mxtoolbox.com/blacklists.aspx*.

### Folder for reports { #berichte }

From now on, `postmaster@` receives DMARC and TLS reports daily (Google, Microsoft …), and `noreply-dmarc@` receives the bounces to Stalwart's own DMARC reports to other domains. Both land in the boss's inbox via the `catchAllAddress`.

1. In Kontext, create a folder *Berichte* (reports) in the boss's mailbox.
2. Create a rule: *Recipient contains* `postmaster@firma.de` **or** `noreply-dmarc@firma.de` → into *Berichte*, also for existing mail.
3. Save the rule.

Real bounces to your own mails go to your own address and stay in the inbox. Whether Gmail accepts your mails is in the Google reports (ZIP with XML): per sender IP `dkim`, `spf` and `result`. All `pass` means a spam folder at the recipient isn't due to the setup but to the new IP's missing reputation.

A test mail injected on the server into port 25 is no good for checking: without DKIM, Stalwart rates it as spam, and spam goes into the spam folder before the rules. The next real reports show whether the rule works.

## 13. Store the credentials { #13-zugangsdaten-sichern }

What belongs in a password manager outside the server, not in a text file:

| Entry | What for | On the server |
| --- | --- | --- |
| **Restic password** | Without it the backup can't be read | `deploy/backup.env` |
| **Storage key** (`STALWART_BLOB_KEY`) | Without it Stalwart can't read the mail, not even from the backup | `deploy/stalwart.env` |
| **Stalwart admin** (`admin@firma.de`) | Emergency access to Stalwart's admin interface | `/root/.stalwart-admin` |
| **The boss's account** | Sign-in to Kontext and mail programs (the new one after changing it) | – |
| **SSH key, provider access** | Server and panel | – |
| `deploy/kontext.env`, `deploy/backup.env` (as a secure note) | Faster recovery | `deploy/` |

The backup saves the two env files without the Restic password and storage key (tag `config`).

The temporary password from Stalwart's log (user `admin`) is no longer valid after initial setup. Not needed, because they can be regenerated: the account `kontext-server@` and its API key, the Cloudflare token, the R2 keys. View passwords on the server, for example `cat /root/.stalwart-admin`; delete initial passwords there afterwards.

## 14. Automatic updates { #14-automatische-updates }

Debian patches security holes on its own, important for a server with port 25 open.

!!! warning "The server may reboot at 4:30 a.m."

    It patches daily and reboots when an update (such as the kernel) needs it, after the backup at 3:00 a.m. The services start again on their own (Quadlet).

```bash
apt-get install -y unattended-upgrades
printf '%s\n' 'APT::Periodic::Update-Package-Lists "1";' 'APT::Periodic::Unattended-Upgrade "1";' \
  > /etc/apt/apt.conf.d/20auto-upgrades
printf '%s\n' 'Unattended-Upgrade::Automatic-Reboot "true";' \
  'Unattended-Upgrade::Automatic-Reboot-Time "04:30";' \
  'Unattended-Upgrade::Remove-Unused-Dependencies "true";' > /etc/apt/apt.conf.d/52kontext-unattended
unattended-upgrade --dry-run -v | grep -i "allowed origins"
```

This only covers Debian (kernel, SSH, Podman …), **not the containers**: their versions are pinned in the Quadlet files and only change by hand, see [Updates](installation-updates.md#6-updates).

## 15. Logs and monitoring { #15-logs-und-uberwachung }

The containers log into the system journal. With Stalwart at log level `info` that grows to several GB within weeks; limit it. Older entries beyond 1 GB are deleted:

```bash
mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nSystemMaxUse=1G\n' > /etc/systemd/journald.conf.d/10-size.conf
systemctl restart systemd-journald
```

Nobody watches a server on their own. At least:

- **From outside:** a free uptime check (for example UptimeRobot or Better Stack) on `https://kontext.firma.de/` and on port 25 of `mail.firma.de`.
- **Its alert** goes to an address that does **not** run on this server, so an outage reaches someone.
- **Backups:** Company admin shows the last run under *Backup*: look there now and then, or have the server report it: `systemctl list-units --failed` lists a failed `kontext-backup.service`.
- **Small servers:** with 4 GB of RAM and further services next to Kontext, give those a memory limit (`PodmanArgs=--memory=512m --memory-swap=512m` in their unit).
- **Then** a runaway service only restarts itself instead of pushing the mail server into swap.
- **Helpers' limits:** `deploy/quadlet/` and `compose.yaml` give LiveKit 512 MB, LiveKit SIP and Redis 256 MB, Caddy 384 MB, enough for a small company.
- **Many calls at once?** Raise LiveKit's limit in your copy of the unit (`podman stats` shows what it uses).
