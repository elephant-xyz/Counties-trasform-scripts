#!/bin/bash
# Wait until free disk >= 77 GB (72 GB floor + 5 GB work), then run the full conversion with the disk guard.
HERE="$(cd "$(dirname "$0")" && pwd)"
R="${GWINNETT_REPAIR_DIR:?}/gwinnett-ga-permits-v2"
until [ "$(df -g "$GWINNETT_REPAIR_DIR" | awk 'NR==2{print $4}')" -ge 77 ]; do sleep 60; done
echo "$(date -u +%FT%TZ) starting full, free=$(df -g "$GWINNETT_REPAIR_DIR" | awk 'NR==2{print $4}')G"
PERMITS_MIN_FREE_GB=72 node "$HERE/../repair-job/repair/permits/run-convert.mjs" gwinnett-ga-permits-v2 --full > $R/convert-full.log 2>&1 &
sleep 5
MIN_GB=72 bash "$HERE/disk-guard-v2.sh" > $R/disk-guard.log 2>&1 &
wait
echo "$(date -u +%FT%TZ) full finished"; tail -2 $R/convert-full.log
