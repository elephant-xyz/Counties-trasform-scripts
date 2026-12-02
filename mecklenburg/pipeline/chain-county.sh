#!/bin/bash
# County group runs behind permits: starts when the permits pipeline has finished its hash step.
C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; cd "$W"
until [ -f work/pi/.done-hash ] || grep -q FAILED logs/run-pi.log; do sleep 30; done
exec "$C/pipeline/run-county.sh"
