---
description: >-
  Back up a Kontext server with Restic to S3 or SFTP and restore it.
---

# Backups { #5-backups }

`deploy/backup.sh` backs up with [Restic](https://restic.net) to S3 storage, most simply Cloudflare R2
(S3-compatible, 10 GB free), or via SFTP. Restic encrypts every backup with the password from
`deploy/.env`, so the storage provider only sees encrypted data; also keep the password in a safe place
outside the server.

The backup covers:

- Stalwart's data volume (mail, calendars, contacts, accounts);
- a copy of the Kontext database (sign-ins, company signature, tasks, chat, call list, migration status);
- the photos and files from chat, announcements, voicemail messages, faxes and recordings from telephony,
  and the confidentially sent mails;
- with Documents, Schreibzeug's database (copy) and files;
- the server's settings without the Restic password and storage key ([Restore](#wiederherstellen)).

Uploaded PST files are left out. This does not replace a GoBD archive for mail.

## Setting up the backup { #backup-einrichten }

1. Install Restic on the server (`apt-get install restic`).
2. Choose a [target](#backup-ziel) and enter it in `deploy/.env` ([with Podman](#backup-quadlet) in
   `deploy/backup.env`).
3. [Start the units](#backup-units): they also make the first backup.
4. Ideally, turn on [Object Lock](#object-lock) on the bucket.
5. Once a month, practice a [restore](#wiederherstellen) on a test server.

## Target { #backup-ziel }

The target is **not on the server itself**: if the server fails or is taken over, a backup next to it
would be gone too, and it would fill the disk on which Stalwart accepts mail. Suitable targets:

| Target | `RESTIC_REPOSITORY` | Cost |
| --- | --- | --- |
| Cloudflare R2 (S3) | `s3:https://<konto-id>.r2.cloudflarestorage.com/kontext-firma` | 10 GB free, then about 1.5 cents per GB per month |
| Backblaze B2 (S3) | `s3:https://s3.eu-central-003.backblazeb2.com/kontext-firma` | 10 GB free |
| other S3 storage | `s3:https://…/kontext-firma` | depends on the provider |
| NAS or storage box via SFTP | `sftp:backup@nas.firma.de:/kontext` | your own hardware or Storage Box |

Restic compresses and stores identical data only once; the first backup is as large as the
data, every later one only as large as what is new. For S3 you set `AWS_ACCESS_KEY_ID` and
`AWS_SECRET_ACCESS_KEY` (with R2 an API token with *Object Read & Write* for that one bucket); via
SFTP, root signs in with an SSH key (`ssh-keygen`, put the public part on the target, run
`ssh backup@nas.firma.de` once to confirm the host key).

With R2, create the bucket with location **EU**; the endpoint is then
`https://<konto-id>.eu.r2.cloudflarestorage.com` (the one without `.eu` does not find EU buckets). An
IP filter on the token needs the server's IPv4 address **and** its IPv6 network: Restic prefers
IPv6, otherwise R2 answers with *Access Denied*.

## Settings with Podman { #backup-quadlet }

With Podman (Quadlet) there is no `deploy/.env`; the script recognizes this by
`/etc/containers/systemd/kontext.container` and reads its settings from
`deploy/backup.env` (`chmod 600`):

```
KONTEXT_DOMAIN=kontext.firma.de
RESTIC_REPOSITORY=s3:https://s3.eu-central-1.example.com/kontext-firma
RESTIC_PASSWORD=…
AWS_ACCESS_KEY_ID=…
AWS_SECRET_ACCESS_KEY=…
```

## Units { #backup-units }

Every night, systemd units start the backup (templates in `deploy/systemd/`). With them,
Company admin shows the last run and the storage used under *Backup*, sets the
time and backs up at the push of a button. Kontext gets no access to the server for this: it
only places requests in its volume, which the units pick up
([Architecture](architecture-company.md#firmenverwaltung)).

```bash
cd /opt/kontext/deploy
./backup-control.sh install     # units to /etc/systemd/system, volume path filled in
systemctl enable --now kontext-backup.timer kontext-backup-control.path
crontab -l | grep -v 'deploy/backup.sh' | crontab -   # old cron entry, if any
systemctl start kontext-backup.service                # first backup, log: journalctl -u kontext-backup
```

The units:

| Unit | Job |
| --- | --- |
| `kontext-backup.service` | calls `backup.sh` (which locks via `flock`: never two runs at once, not even by hand or via cron), output to the journal and to Kontext, status at the start and at the end |
| `kontext-backup.timer` | every night at 03:00 (Europe/Berlin), catches up on a missed night (`Persistent=true`) |
| `kontext-backup-control.path` | watches the time and “Back up now” from Kontext and starts `kontext-backup-control.service` |

`install` finds the volume `kontext-data` (Quadlet) or `kontext_kontext-data` (Compose) via
`podman volume inspect` or `docker volume inspect`. The time from Kontext ends up in
`/etc/systemd/system/kontext-backup.timer.d/time.conf`; if it is moved earlier to a time that has
already passed today, the timer backs up once right away (`Persistent=true`). After a `git pull`
with changed units, run `./backup-control.sh install` again.

Without the units, cron still works; Company admin then shows “Control isn’t set up on the
server”:

```bash
crontab -e
0 3 * * *  /opt/kontext/deploy/backup.sh >> /var/log/kontext-backup.log 2>&1
```

The mail server pauses for a few seconds for this; sending servers simply try
again. The Kontext database is copied while running (`VACUUM INTO`). Once a month,
practice a restore on a test server, as described [below](#wiederherstellen).

## Object Lock { #object-lock }

With **Object Lock**, even an attacker with access to the server cannot delete the backups. Set the
retention period in the bucket to 14 days at most: `backup.sh` keeps every snapshot of the last 15 days,
then 8 weeks and 12 months, and removes the rest; files locked for longer cannot be deleted. The script
reports that, but still checks the backup.

Lock the prefixes `data/` (the backed-up data itself), `snapshots/`, `keys/` and `config`. Leave out
`locks/` (restic's own lock files, removed after every run) and `index/` (rewritten when tidying up
removes data; `restic repair index` rebuilds it from `data/`). With Cloudflare R2: *R2 → the
bucket → Settings → Bucket lock rules*, one rule per prefix, *Retention: 14 days*. The backup token cannot
change these rules.

Tidying up works with the lock: every night `backup.sh` only removes old snapshots, none younger than
15 days, one day more than the lock: restic counts from a snapshot's start, the lock from the upload at
the end. The data they leave behind goes once a week, on Sunday (`restic prune --max-repack-size 0`).
This removes only files in `data/` that no snapshot needs any more and never rewrites partly used ones,
because the rewritten files would be locked again. In return, a partly used file stays until nothing in
it is needed, so the backup can take more storage.

After an interrupted run, Sunday's tidying up can still meet young files in `data/`. R2 refuses, and
restic retries each file for a while, which can take hours with many files, and then carries on. The
backup itself stays complete, and the files go on a Sunday after their lock has run out. While a run
goes, “Back up now” is not available.

## Size warning { #backup-groesse }

After every backup, `backup.sh` measures the size and writes a warning to the log from 8 GB on
(`BACKUP_WARN_GB` in the settings changes the limit), before the free 10 GB run out. With R2,
also set up an email from about 8 GB under *Notifications → Usage Based Billing*; that one arrives
even if the server stays silent.

## Restore { #wiederherstellen }

Restic creates up to four snapshots per run, recognizable by their tag: `stalwart` (Stalwart's data volume),
`kontext` (the copy of the database under `backup/kontext.db` and the folders `chat-files`,
`photos`, `phone`, `secure`) and, with Documents, `schreibzeug` (`backup/schreibzeug.db`, `blobs`,
`auth-secret`) and `config` (the settings, see below). The volumes are backed up under their path on the server, for example
`/var/lib/docker/volumes/kontext_stalwart-data/_data` (Compose with Docker) or
`/var/lib/containers/storage/volumes/stalwart-data/_data` (Quadlet). With Compose the volumes are named
`kontext_stalwart-data`, `kontext_kontext-data`, `kontext_schreibzeug-data`, with Quadlet
without the prefix: `stalwart-data`, `kontext-data`, `schreibzeug-data`.

`config` backs up a copy under `/run/kontext-backup-config/`: in `deploy/` your own files
from `deploy/` (`.env` or `backup.env`, `kontext.env` and the other `*.env`, `Caddyfile`,
`livekit.yaml`, `compose.override.yaml`), with Quadlet in `quadlet/` the units from
`/etc/containers/systemd/`, and in `stalwart-config/` Stalwart's `config.json`. That file only holds the
storage location; everything else (domains, accounts, DKIM keys, settings) lives in Stalwart's
database and comes back with `stalwart`.

Two values are blank in the copy: the Restic password, which is what opens the backup in the first place, and the
[storage key](installation.md#speicher-verschlusseln) `STALWART_BLOB_KEY`, which on purpose is not stored next to the
encrypted mail. Both belong in the password manager
([Store the credentials](vps.md#13-zugangsdaten-sichern)): without the same key, the new
Stalwart cannot read the restored mail.

**1. Provide a server.** On a new server, install and start Kontext as in [steps 1 and 2](installation.md#1-server-und-dns) with
the same settings, then go through Stalwart's initial setup
(user `admin`, password from the log), with the default storage (RocksDB under
`/var/lib/stalwart/`); only then does `config.json` exist. Whatever you enter there is replaced by
the backup in a moment. On the old server, skip this step.

The settings come from `config`: give Restic the values by hand (`export
RESTIC_REPOSITORY=… RESTIC_PASSWORD=… AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=…`, the password from
the password manager), then

```bash
apt-get install -y restic
```

```bash
restic restore latest --tag config --target /tmp/restore
ls -A /tmp/restore/run/kontext-backup-config/*   # deploy/, quadlet/, stalwart-config/
```

copy the files from `deploy/` to `/opt/kontext/deploy/`, with Quadlet those from `quadlet/` to
`/etc/containers/systemd/`, and fill in `RESTIC_PASSWORD` and `STALWART_BLOB_KEY` from the password manager
again.

**2. Give Restic the settings**, the same ones `backup.sh` backs up with, as root:

```bash
cd /opt/kontext/deploy
set -a; . ./.env; set +a          # with Quadlet: . ./backup.env
restic snapshots                  # all snapshots with tag, time and path
```

**3. Stop the services** so that nothing writes to the volumes:

```bash
docker compose -f compose.yaml stop                      # Compose
systemctl stop caddy schreibzeug kontext stalwart        # Quadlet
```

**4. Restore** into an empty folder, then into the volumes. `vol` gives the path of a
volume. Run **only the one** of the two definitions that fits your server.

Compose (with Podman Compose use `podman` instead of `docker`):

```bash
vol() { docker volume inspect -f '{{ .Mountpoint }}' "kontext_$1"; }   # Compose
```

Quadlet:

```bash
vol() { podman volume inspect -f '{{ .Mountpoint }}' "$1"; }           # Quadlet
```

Then:

```bash
restic restore latest --tag stalwart --target /tmp/restore
restic restore latest --tag kontext --target /tmp/restore
restic restore latest --tag schreibzeug --target /tmp/restore   # only with Documents

S=$(vol stalwart-data)
find "$S" -mindepth 1 -delete && cp -a "/tmp/restore$S/." "$S/"

K=$(vol kontext-data)
rm -f "$K/kontext.db" "$K/kontext.db-wal" "$K/kontext.db-shm"
cp -a "/tmp/restore$K/backup/kontext.db" "$K/kontext.db"
for d in chat-files photos phone secure; do rm -rf "${K:?}/$d"; cp -a "/tmp/restore$K/$d" "$K/"; done

D=$(vol schreibzeug-data)                                        # only with Documents
rm -f "$D/schreibzeug.db" "$D/schreibzeug.db-wal" "$D/schreibzeug.db-shm"
cp -a "/tmp/restore$D/backup/schreibzeug.db" "$D/schreibzeug.db"
rm -rf "${D:?}/blobs" "$D/auth-secret"
cp -a "/tmp/restore$D/blobs" "/tmp/restore$D/auth-secret" "$D/"
```

The paths in the backup are those of the old server. If the new one runs the same way (Compose with Docker
or Quadlet), they are the same; otherwise `restic snapshots` shows them in the *Paths* column, and instead of
`/tmp/restore$S` you then use `/tmp/restore<old path>`. Restic restores owners and permissions
too, and `cp -a` keeps them.

With Quadlet, in steps 3 and 5 only name the units that exist on the server (without Documents
no `schreibzeug`, without calls no `redis`, `livekit`, `livekit-sip`).

**5. Start and check:**

```bash
docker compose -f compose.yaml up -d                                      # Compose
systemctl start unbound stalwart redis livekit livekit-sip kontext schreibzeug caddy   # Quadlet
```

Then sign in to Kontext: mail, appointments, tasks and chat are back. If the IP addresses change on
a new server, update the DNS records (A, PTR). Finally, delete
`/tmp/restore`.

If the copy of the Kontext database is missing, nothing in Stalwart is lost: everyone signs in once
again, the company signature template has to be entered again; tasks and chat are then empty.
