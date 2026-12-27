#!/bin/sh
# Proves every day that the backups can be restored, for the backup-check service in docker-compose.prod.yml.
#
# The "backup" and "attachments-backup" services beside it write files; neither would notice files that stopped
# coming, were cut short, or do not load. So this takes the newest of each and:
#
#   1. refuses one older than MAX_AGE_HOURS;
#   2. restores the dump into a PostgreSQL of its own, inside this container, and looks for the platform in it;
#   3. reads the attachments archive to its end;
#   4. copies both off this server, because a backup on the server it protects goes when the server does: to a NAS
#      over SMB with BACKUP_NAS_SHARE set, and to a folder (another disk, a synced folder) with BACKUP_COPY_DIR set.
#
# The NAS is spoken to directly rather than mounted: a mount that is gone looks like an empty folder on this very
# disk, and the copies would land there without a word. This way a NAS that does not answer is a failed check.
#
# It never connects to the live database: it has no address or password for it. The result is written to
# backups/last-check.txt; a failure also goes to ALERT_WEBHOOK_URL, the chat the backend and the watchdog use.
# Tests: scripts/verify-backup.test.sh.
set -u

BACKUPS="${BACKUPS:-/backups}"
COPY="${COPY:-/copy}"
MAX_AGE_HOURS="${MAX_AGE_HOURS:-26}"
COPY_KEEP_DAYS="${COPY_KEEP_DAYS:-30}"
SERVER="${SERVER_NAME:-productivity-platform}"
# The dump names the role that owns its tables, so the scratch server needs a role of that name.
DB_USER="${POSTGRES_USER:-postgres}"

scratch=""

report() {
  echo "$(date -u '+%Y-%m-%dT%H:%M:%SZ') $1" | tee "$BACKUPS/last-check.txt"
}

as_postgres() {
  su postgres -s /bin/sh -c "$1"
}

stop_scratch() {
  [ -z "$scratch" ] && return 0
  as_postgres "pg_ctl -D '$scratch/data' -m immediate -w stop" >/dev/null 2>&1
  rm -rf "$scratch"
  scratch=""
}
trap stop_scratch EXIT

# The reasons are ours (no quotes or backslashes in them), so they go into the JSON as they are.
fail() {
  report "FAILED: $1"
  if [ -n "${ALERT_WEBHOOK_URL:-}" ]; then
    text="[$SERVER] backup check failed: $1"
    wget -q -T 10 -O /dev/null --header 'Content-Type: application/json' \
      --post-data "{\"text\":\"$text\",\"content\":\"$text\"}" "$ALERT_WEBHOOK_URL" || echo "alert not delivered"
  fi
  exit 1
}

# newest <directory> <name pattern>: the latest real file; the "-latest" links beside the dumps are not files.
newest() {
  find "$1" -maxdepth 1 -type f -name "$2" ! -name '*-latest*' -exec ls -t {} + 2>/dev/null | head -n 1
}

# fresh <file> <what>: there is one, and it is recent.
fresh() {
  [ -n "$1" ] || fail "there is no $2 at all"
  [ -n "$(find "$1" -mmin "-$((MAX_AGE_HOURS * 60))")" ] || fail "the newest $2 is older than $MAX_AGE_HOURS hours ($(basename "$1"))"
}

query() {
  psql -h "$scratch" -U "$DB_USER" -d restore_check -tAc "$1" 2>/dev/null
}

# copy_out <file>: under a temporary name until whole, so a copy cut short never looks like a good one.
copy_out() {
  target="$COPY/$(basename "$1")"
  cp "$1" "$target.part" && mv "$target.part" "$target" || fail "could not copy $(basename "$1") to the second place"
}

# nas <commands>: runs smbclient's commands in the share's folder. SMB 3 with encryption only: the copies hold people's
# data and the network is shared. The password is read from a file, since arguments show in the list of processes.
nas() {
  smbclient "$BACKUP_NAS_SHARE" -A "$scratch/nas-login" -m SMB3 --client-protection=encrypt -D "$NAS_DIR" -c "$1" 2>>"$scratch/nas.err"
}

# nas_out <file>: under a temporary name until whole, then read back and compared.
nas_out() {
  name="$(basename "$1")"
  nas "del \"$name\"" >/dev/null 2>&1
  nas "put \"$1\" \"$name.part\"; rename \"$name.part\" \"$name\"" >/dev/null
  [ "$(nas "get \"$name\" -" | sha256sum)" = "$(sha256sum <"$1")" ] \
    || { cat "$scratch/nas.err"; fail "$name did not reach the NAS whole; see this container's log"; }
}

# nas_prune: removes this script's own copies whose day, written in the name, is past COPY_KEEP_DAYS.
nas_prune() {
  oldest="$(date -d "@$(($(date +%s) - COPY_KEEP_DAYS * 86400))" +%Y%m%d)"
  nas ls | awk '{ print $1 }' | grep -E '^(.+-[0-9]{8}-[0-9]{6}\.sql\.gz|attachments-[0-9]{8}\.tar\.gz)$' | while read -r name; do
    day="$(echo "$name" | grep -oE '[0-9]{8}(-[0-9]{6}\.sql|\.tar)' | cut -c1-8)"
    [ "$day" -lt "$oldest" ] && nas "del \"$name\"" >/dev/null
  done
  return 0
}

dump="$(newest "$BACKUPS/last" '*.sql.gz')"
fresh "$dump" "database dump"
files="$(newest "$BACKUPS/attachments" 'attachments-*.tar.gz')"
fresh "$files" "attachments archive"

gunzip -t "$dump" 2>/dev/null || fail "the database dump is damaged ($(basename "$dump"))"
tar -tzf "$files" >/dev/null 2>&1 || fail "the attachments archive is damaged ($(basename "$files"))"

# A server nobody can reach: no network address, only a socket in its own directory.
scratch="$(mktemp -d)"
chown postgres "$scratch"
as_postgres "initdb -D '$scratch/data' -U '$DB_USER' -A trust -E UTF8 --no-sync" >/dev/null 2>&1 \
  && as_postgres "pg_ctl -D '$scratch/data' -w -l '$scratch/log' -o \"-c listen_addresses='' -k $scratch -c fsync=off\" start" >/dev/null 2>&1 \
  && createdb -h "$scratch" -U "$DB_USER" restore_check \
  || fail "the scratch database did not start"

gunzip -c "$dump" | psql -q -h "$scratch" -U "$DB_USER" -d restore_check -v ON_ERROR_STOP=1 >/dev/null 2>"$scratch/restore.err" \
  || { cat "$scratch/restore.err"; fail "the database dump does not restore ($(basename "$dump")); see this container's log"; }

migrations="$(query 'SELECT count(*) FROM migrations')"
[ "${migrations:-0}" -gt 0 ] || fail "the restored database is not the platform's: it has no migrations"
organizations="$(query 'SELECT count(*) FROM organizations')"
people="$(query 'SELECT count(*) FROM users')"
[ -n "$organizations" ] && [ -n "$people" ] || fail "the restored database lacks its organizations or people"

copied="no second copy (neither BACKUP_NAS_SHARE nor BACKUP_COPY_DIR is set)"
if [ -n "${BACKUP_COPY_DIR:-}" ]; then
  copy_out "$dump"
  copy_out "$files"
  # Only the two kinds of file this script puts there.
  find "$COPY" -maxdepth 1 -type f \( -name '*.sql.gz' -o -name 'attachments-*.tar.gz' \) -mtime "+$COPY_KEEP_DAYS" -delete
  copied="copied to the second place"
fi
if [ -n "${BACKUP_NAS_SHARE:-}" ]; then
  NAS_DIR="${BACKUP_NAS_DIR:-/}"
  (umask 077 && printf 'username=%s\npassword=%s\n' "${BACKUP_NAS_USER:-}" "${BACKUP_NAS_PASSWORD:-}" >"$scratch/nas-login")
  nas ls >/dev/null || { cat "$scratch/nas.err"; fail "the NAS did not let us in ($BACKUP_NAS_SHARE, folder $NAS_DIR); see this container's log"; }
  nas_out "$dump"
  nas_out "$files"
  nas_prune
  copied="copied to the NAS and read back"
fi

report "OK: $(basename "$dump") restored ($organizations organizations, $people people, $migrations migrations); $(basename "$files") reads to its end; $copied"
