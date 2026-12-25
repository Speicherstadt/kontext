#!/bin/sh
# Nightly backup of one Kontext server to S3 with Restic.
#
# Stalwart keeps everything (mails, calendars, contacts, settings) in its RocksDB volume. For a
# consistent copy the container stops for the few seconds the snapshot takes; senders retry
# delivery, so no mail is lost. Kontext's own SQLite (sessions, the company signature, tasks,
# chat, the progress of moves) is copied while it runs with VACUUM INTO; the chat's photos and
# files, the telephony's greetings, voicemails, faxes and recordings (phone/) and the mails sent
# "Vertraulich" (secure/) are never changed once written, so they go in as they are; uploaded PST
# files are left out.
# Schreibzeug (documents, when it runs) the same way: its SQLite copied with VACUUM INTO, its
# file contents (blobs, named by their hash and never changed) as they are.
# The server's own settings last (tag config): deploy/'s .env files, Caddyfile and livekit.yaml,
# the Quadlet units and Stalwart's config.json, without the Restic password and the storage key.
#
# Works with Docker Compose (settings in deploy/.env) and with Podman Quadlet (the units in
# /etc/containers/systemd/; settings in deploy/backup.env, since Quadlet has no deploy/.env).
# Run at night by the systemd units in deploy/systemd/ (backup-control.sh install; then the
# Firmenverwaltung shows the backups and sets the time), or from cron:
#   0 3 * * *  /opt/kontext/deploy/backup.sh >> /var/log/kontext-backup.log 2>&1
set -eu
cd "$(dirname "$0")"

# Never two at once: not by hand or from cron while the timer's run goes. Exit code 75 says
# another one was running (backup-control.sh reports it as skipped).
lock="${KONTEXT_BACKUP_LOCK:-/run/lock/kontext-backup.lock}"
if [ -z "${KONTEXT_BACKUP_LOCKED:-}" ]; then
  KONTEXT_BACKUP_LOCKED=1 flock --nonblock --conflict-exit-code 75 "$lock" \
    "./$(basename "$0")" "$@" && exit 0
  code=$?
  [ "$code" != 75 ] || echo "backup.sh: eine andere Sicherung läuft gerade" >&2
  exit "$code"
fi

. ./backup-host.sh
set -a
# shellcheck source=/dev/null
. "./$settings"
set +a

# A backup under the placeholders from .env.example would be readable by anyone.
# The S3 keys only for an S3 target; SFTP (a NAS, a storage box) signs in with an SSH key.
required=RESTIC_PASSWORD
case "${RESTIC_REPOSITORY:-}" in
  s3:*) required="$required AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY" ;;
esac
for name in RESTIC_REPOSITORY $required; do
  eval "value=\${$name:-}"
  case "$value" in
    "" | *change-me*) echo "backup.sh: $name in deploy/$settings setzen (kein Platzhalter)" >&2; exit 1 ;;
  esac
done

data="$(volume_path stalwart-data)"
app="$(volume_path kontext-data)"

restic snapshots >/dev/null 2>&1 || restic init

# A consistent copy of Kontext's database next to it, then only that copy into the backup.
run_in kontext bun -e '
  const { rmSync, mkdirSync } = require("node:fs");
  const { Database } = require("bun:sqlite");
  mkdirSync("/data/backup", { recursive: true });
  rmSync("/data/backup/kontext.db", { force: true });
  new Database(process.env.DATABASE_PATH).exec("VACUUM INTO '"'"'/data/backup/kontext.db'"'"'");
'
mkdir -p "$app/chat-files" "$app/photos" "$app/phone" "$app/secure"
restic backup --tag kontext --host "$KONTEXT_DOMAIN" \
  "$app/backup" "$app/chat-files" "$app/photos" "$app/phone" "$app/secure"

if is_running schreibzeug; then
  documents="$(volume_path schreibzeug-data)"
  run_in schreibzeug bun -e '
    const { rmSync, mkdirSync } = require("node:fs");
    const { Database } = require("bun:sqlite");
    mkdirSync("/data/backup", { recursive: true });
    rmSync("/data/backup/schreibzeug.db", { force: true });
    new Database("/data/schreibzeug.db").exec("VACUUM INTO '"'"'/data/backup/schreibzeug.db'"'"'");
  '
  restic backup --tag schreibzeug --host "$KONTEXT_DOMAIN" \
    "$documents/backup" "$documents/blobs" "$documents/auth-secret"
fi

stop stalwart
trap 'start stalwart' EXIT
restic backup --tag stalwart --host "$KONTEXT_DOMAIN" "$data"
start stalwart
trap - EXIT

# The settings this server runs with, so a new server gets them back with the data. Two values
# stay out: the Restic password opens this very backup, and Stalwart's storage key is kept apart
# from the backup on purpose (docs, "Speicher verschlüsseln"); both belong in the password
# manager. The copy goes to /run (memory, root only) and is gone after the run.
without_secrets() {
  sed -e 's/\(RESTIC_PASSWORD=\).*/\1/' -e 's/\(STALWART_BLOB_KEY=\).*/\1/' "$1"
}
copy_without_secrets() {
  mkdir -p "$2"
  for file in "$1"/*; do
    [ -f "$file" ] && without_secrets "$file" > "$2/$(basename "$file")"
  done
  return 0
}
config="${KONTEXT_BACKUP_CONFIG:-/run/kontext-backup-config}"
rm -rf "$config"
mkdir -m 700 "$config"
trap 'rm -rf "$config"' EXIT
mkdir "$config/deploy"
for file in .env ./*.env Caddyfile livekit.yaml compose.override.yaml; do
  [ ! -f "$file" ] || without_secrets "$file" > "$config/deploy/${file#./}"
done
[ -z "$quadlet_units" ] || copy_without_secrets "$quadlet_units" "$config/quadlet"
if stalwart_config="$(volume_path stalwart-config 2>/dev/null)"; then
  copy_without_secrets "$stalwart_config" "$config/stalwart-config"
fi
restic backup --tag config --host "$KONTEXT_DOMAIN" "$config"
rm -rf "$config"
trap - EXIT

# Alles aus den letzten 15 Tagen behalten (einen Tag mehr als Object Lock: restic zählt ab dem Start
# eines Snapshots, die Sperre ab dem Upload am Ende), danach 8 Wochen und 12 Monate. --keep-within statt
# --keep-daily: Sonst entfernt forget an einem Tag mit mehreren Läufen („Jetzt sichern“, Updates)
# die zusätzlichen Snapshots, während Object Lock (14 Tage) sie noch hält, und restic wiederholt
# das Löschen minutenlang. Ohne --prune: forget löscht so nur Snapshot-Dateien, deren Sperre
# abgelaufen ist. Scheitert das Aufräumen, wird das gemeldet, und die Prüfung darunter läuft trotzdem
# (set -e würde das Skript sonst vorher beenden).
tidied=ok
for tag in stalwart kontext schreibzeug config; do
  restic forget --tag "$tag" --keep-within 15d --keep-weekly 8 --keep-monthly 12 || tidied=failed
done

# Die Daten dazu nur sonntags löschen, und ohne Umpacken: Umgepackte Packs in data/ sind neu und
# damit gesperrt, der nächste Lauf will sie aber oft schon wieder ersetzen. Nur --max-repack-size 0
# verhindert jedes Umpacken: decidePackAction in restic (internal/repository/prune.go, v0.20.0)
# prüft reachedRepackSize vor allem anderen. --max-unused unlimited reicht nicht, es gilt nicht für
# Packs mit Verzeichnissen (Trees) und nicht für kleine Packs. Übrig bleiben ganz unbenutzte Packs;
# die sind älter als die Sperre, außer nach einem abgebrochenen Lauf (lehnt der Speicher das Löschen
# ab, steht das im Log, prune endet trotzdem mit 0). Der Preis: Ein Pack bleibt ganz liegen, bis
# nichts darin mehr gebraucht wird.
if [ "$(date +%u)" = 7 ]; then
  restic prune --max-repack-size 0 || tidied=failed
fi
restic check --read-data-subset 1%

# The repository's size after tidying up, against a limit (BACKUP_WARN_GB, default 8): free tiers
# end at 10 GB (Cloudflare R2, Backblaze B2), and a warning before that leaves time to act.
# Gezählt werden die gespeicherten Dateien in data/: --mode raw-data zählt nur, was ein Snapshot noch
# braucht, nicht den ungenutzten Rest in den Packs. --mode debug (statsDebug in cmd/restic/cmd_stats.go)
# gibt die Größe nur als Text aus („1.045 GiB“); kennt restic den Modus nicht, bleibt raw-data.
stored_size() {
  restic stats --mode debug 2>&1 | sed -n '/^File Type: data/,/^Total Size: /s/^Total Size: //p' |
    LC_ALL=C awk '
      BEGIN { unit["B"] = 1; unit["KiB"] = 1024; unit["MiB"] = 1024 ^ 2; unit["GiB"] = 1024 ^ 3; unit["TiB"] = 1024 ^ 4 }
      $2 in unit { printf "%.0f", $1 * unit[$2] }'
}
needed_size() {
  restic stats --mode raw-data --json | sed -n 's/.*"total_size":\([0-9]*\).*/\1/p'
}
size="$(stored_size)"
[ -n "$size" ] || size="$(needed_size)"
limit_gb="${BACKUP_WARN_GB:-8}"
if [ -n "$size" ]; then
  echo "$(date -Is) backup size: $size bytes"
fi
if [ "${size:-0}" -gt $((limit_gb * 1024 * 1024 * 1024)) ]; then
  echo "$(date -Is) backup: $((size / 1024 / 1024)) MB in the repository, more than ${limit_gb} GB" >&2
fi

if [ "$tidied" = ok ]; then
  echo "$(date -Is) backup ok"
else
  echo "$(date -Is) backup ok, tidying up failed (Object Lock longer than 14 days?)" >&2
fi
