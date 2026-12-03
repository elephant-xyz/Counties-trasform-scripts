#!/usr/bin/env bash
# Show the Clark permits Persist load's status every 2 minutes (read only). You type the soofi-safavi key; never saved.
set -uo pipefail
D=https://soofi-safavi.account.prismteam.ai
ID=$(cat "${1:-$HOME/oracle-runtime/data/publish/clark/persist-load-invocation-269.txt}")
read -r -s -p "soofi-safavi API key: " K; echo
while :; do
  echo "-- $(TZ=America/Los_Angeles date +%H:%M) PT" | tee -a "$HOME/oracle-runtime/logs/clark-persist-load-status.log"
  curl -sS -H "x-api-key: $K" "$D/system/invocations/$ID/status" | jq -c "{status, stopDate: (.stopDate // .finishedAt // null), error: (.error // null), cause: (.cause // null)}" 2>/dev/null | tee -a "$HOME/oracle-runtime/logs/clark-persist-load-status.log"
  sleep 300
done
