---
title: "Restore a server from the backup"
description: >-
  Bring back mail, calendars, tasks, chat and documents from a Restic backup, on the same server
  or a new one, step by step with all commands.
---

# Restore { #wiederherstellen }

!!! danger "Restoring replaces what is on the server"

    Step 4 empties Stalwart's data volume and overwrites the databases and files of Kontext and Documents. What arrived after the backup is gone.

Jump to: [Before](#before) · [New server](#new-server) · [Settings](#settings) · [Restore](#restore) · [Check](#check)

## Before you start { #before }

Two values are blank in the backed-up settings: the Restic password, which opens the backup in the first place, and the [storage key](installation.md#speicher-verschlusseln) `STALWART_BLOB_KEY`, which on purpose is not stored next to the encrypted mail. Both belong in the password manager ([Store the credentials](vps-go-live.md#13-zugangsdaten-sichern)). Without the same key, the new Stalwart cannot read the restored mail.

## 1. Provide a new server { #new-server }

On the old server, skip this step.

1. Install and start Kontext as in [steps 1 and 2](installation.md#1-server-und-dns) with the same settings. With Quadlet, do [step 6](vps-kontext.md#6-podman-installieren) and [step 9](vps-kontext.md#9-kontext-mit-quadlet-starten) of the VPS guide instead.
2. Go through Stalwart's initial setup (user `admin`, password from the log) with the default storage (RocksDB under `/var/lib/stalwart/`).

Only then does `config.json` exist. Whatever you enter there is replaced by the backup in a moment.

### Get the settings from the backup { #settings }

Give Restic the values by hand (`export RESTIC_REPOSITORY=… RESTIC_PASSWORD=… AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=…`, the password from the password manager), then:

```bash
apt-get install -y restic
```

```bash
restic restore latest --tag config --target /tmp/restore
ls -A /tmp/restore/run/kontext-backup-config/*   # deploy/, quadlet/, stalwart-config/
```

!!! warning "Copying overwrites files"

    The files from the backup replace those of the same name in the folders you copy them to.

1. Copy the files from `deploy/` to `/opt/kontext/deploy/`.
2. With Quadlet, copy those from `quadlet/` to `/etc/containers/systemd/`, then run `systemctl daemon-reload`.
3. Fill in `RESTIC_PASSWORD` and `STALWART_BLOB_KEY` from the password manager again.

## 2. Give Restic the settings { #restic }

The same ones `backup.sh` backs up with, as root:

```bash
cd /opt/kontext/deploy
set -a; . ./.env; set +a          # with Quadlet: . ./backup.env
restic snapshots                  # all snapshots with tag, time and path
```

## 3. Stop the services { #stop }

So that nothing writes to the volumes:

```bash
docker compose -f compose.yaml stop                      # Compose
systemctl stop caddy schreibzeug kontext stalwart        # Quadlet
```

With Quadlet, in steps 3 and 5 only name the units that exist on the server (without Documents no `schreibzeug`, without calls no `redis`, `livekit`, `livekit-sip`).

## 4. Restore into the volumes { #restore }

`vol` gives the path of a volume. Run **only the one** of the two definitions that fits your server.

Compose (with Podman Compose use `podman` instead of `docker`):

```bash
vol() { docker volume inspect -f '{{ .Mountpoint }}' "kontext_$1"; }   # Compose
```

Quadlet:

```bash
vol() { podman volume inspect -f '{{ .Mountpoint }}' "$1"; }           # Quadlet
```

Then restore into an empty folder, and from there into the volumes.

The paths in the backup are those of the old server. If the new one runs the same way (Compose with Docker or Quadlet), they are the same.

Otherwise `restic snapshots` shows them in the *Paths* column: before you run the commands, use `/tmp/restore<old path>` instead of `/tmp/restore$S` (likewise `$K`, `$D`). Restic restores owners and permissions too, and `cp -a` keeps them.

!!! danger "These commands delete the current data"

    `find … -delete` empties Stalwart's data volume, `rm` removes Kontext's and Documents' database and files, before the backup is copied in.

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

## 5. Start and check { #check }

```bash
docker compose -f compose.yaml up -d                                      # Compose
systemctl start unbound stalwart redis livekit livekit-sip kontext schreibzeug caddy   # Quadlet
```

1. Sign in to Kontext: mail, appointments, tasks and chat are back.
2. If the IP addresses changed on a new server, update the DNS records (A, PTR).
3. Delete `/tmp/restore`.

If the copy of the Kontext database is missing, nothing in Stalwart is lost: everyone signs in once again, the company signature template has to be entered again; tasks and chat are then empty.

## What the snapshots contain { #snapshots }

Restic creates up to four snapshots per run, recognizable by their tag.

| Tag | What it holds |
| --- | --- |
| `stalwart` | Stalwart's data volume |
| `kontext` | copy of the database (`backup/kontext.db`) and the folders `chat-files`, `photos`, `phone`, `secure` |
| `schreibzeug` | with Documents: `backup/schreibzeug.db`, `blobs`, `auth-secret` |
| `config` | the settings |

The volumes are backed up under their path on the server, for example `/var/lib/docker/volumes/kontext_stalwart-data/_data` (Compose with Docker) or `/var/lib/containers/storage/volumes/stalwart-data/_data` (Quadlet). With Compose the volumes are named `kontext_stalwart-data`, `kontext_kontext-data`, `kontext_schreibzeug-data`, with Quadlet without the prefix: `stalwart-data`, `kontext-data`, `schreibzeug-data`.

??? note "Which settings files `config` holds"

    A copy under `/run/kontext-backup-config/`: in `deploy/` your own files from `deploy/` (`.env` or `backup.env`, `kontext.env` and the other `*.env`, `Caddyfile`, `livekit.yaml`, `compose.override.yaml`), with Quadlet in `quadlet/` the units from `/etc/containers/systemd/`, and in `stalwart-config/` Stalwart's `config.json`. That file only holds the storage location; everything else (domains, accounts, DKIM keys, settings) lives in Stalwart's database and comes back with `stalwart`.
