#!/bin/bash
C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; cd "$W"
until grep -q "MISSING_DONE" logs/fetch-missing.log; do sleep 15; done
rm -rf work/pi; mkdir -p work/pi
exec "$C/pipeline/run-pi.sh"
