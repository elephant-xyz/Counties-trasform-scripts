#!/bin/bash
# Stop a full-history Duval mortgage run after a given year (the oldest year in scope).
#  - When the main driver starts <year>, stop the extra track (run-mortgage-extra.sh), so the
#    two never work on the same year.
#  - When the main driver logs "year <year> enriched", stop the driver before it goes older.
# Each stop kills the script first (so it cannot start another step), then its enrich process.
# enrich-index.mjs writes atomically, so a stopped step leaves no partial file.
# Usage: stop-after-year.sh <job dir> <year>
JOB=${1:?job dir}; LAST=${2:?year}
say() { echo "$(date -u +%FT%TZ) $*" | tee -a "$JOB/run-full.log"; }
stop_tree() { # $1 = script name; stop the bash running it first (no next step), then its children
  for pid in $(pgrep -f "^/bin/bash .*pipeline/$1"); do
    kids=$(pgrep -P "$pid"); grand=$(for k in $kids; do pgrep -P "$k"; done)
    kill "$pid" 2>/dev/null
    for k in $kids $grand; do kill "$k" 2>/dev/null; done
  done
}
say "stop-after-year armed: last year $LAST"
extra_done=0
while :; do
  if [ $extra_done = 0 ] && grep -q "enrich $LAST pass 1" "$JOB/run-full.log"; then
    pgrep -f run-mortgage-extra.sh >/dev/null && { stop_tree run-mortgage-extra.sh; say "main driver reached $LAST: extra track stopped"; }
    extra_done=1
  fi
  if grep -q "year $LAST enriched" "$JOB/run-full.log"; then
    stop_tree run-mortgage-full.sh
    say "year $LAST enriched: main driver stopped (scope ends at $LAST)"
    exit 0
  fi
  sleep 20
done
