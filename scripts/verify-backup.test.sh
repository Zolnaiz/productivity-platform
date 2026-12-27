#!/bin/sh
# Tests scripts/verify-backup.sh on dumps made here, inside a throwaway PostgreSQL container (CI runs it too):
#
#   docker run --rm -v "$PWD/scripts:/scripts:ro" postgres:15-alpine sh /scripts/verify-backup.test.sh
set -eu

work="$(mktemp -d)"
chown postgres "$work"
export BACKUPS="$work/backups" COPY="$work/copy" POSTGRES_USER=platform
mkdir -p "$BACKUPS/last" "$BACKUPS/attachments" "$COPY"

su postgres -c "initdb -D $work/data -U platform -A trust --no-sync && pg_ctl -D $work/data -w -l $work/log -o \"-c listen_addresses='' -k $work\" start" >/dev/null
sql() { psql -q -h "$work" -U platform -d "$1" -c "$2"; }
createdb -h "$work" -U platform live
createdb -h "$work" -U platform empty
sql live "CREATE EXTENSION \"uuid-ossp\"; CREATE TABLE migrations (id int); CREATE TABLE organizations (id int); CREATE TABLE users (id int);
  INSERT INTO migrations VALUES (1); INSERT INTO organizations VALUES (1), (2); INSERT INTO users VALUES (1), (2), (3);"

dump="$BACKUPS/last/live-20260101-000000.sql.gz"
files="$BACKUPS/attachments/attachments-20260101.tar.gz"
# A good pair of backups, which each case then spoils in one way.
good() {
  pg_dump -h "$work" -U platform "${1:-live}" | gzip > "$dump"
  echo photo > "$work/photo.jpg"
  tar -czf "$files" -C "$work" photo.jpg
}

failures=0
# expect <case> <exit status> <words in last-check.txt>
expect() {
  status=0
  sh /scripts/verify-backup.sh >"$work/out" 2>&1 || status=$?
  if [ "$status" -eq "$2" ] && grep -q "$3" "$BACKUPS/last-check.txt"; then
    echo "ok    $1"
  else
    echo "FAIL  $1 (exit $status)"; cat "$work/out"; failures=$((failures + 1))
  fi
}

good; expect "a good backup restores, and is counted" 0 "OK: .*2 organizations, 3 people.*no second copy"
[ -z "$(ls "$COPY")" ] || { echo "FAIL  copied without being asked to"; failures=$((failures + 1)); }

touch -d '2020-01-01 00:00' "$COPY/live-old.sql.gz" "$COPY/somebody-elses.txt"
export BACKUP_COPY_DIR=/somewhere
expect "a second copy is made when a place is given" 0 "copied to the second place"
[ "$(ls "$COPY" | tr '\n' ' ')" = "attachments-20260101.tar.gz live-20260101-000000.sql.gz somebody-elses.txt " ] \
  && cmp -s "$dump" "$COPY/live-20260101-000000.sql.gz" && echo "ok    only its own old copies are removed" \
  || { echo "FAIL  second place holds: $(ls "$COPY")"; failures=$((failures + 1)); }
COPY="$work/not-there" expect "a second place that is gone" 1 "could not copy"
unset BACKUP_COPY_DIR

touch -d '2020-01-01 00:00' "$dump"; expect "dumps that stopped coming" 1 "newest database dump is older"
good; touch -d '2020-01-01 00:00' "$files"; expect "attachments that stopped coming" 1 "newest attachments archive is older"
good; head -c 300 "$dump" > "$dump.cut"; mv "$dump.cut" "$dump"; expect "a dump cut short" 1 "dump is damaged"
good; head -c 40 "$files" > "$files.cut"; mv "$files.cut" "$files"; expect "an archive cut short" 1 "archive is damaged"
good; echo "SELECT nothing FROM nowhere;" | gzip > "$dump"; expect "a dump that does not load" 1 "does not restore"
good empty; expect "a dump of the wrong database" 1 "no migrations"
good; rm "$dump"; expect "no dump at all" 1 "no database dump at all"

su postgres -c "pg_ctl -D $work/data -m immediate stop" >/dev/null
[ "$failures" -eq 0 ] && echo "all passed" || { echo "$failures failed"; exit 1; }
