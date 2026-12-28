---
title: "Upgrade Stalwart from 0.16 to 1.0"
description: >-
  Move the Stalwart 0.16 data into a new 1.0 database with stalwart-migrate, with a trial run,
  the commands for Quadlet and how to go back.
---

# Upgrading Stalwart 0.16 to 1.0 { #stalwart-016-auf-10-heben }

Kontext from this version on needs Stalwart 1.0. Stalwart 1.0 stores its data differently and does not open the 0.16 database (`The data store was created by a Stalwart version prior to 1.0 and cannot be opened by this version`).

!!! warning "`git pull` with `up -d` is not enough"

    It leaves Stalwart unable to start. No data is lost in the process.

Stalwart's migration tool [`stalwart-migrate`](https://github.com/stalwartlabs/stalwart-migrate) copies the data into a new, empty database; it only reads the old one. In detail: [Stalwart's guide](https://stalw.art/docs/migration/upgrade-0-16/).

Jump to: [Steps](#steps) · [Quadlet commands](#quadlet) · [Afterwards with Quadlet](#afterwards)

## Before you start { #before }

!!! warning "Use stalwart-migrate 1.0.4 or later"

    1.0.0 to 1.0.3 abort `run --final` during the check as soon as there are contacts (`contactCard … differs in the target: vcard`, for every vCard whose `N` has empty fields at the end; that is how 0.16 stores them). The old database stays untouched; starting Stalwart 0.16 again is enough.

## Steps { #steps }

1. Make a **backup** ([Backups](installation-backups.md#5-backups)) and check that Stalwart 0.16.27 is running (raise earlier 0.16 versions first). Kontext and Stalwart stay on the old version for now.
2. Run `prepare` with the Docker image `stalwartlabs/stalwart-migrate:1.0.4` (Stalwart's network, volumes and environment, new volumes for the 1.0 data and the migration state).
3. Stop Stalwart, run `run --final` and read the report.
4. Put the new data volume in place of Stalwart's, `git pull` (Kontext and Stalwart 1.0.1), start.
5. In Stalwart 1.0, register Kontext as an OAuth client and allow directory queries ([steps 12 and 13](installation-stalwart.md#sign-in)).
6. Everyone signs in once again.

`prepare` asks about whatever cannot be translated automatically, among other things the client address behind Caddy: *X-Forwarded-For* with a proxy, as in [step 5](installation-stalwart.md#addresses).

- **Sign-ins:** Stalwart's tokens don't move over; Kontext withdraws the rejected sessions.
- **Mail programs** with a password keep working. CalDAV and CardDAV reload calendars and contacts once, and Stalwart rebuilds the full-text search in the background.

### Coming from Kontext up to 0.1.16 { #old-tokens }

Kontext up to 0.1.16 only passes the rejection on: the app keeps trying with the old token until Stalwart blocks the person's address for a day (the app only shows “Something went wrong”, see [Troubleshooting](installation-troubleshooting.md)).

!!! warning "Signs everyone out"

    The command deletes all stored sign-ins in Kontext's database. Run it in that case only, before starting Kontext.

```bash
# Compose
docker compose -f deploy/compose.yaml run --rm --no-deps kontext bun -e 'import {Database} from "bun:sqlite"; new Database("/data/kontext.db").run("delete from stalwart_grant")'
# Quadlet: <version> as in kontext.container
podman run --rm -v kontext-data:/data docker.io/tristanteu/kontext:<version> bun -e 'import {Database} from "bun:sqlite"; new Database("/data/kontext.db").run("delete from stalwart_grant")'
```

## With Quadlet { #quadlet }

This is how it looked on one server (volumes `stalwart-config` and `stalwart-data`, network `kontext`). Take the values of the two `Environment=` lines from `stalwart.container`.

Paste the blocks one at a time, not all at once.

```bash
mig() { podman run --rm --network kontext \
  -e STALWART_HOSTNAME=mail.firma.de -e STALWART_PUBLIC_URL=https://kontext.firma.de \
  -v stalwart-config:/etc/stalwart:ro -v stalwart-data:/var/lib/stalwart \
  -v stalwart-v1-config:/etc/stalwart-v1 -v stalwart-v1-data:/var/lib/stalwart-v1 \
  -v stalwart-migrate-state:/var/lib/stalwart-migrate \
  docker.io/stalwartlabs/stalwart-migrate:1.0.4 "$@" \
  --source /etc/stalwart/config.json --state /var/lib/stalwart-migrate; }
V=/var/lib/containers/storage/volumes
for v in stalwart-v1-config stalwart-v1-data stalwart-migrate-state; do podman volume create $v; done
# In the 1.0 container, the new database later lives under /var/lib/stalwart again
echo '{"@type":"RocksDb","path":"/var/lib/stalwart/"}' > $V/stalwart-v1-config/_data/config.json
chown -R 2000:2000 $V/stalwart-v1-config/_data $V/stalwart-v1-data/_data
mig prepare --non-interactive      # writes answers.toml with the open questions
nano $V/stalwart-migrate-state/_data/answers.toml   # uncomment the tables (recommendations)
T="--target /etc/stalwart-v1/config.json --target-path-map /var/lib/stalwart=/var/lib/stalwart-v1"
mig prepare --non-interactive      # “Every question has an answer”
mig run $T && mig verify --full $T # trial run on the running server, without downtime
systemctl start kontext-backup
systemctl stop schreibzeug kontext stalwart
mig run --final --yes $T           # must end with “verify: … 0 mismatches”
```

Continue only if `mig run --final` ended with `verify: … 0 mismatches`. Then keep a copy of the 0.16 data, for a rollback:

```bash
for v in config data; do
  podman volume create stalwart-016-$v
  cp -a $V/stalwart-$v/_data/. $V/stalwart-016-$v/_data/
done
```

!!! danger "The next block empties the live volumes"

    `rm -rf` deletes the contents of `stalwart-config` and `stalwart-data`. Run it only if the copy above printed no error (check for free disk space); otherwise there is no copy of the 0.16 data to go back to.

```bash
# Put the 1.0 data in its place
for v in config data; do
  rm -rf $V/stalwart-$v/_data/*
  cp -a $V/stalwart-v1-$v/_data/. $V/stalwart-$v/_data/
done
```

### Afterwards with Quadlet { #afterwards }

1. Raise the images in `/etc/containers/systemd/` as under [Updates](installation-updates.md#6-updates).
2. `systemctl daemon-reload`, `systemctl start stalwart`, then steps 5 and 6 above.
3. Start Kontext and Schreibzeug.

`stalwart-v1-*` are no longer needed; `stalwart-016-*` and `stalwart-migrate-state` (for `rollback --forward-state`) stay until 1.0 has been running for a while. Only delete the old volume then: if necessary, `stalwart-migrate rollback` copies the data back to 0.16.
