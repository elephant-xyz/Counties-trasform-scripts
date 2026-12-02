#!/bin/bash
# County group build: N parallel shard builds, one stored ZIP per property in work/county/z/s<i>/.
C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; cd "$W"; N=${1:-8}
for i in $(seq 0 $((N-1))); do
  ( node --max-old-space-size=6000 "$C/transform/sales-build.mjs" capture/TaxParcelSales work/county/z/s$i --zip --shard $i/$N > work/county/build-$i.json 2> work/county/build-$i.err && echo "$(date -u +%FT%TZ) BUILD_DONE $i" || echo "$(date -u +%FT%TZ) FAILED build $i" ) &
done
wait; echo "$(date -u +%FT%TZ) ALL_BUILDS_FINISHED"
