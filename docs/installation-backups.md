---
title: "Set up the nightly backup"
description: >-
  Back up a Kontext server with Restic to S3 or SFTP storage, run it every night with systemd and
  protect the backups with Object Lock.
---

# Backups { #5-backups }

`deploy/backup.sh` backs up with [Restic](https://restic.net) to S3 storage (most simply Cloudflare R2, S3-compatible, 10 GB free) or via SFTP.

!!! warning "Also keep the Restic password outside the server"

    Restic encrypts every backup with the password from `deploy/.env`, so the storage provider only sees encrypted data. Without the password the backup cannot be read.

Jump to: [Set up](#backup-einrichten) · [Target](#backup-ziel) · [Units](#backup-units) · [Object Lock](#object-lock) · [Restore](installation-restore.md)

## Setting up { #backup-einrichten }

1. Install Restic on the server (`apt-get install restic`).
2. Choose a [target](#backup-ziel) and enter it in `deploy/.env` ([with Podman](#backup-quadlet) in `deploy/backup.env`).
3. [Start the units](#backup-units): they also make the first backup.
4. Ideally, turn on [Object Lock](#object-lock) on the bucket.
5. Once a month, practice a [restore](installation-restore.md) on a test server.

## What is backed up { #contents }

- **Stalwart's data volume** (mail, calendars, contacts, accounts).
- **A copy of the Kontext database** (sign-ins, company signature, tasks, chat, call list, migration status).
- **Files** from chat and announcements, photos, voicemail, faxes and recordings from telephony, and the confidentially sent mails.
- **Documents:** Schreibzeug's database (copy) and files.
- **Server settings,** without the Restic password and storage key ([Restore](installation-restore.md)).

Uploaded PST files are left out. This does not replace a GoBD archive for mail.

## Target { #backup-ziel }

The target is **not on the server itself**: if the server fails or is taken over, a backup next to it would be gone too, and it would fill the disk on which Stalwart accepts mail.

| Target | `RESTIC_REPOSITORY` | Cost |
| --- | --- | --- |
| Cloudflare R2 (S3) | `s3:https://<konto-id>.r2.cloudflarestorage.com/kontext-firma` | 10 GB free, then about 1.5 cents per GB per month |
| Backblaze B2 (S3) | `s3:https://s3.eu-central-003.backblazeb2.com/kontext-firma` | 10 GB free |
| other S3 storage | `s3:https://…/kontext-firma` | depends on the provider |
| NAS or storage box via SFTP | `sftp:backup@nas.firma.de:/kontext` | your own hardware or Storage Box |

Restic compresses and stores identical data only once; the first backup is as large as the data, every later one only as large as what is new.

- **S3:** set `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` (with R2 an API token with *Object Read & Write* for that one bucket).
- **SFTP:** root signs in with an SSH key (`ssh-keygen`, put the public part on the target, run `ssh backup@nas.firma.de` once to confirm the host key).

??? note "Cloudflare R2 in the EU, and IP filters"

    With R2, create the bucket with location **EU**; the endpoint is then `https://<konto-id>.eu.r2.cloudflarestorage.com` (the one without `.eu` does not find EU buckets). An IP filter on the token needs the server's IPv4 address **and** its IPv6 network: Restic prefers IPv6, otherwise R2 answers with *Access Denied*.

## Settings with Podman { #backup-quadlet }

With Podman (Quadlet) there is no `deploy/.env`; the script recognizes this by `/etc/containers/systemd/kontext.container` and reads its settings from `deploy/backup.env` (`chmod 600`):

```
KONTEXT_DOMAIN=kontext.firma.de
RESTIC_REPOSITORY=s3:https://s3.eu-central-1.example.com/kontext-firma
RESTIC_PASSWORD=…
AWS_ACCESS_KEY_ID=…
AWS_SECRET_ACCESS_KEY=…
```

## Units { #backup-units }

Every night, systemd units start the backup (templates in `deploy/systemd/`).

!!! warning "The `crontab` line removes an old cron entry"

    It rewrites root's crontab without the lines that contain `deploy/backup.sh`.

```bash
cd /opt/kontext/deploy
./backup-control.sh install     # units to /etc/systemd/system, volume path filled in
systemctl enable --now kontext-backup.timer kontext-backup-control.path
crontab -l | grep -v 'deploy/backup.sh' | crontab -   # old cron entry, if any
systemctl start kontext-backup.service                # first backup, log: journalctl -u kontext-backup
```

With the units, *Administration → Backup* shows the last run and the storage used, sets the time and backs up at the push of a button. Kontext gets no access to the server for this: it only places requests in its volume, which the units pick up ([Architecture](architecture-company-operation.md#backup)).

| Unit | Job |
| --- | --- |
| `kontext-backup.service` | calls `backup.sh`, output to the journal and to Kontext, status at start and end |
| `kontext-backup.timer` | every night at 03:00 (Europe/Berlin), catches up on a missed night (`Persistent=true`) |
| `kontext-backup-control.path` | watches the time and “Back up now” from Kontext and starts `kontext-backup-control.service` |

If a backup fails, `kontext-backup.service` fails too: `systemctl --failed` lists it, and your monitoring or an `OnFailure=` of your own can report it. Put `OnFailure=` into a drop-in (`systemctl edit kontext-backup.service`): `install` overwrites the unit itself. A run skipped because another one was still going does not fail the unit, though *Administration → Backup* shows it as failed, with the reason.

`backup.sh` locks via `flock`: never two runs at once, not even by hand or via cron. The mail server pauses for a few seconds; sending servers simply try again. The Kontext database is copied while running (`VACUUM INTO`).

??? note "Details of the units, and the time set in Kontext"

    `install` finds the volume `kontext-data` (Quadlet) or `kontext_kontext-data` (Compose) via `podman volume inspect` or `docker volume inspect`. The time from Kontext ends up in `/etc/systemd/system/kontext-backup.timer.d/time.conf`; if it is moved earlier to a time that has already passed today, the timer backs up once right away (`Persistent=true`). After a `git pull` with changed units, run `./backup-control.sh install` again.

### With cron instead { #cron }

Without the units, cron still works; *Administration → Backup* then shows “Control isn’t set up on the server”:

```bash
crontab -e
0 3 * * *  /opt/kontext/deploy/backup.sh >> /var/log/kontext-backup.log 2>&1
```

## Object Lock { #object-lock }

With **Object Lock**, even an attacker with access to the server cannot delete the backups.

!!! warning "Lock for 14 days at most"

    `backup.sh` keeps every snapshot of the last 15 days, then 8 weeks and 12 months, and removes the rest; files locked for longer cannot be deleted. The script reports that, but still checks the backup.

- **Lock** the prefixes `data/` (the backed-up data itself), `snapshots/`, `keys/` and `config`.
- **Leave out** `locks/` (restic's own lock files, removed after every run) and `index/` (rewritten when tidying up removes data; `restic repair index` rebuilds it from `data/`).
- **Cloudflare R2:** *R2 → the bucket → Settings → Bucket lock rules*, one rule per prefix, *Retention: 14 days*. The backup token cannot change these rules.

??? note "How tidying up works with the lock"

    Every night `backup.sh` only removes old snapshots, none younger than 15 days, one day more than the lock: restic counts from a snapshot's start, the lock from the upload at the end.

    The data they leave behind goes once a week, on Sunday (`restic prune --max-repack-size 0`). This removes only files in `data/` that no snapshot needs any more and never rewrites partly used ones, because the rewritten files would be locked again.

    In return, a partly used file stays until nothing in it is needed, so the backup can take more storage.

??? note "After an interrupted run, Sunday can take hours"

    Sunday's tidying up can still meet young files in `data/`. R2 refuses, and restic retries each file for a while, which can take hours with many files, and then carries on. The backup itself stays complete, and the files go on a Sunday after their lock has run out. While a run goes, “Back up now” is not available.

## Size warning { #backup-groesse }

After every backup, `backup.sh` measures the size and writes a warning to the log from 8 GB on (`BACKUP_WARN_GB` in the settings changes the limit), before the free 10 GB run out. With R2, also set up an email from about 8 GB under *Notifications → Usage Based Billing*; that one arrives even if the server stays silent.
