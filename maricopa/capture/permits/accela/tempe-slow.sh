#!/bin/zsh
# Tempe ePermits (epermits.tempe.gov, self-hosted Accela ACA) 2000-2018 slow harvest, Oracle runtime
# (moved from county-repair-job 2026-12-01; user decision 2026-11-30 "run tempe slow").
# One process, one request at a time. The gap starts at 120 s: the county-repair-job run had doubled its 60 s gap
# to 120 s after a 429, so the Oracle run never goes faster than the old one did when it stopped.
# Resumes from window receipts (fetch-aca-slow.mjs skips windows with a receipt).
# Exit 3 (challenge/CAPTCHA/login) or 4 (three 429s in a row): stops for good.
# Any other error: wait 30 min, run again (max 20 times). Stop by hand: kill $(cat $DATA_DIR/logs/maricopa-az/tempe-slow.pid) and the node child.
#   nohup zsh capture/permits/accela/tempe-slow.sh >> $DATA_DIR/logs/maricopa-az/tempe-slow.log 2>&1 &
H=${0:A:h}
DATA_DIR=${DATA_DIR:?set DATA_DIR}
V5=$DATA_DIR/artifacts/permits/maricopa-az/v5
cd $V5 || exit 2; echo $$ > $DATA_DIR/logs/maricopa-az/tempe-slow.pid
log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) [tempe-slow] $*"; }
for (( n = 1; n <= 20; n++ )); do
  log "run $n start (oracle runtime $V5)"
  node $H/fetch-aca-slow.mjs https://epermits.tempe.gov/CitizenAccess Building $V5/source/tempe-epermits/aca grid 2000-01-01 2018-12-31 --window month --newest-first --delay-ms 120000
  rc=$?
  (( rc == 0 )) && { log "finished all windows"; exit 0; }
  (( rc == 3 )) && { log "stopped on a challenge / CAPTCHA / login page: not restarting"; exit 3; }
  (( rc == 4 )) && { log "stopped after three 429s in a row: not restarting (see source/tempe-epermits/aca/STOPPED-429.txt)"; exit 4; }
  log "exit $rc (portal or network error); waiting 30 min before run $(( n + 1 ))"; sleep 1800
done
log "gave up after 20 runs"
