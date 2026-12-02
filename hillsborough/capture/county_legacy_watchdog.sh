#!/bin/sh
# Keeps the County legacy page fetch running until every list is done: restarts a worker that stopped before its
# list was finished (crash, reboot of the shell, network), then refetches permits that errored on their own
# (permit_500.txt) and pages saved during the 2026-11-29 outage (permit_errors/). Checks every 10 minutes.
# Usage: caffeinate -i sh capture/county_legacy_watchdog.sh <work dir>
P=$(cd "$(dirname "$0")" && pwd)/county_legacy_pages.py
cd "$1"; D=raw/county_legacy
log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >> $D/watchdog.log; }
run() {  # list k n tag
  pgrep -f "$P $PWD $1 $2 $3" >/dev/null && return 0
  grep -q DONE "$D/permit.$4.$2.log" 2>/dev/null && [ "$(tail -1 $D/permit.$4.$2.log | grep -c DONE)" = 1 ] && return 1
  nohup python3 $P $PWD $1 $2 $3 >/dev/null 2>&1 & log "started $4 worker $2"; return 0
}
while :; do
  busy=0
  run $D/missing_permits.txt 0 2 missing_permits && busy=1
  run $D/missing_permits.txt 1 2 missing_permits && busy=1
  run $D/extra_permits.txt 0 1 extra_permits && busy=1
  if [ $busy = 0 ]; then
    ls $D/permit_errors/*.html.gz 2>/dev/null | sed -E 's#.*/##; s#\.html\.gz##' > $D/retry.txt
    [ -f $D/permit_500.txt ] && sort -u $D/permit_500.txt >> $D/retry.txt
    : > $D/permit_500.txt
    log "main lists done; retrying $(wc -l < $D/retry.txt) errored permits"
    python3 $P $PWD $D/retry.txt 0 1
    log "ALL DONE"; exit 0
  fi
  sleep 600
done
