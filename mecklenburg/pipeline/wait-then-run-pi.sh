#!/bin/bash
# Waits until every parcel that is new to the permits group has its published county blocks, then runs run-pi.sh.
C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; cd "$W"
while :; do
  missing=$(node -e "
const fs=require('fs');const have=new Set(fs.readFileSync('base/county-packs/index.ndjson','utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l).parcel));
console.log(fs.readFileSync('base/permits-need-county-blocks.txt','utf8').split('\n').filter(Boolean).filter(l=>!have.has(l.split(' ')[0])).length)")
  echo "$(date -u +%FT%TZ) permit parcels still without base blocks: $missing"
  [ "$missing" = "0" ] && break
  pgrep -f "fetch-base.mjs" > /dev/null || { echo "BASE_FETCH_NOT_RUNNING"; exit 2; }
  sleep 300
done
exec "$C/pipeline/run-pi.sh"
