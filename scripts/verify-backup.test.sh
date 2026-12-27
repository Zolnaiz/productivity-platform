#!/bin/sh
# Tests scripts/verify-backup.sh on dumps made here, inside a throwaway PostgreSQL container (CI runs it too):
#
#   docker build -t backup-check -f scripts/backup-check.Dockerfile scripts
#   docker run --rm -v "$PWD/scripts:/scripts:ro" backup-check sh /scripts/verify-backup.test.sh
#
# The NAS is a Samba server in the same container, so it needs the internet once, to install that.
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

# Today's, as the services beside it name them: the NAS copies are aged by the day in the name.
today="$(date +%Y%m%d)"
dump="$BACKUPS/last/live-$today-000000.sql.gz"
files="$BACKUPS/attachments/attachments-$today.tar.gz"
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
[ "$(ls "$COPY" | tr '\n' ' ')" = "attachments-$today.tar.gz live-$today-000000.sql.gz somebody-elses.txt " ] \
  && cmp -s "$dump" "$COPY/live-$today-000000.sql.gz" && echo "ok    only its own old copies are removed" \
  || { echo "FAIL  second place holds: $(ls "$COPY")"; failures=$((failures + 1)); }
COPY="$work/not-there" expect "a second place that is gone" 1 "could not copy"
unset BACKUP_COPY_DIR

# A NAS as an office has it: one shared folder, one account, SMB 3.
apk add --no-cache samba-server samba-common-tools >/dev/null
mkdir -p "$work/nas/platform" /run/samba
adduser -D -H nasuser && chown -R nasuser "$work/nas" && chmod 755 "$work"
printf '[global]\nserver min protocol = SMB3\nlog file = /dev/null\nsmb ports = 445\n[backup]\npath = %s\nread only = no\nvalid users = nasuser\n' "$work/nas" >/etc/samba/smb.conf
printf 'p4ss word\np4ss word\n' | smbpasswd -s -a nasuser >/dev/null
smbd -D
for _ in 1 2 3 4 5 6 7 8 9 10; do nc -z 127.0.0.1 445 && break; sleep 1; done

nas_dir="$work/nas/platform"
export BACKUP_NAS_SHARE=//127.0.0.1/backup BACKUP_NAS_DIR=/platform BACKUP_NAS_USER=nasuser BACKUP_NAS_PASSWORD='p4ss word'
touch "$nas_dir/live-20200101-000000.sql.gz" "$nas_dir/attachments-20200101.tar.gz" "$nas_dir/report-2020.sql.gz"
good; expect "a copy goes to the NAS and is read back" 0 "copied to the NAS"
expect "the same day's copy is replaced" 0 "copied to the NAS"
[ "$(ls "$nas_dir" | tr '\n' ' ')" = "attachments-$today.tar.gz live-$today-000000.sql.gz report-2020.sql.gz " ] \
  && cmp -s "$dump" "$nas_dir/$(basename "$dump")" && echo "ok    only its own old copies are removed from the NAS" \
  || { echo "FAIL  the NAS holds: $(ls "$nas_dir")"; failures=$((failures + 1)); }
grep -q "p4ss" "$work/out" && { echo "FAIL  the password is in the log"; failures=$((failures + 1)); }
BACKUP_NAS_PASSWORD=wrong expect "a wrong NAS password" 1 "NAS did not let us in"
BACKUP_NAS_DIR=/nowhere expect "a NAS folder that is not there" 1 "NAS did not let us in"
chmod 555 "$nas_dir" && rm -f "$nas_dir"/live-* && expect "a NAS folder that cannot be written" 1 "did not reach the NAS"
chmod 755 "$nas_dir"; pkill smbd; expect "a NAS that is off" 1 "NAS did not let us in"
unset BACKUP_NAS_SHARE

touch -d '2020-01-01 00:00' "$dump"; expect "dumps that stopped coming" 1 "newest database dump is older"
good; touch -d '2020-01-01 00:00' "$files"; expect "attachments that stopped coming" 1 "newest attachments archive is older"
good; head -c 300 "$dump" > "$dump.cut"; mv "$dump.cut" "$dump"; expect "a dump cut short" 1 "dump is damaged"
good; head -c 40 "$files" > "$files.cut"; mv "$files.cut" "$files"; expect "an archive cut short" 1 "archive is damaged"
good; echo "SELECT nothing FROM nowhere;" | gzip > "$dump"; expect "a dump that does not load" 1 "does not restore"
good empty; expect "a dump of the wrong database" 1 "no migrations"
good; rm "$dump"; expect "no dump at all" 1 "no database dump at all"

su postgres -c "pg_ctl -D $work/data -m immediate stop" >/dev/null
[ "$failures" -eq 0 ] && echo "all passed" || { echo "$failures failed"; exit 1; }
