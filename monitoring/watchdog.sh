#!/bin/sh
# Says when the backend stops answering (STATUS P1-13): the half of alerting the backend cannot do for itself.
#
# The backend reports its own errors and crashes (backend/src/shared/alerts). A backend that hangs, cannot reach
# its database (/api/health answers 503 then) or never comes back after a restart says nothing, so this checks
# /api/health from outside it, every INTERVAL seconds:
#
#   FAILURES checks in a row fail    one "down" message, then quiet while it stays down
#   it answers again                 one "back" message with how long it was down
#
# Messages go to ALERT_WEBHOOK_URL (the same chat webhook the backend uses: Telegram sendMessage, Slack, Discord,
# Mattermost read the `text` or `content` field). Empty: they are only written to this container's log.
#
# It runs beside the backend, so it cannot report the whole machine being off or asleep; that needs a watcher
# elsewhere (an uptime service polling the public address).

URL="${WATCH_URL:-http://backend:3000/api/health}"
INTERVAL="${INTERVAL:-60}"
FAILURES="${FAILURES:-3}"
SERVER="${SERVER_NAME:-productivity-platform}"

say() {
  echo "$(date -u '+%Y-%m-%dT%H:%M:%SZ') $1"
  [ -z "$ALERT_WEBHOOK_URL" ] && return 0
  # The text is ours (no quotes or backslashes in it), so it goes into the JSON as it is.
  wget -q -T 10 -O /dev/null --header 'Content-Type: application/json' \
    --post-data "{\"text\":\"$1\",\"content\":\"$1\"}" "$ALERT_WEBHOOK_URL" \
    || echo "$(date -u '+%Y-%m-%dT%H:%M:%SZ') alert not delivered"
}

# The backend's own start (migrations, first connections) is not an outage.
sleep "${START_GRACE:-120}"
echo "watching $URL every ${INTERVAL}s; down after $FAILURES failed checks"

failed=0
down_since=""
while true; do
  if wget -q -T 10 -O /dev/null "$URL" 2>/dev/null; then
    if [ -n "$down_since" ]; then
      minutes=$(( ($(date +%s) - down_since) / 60 ))
      say "[$SERVER] backend is answering again after about $minutes min"
      down_since=""
    fi
    failed=0
  else
    failed=$((failed + 1))
    if [ "$failed" -eq "$FAILURES" ]; then
      down_since=$(( $(date +%s) - FAILURES * INTERVAL ))
      say "[$SERVER] backend is not answering: $FAILURES health checks in a row failed ($URL)"
    fi
  fi
  sleep "$INTERVAL"
done
