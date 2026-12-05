#!/bin/bash
# Full-history Duval mortgage closing harvest (mortgage-index-harvest steps 1-2, metadata half):
#   1. harvest-closings.mjs: every mortgage and deed grid row, month windows, newest year first
#   2. enrich-index.mjs --year Y: clerk detail pages for each mortgage of year Y and the documents
#      sharing its TransactionId, staged as index.json; started for a year as soon as the harvest
#      marks it ready (years/<Y>.ready.json), newest first; a second pass per year retries what
#      failed transiently.
# Pacing: each clerk session waits --delay-ms between requests. WORKERS sessions run at once
# (ladder 2026-12-03: 1 -> 2,258/h, 4 -> 8,892/h, 8 -> 17,951/h, 0 errors). On HTTP 403/429 a step
# exits 3: wait PAUSE seconds, halve the workers, resume; stop when one worker is refused.
# Nothing here writes S3 or publishes; store, transform and publication are separate steps.
#
# Usage: run-mortgage-full.sh <job dir> [from YYYYMMDD] [to YYYYMMDD]
#   env: WORKERS (default 8), DELAY_MS (1600), PAUSE (1800), NODE (node)
set -uo pipefail
JOB=${1:?job dir}
FROM=${2:-19870101}
TO=${3:-$(date -v-1d +%Y%m%d 2>/dev/null || date -d yesterday +%Y%m%d)}
WORKERS=${WORKERS:-8}
DELAY_MS=${DELAY_MS:-1600}
PAUSE=${PAUSE:-1800}
NODE=${NODE:-node}
HERE=$(cd "$(dirname "$0")/../mortgage" && pwd)
mkdir -p "$JOB"
say() { echo "$(date -u +%FT%TZ) $*" | tee -a "$JOB/run-full.log"; }

# 1. Harvest in the background; restart after a pause when it stops early.
(
  for attempt in 1 2 3 4 5 6; do
    "$NODE" "$HERE/harvest-closings.mjs" --from "$FROM" --to "$TO" --window month --out "$JOB" --delay-ms "$DELAY_MS" >> "$JOB/harvest.out" 2>&1
    rc=$?
    [ $rc = 0 ] && grep -q '"complete": true' "$JOB/manifest.json" 2>/dev/null && { say "harvest complete"; exit 0; }
    say "harvest exited $rc (attempt $attempt); resuming in $PAUSE s"; sleep "$PAUSE"
  done
  say "harvest gave up after 6 attempts"
) &
HARVEST=$!
say "run start: $FROM..$TO, workers $WORKERS, delay $DELAY_MS ms, harvest pid $HARVEST"

# 2. Enrich year by year, newest first, as each year's windows are ready.
for (( y=${TO:0:4}; y>=${FROM:0:4}; y-- )); do
  while [ ! -f "$JOB/years/$y.ready.json" ]; do
    kill -0 $HARVEST 2>/dev/null || { say "harvest ended without year $y; stopping"; exit 4; }
    sleep 120
  done
  for pass in 1 2; do
    crashes=0
    while :; do
      say "enrich $y pass $pass, $WORKERS workers"
      "$NODE" "$HERE/enrich-index.mjs" --run "$JOB" --year "$y" --workers "$WORKERS" --delay-ms "$DELAY_MS" >> "$JOB/enrich.out" 2>&1
      rc=$?
      [ $rc = 0 ] && break
      if [ $rc = 3 ]; then
        [ "$WORKERS" -le 1 ] && { say "refused with one worker in $y; stopping"; exit 5; }
        WORKERS=$(( WORKERS / 2 )); say "clerk refused (403/429); pausing $PAUSE s, then $WORKERS workers"; sleep "$PAUSE"
      else
        crashes=$(( crashes + 1 ))
        [ $crashes -ge 3 ] && { say "enrich $y exited $rc three times; stopping"; exit 6; }
        say "enrich $y exited $rc; retrying in 300 s"; sleep 300
      fi
    done
  done
  say "year $y enriched: $(cat "$JOB/enrich/year-$y.summary.json" | tr -d '\n ' | cut -c1-200)"
done
wait $HARVEST
say "run complete"
