#!/bin/bash
# One shard of the county group: build -> hash --linked -> validate the shard CAR. Resumable by markers.
# usage: county-shard-worker.sh <i> <n>
set -uo pipefail
i=$1; n=$2; C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; CLI="${ELEPHANT_CLI:-elephant-cli}"; D="$W/work/county/s$i"; mkdir -p "$D"; cd "$D"
say() { echo "$(date -u +%FT%TZ) shard $i $*"; }
if [ ! -f .done-build ]; then say build
  node --max-old-space-size=6000 "$C/transform/sales-build.mjs" "$W/capture/TaxParcelSales" "$D/properties" --shard $i/$n > build.json || { say "FAILED build"; exit 1; }
  [ "$(node -e "console.log(JSON.parse(require('fs').readFileSync('build.json')).skipped_no_base_blocks)")" = "0" ] || { say "FAILED build: parcels without base blocks"; exit 1; }
  touch .done-build; fi
if [ ! -f .done-hash ]; then say hash; rm -rf hashed hash.csv shard.car
  "$CLI" hash properties --linked --output-zip hashed --output-csv hash.csv --output-car shard.car > hash.log 2>&1 || { say "FAILED hash"; tail -3 hash.log; exit 1; }
  grep "CAR written" hash.log > car-written.txt; touch .done-hash; rm -rf hashed; fi
if [ ! -f .done-validate ]; then say validate
  "$CLI" validate shard.car --output-csv car-errors.csv > validate.log 2>&1 || { say "FAILED validate"; tail -12 validate.log; exit 1; }
  touch .done-validate; fi
say "SHARD_DONE $(cat car-written.txt | sed -E 's/.*\((.*)\)/\1/')"
