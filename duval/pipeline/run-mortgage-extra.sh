#!/bin/bash
# Second enrichment track for a full-history Duval mortgage run: extra clerk sessions on the
# oldest years while run-mortgage-full.sh works down from the newest. The two never share a
# year: a year the main driver has started (run-full.log "enrich <year> pass") ends this track.
# Used for the 12-session ladder step (8 main + 4 here). On HTTP 403/429 this track stops for
# good (exit 3) and leaves the main driver alone; take it as a failed step.
#
# Usage: run-mortgage-extra.sh <job dir> <year> [<year> ...]   (e.g. 1998 1997 ... 1987)
#   env: WORKERS (default 4), DELAY_MS (1600), NODE (node)
set -uo pipefail
JOB=${1:?job dir}; shift
WORKERS=${WORKERS:-4}
DELAY_MS=${DELAY_MS:-1600}
NODE=${NODE:-node}
HERE=$(cd "$(dirname "$0")/../mortgage" && pwd)
say() { echo "$(date -u +%FT%TZ) $*" | tee -a "$JOB/run-extra.log"; }

say "extra track start: years $*, workers $WORKERS, delay $DELAY_MS ms"
for y in "$@"; do
  [ -f "$JOB/years/$y.ready.json" ] || { say "year $y not indexed; stopping"; exit 4; }
  grep -q "enrich $y pass" "$JOB/run-full.log" 2>/dev/null && { say "main driver has reached $y; stopping"; exit 0; }
  for pass in 1 2; do
    crashes=0
    while :; do
      say "enrich $y pass $pass, $WORKERS workers"
      "$NODE" "$HERE/enrich-index.mjs" --run "$JOB" --year "$y" --workers "$WORKERS" --delay-ms "$DELAY_MS" >> "$JOB/enrich-extra.out" 2>&1
      rc=$?
      [ $rc = 0 ] && break
      [ $rc = 3 ] && { say "clerk refused (403/429) in $y; extra track stopped"; exit 3; }
      crashes=$(( crashes + 1 ))
      [ $crashes -ge 3 ] && { say "enrich $y exited $rc three times; stopping"; exit 6; }
      say "enrich $y exited $rc; retrying in 300 s"; sleep 300
    done
  done
  say "year $y enriched: $(tr -d '\n ' < "$JOB/enrich/year-$y.summary.json" | cut -c1-220)"
done
say "extra track complete"
