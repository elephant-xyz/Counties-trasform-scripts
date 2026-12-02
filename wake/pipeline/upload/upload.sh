#!/bin/bash
# Stage 2 uploads, one at a time, each read back by the CLI. Keys come from .env.filebase and are never printed.
set -uo pipefail
V=${ELEPHANT_CLI:-elephant-cli}
W=${WAKE_WORK_DIR}
OUT=$W/upload
mkdir -p "$OUT"
set -a; . "${FILEBASE_ENV_FILE}"; set +a
run() { # name input
  echo "== $1 start $(date -u +%FT%TZ)"
  "$V" upload "$2" --api https://rpc.filebase.io --timeout 1800 --output-json "$OUT/$1.json" > "$OUT/$1.stdout" 2> "$OUT/$1.stderr"
  rc=$?; echo "== $1 exit $rc $(date -u +%FT%TZ)"
  [ $rc -eq 0 ] || { echo "STOP: $1 failed"; exit 1; }
}
# done (bytes sent, root served; verified by sampling) run permits-car    "$W/track-b/work/full/wake-property_improvement.car"
run permits-tables "$W/track-b/work/full/tables"
run county-car     "$W/track-a/out3/wake-county.car"
run county-tables  "$W/track-a/out3/wake-county-tables"
echo "== all done $(date -u +%FT%TZ)"
