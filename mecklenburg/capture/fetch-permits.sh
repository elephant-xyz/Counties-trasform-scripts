#!/bin/bash
# Resumable: re-run to continue. One layer at a time, one request at a time.
C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; cd "$W"
for s in AccelaAllPermits BuildingPermits_Accela BuildingPermits; do
  node "$C/capture/fetch-layer.mjs" $s/FeatureServer/0 capture/$s || { echo "FETCH_STOPPED $s"; exit 1; }
done
echo FETCH_PERMITS_DONE
