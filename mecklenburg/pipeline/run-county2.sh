#!/bin/bash
# County group, after the shard ZIP builds: one `elephant-cli hash --linked` (pinned native build) over all
# property ZIPs -> validate CAR -> identity check -> export tables. Resumable by work/county/.done-* markers.
set -uo pipefail
C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; V2="${ELEPHANT_CLI:-elephant-cli}"; D="$W/work/county"; G=mecklenburg-county; GC=bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq
cd "$D"; step() { echo "$(date -u +%FT%TZ) STEP $1"; }
if [ ! -f .done-gather ]; then step gather; mkdir -p properties; for s in z/s*; do find "$s" -name '*.zip' -exec mv {} properties/ \; ; done
  n=$(ls properties | wc -l | tr -d ' '); [ "$n" = "429928" ] || { echo "FAILED gather: $n zips"; exit 1; }
  cat z/s*.expected.tsv > expected.tsv; [ "$(wc -l < expected.tsv | tr -d " ")" = "429928" ] || { echo "FAILED expected.tsv"; exit 1; }; touch .done-gather; fi
if [ ! -f .done-hash ]; then step hash; rm -rf hashed hash.csv $G.car
  "$V2" hash properties --linked --output-zip hashed --output-csv hash.csv --output-car $G.car > hash.log 2>&1 || { echo "FAILED hash"; tail -5 hash.log; exit 1; }
  grep "CAR written" hash.log | tee car-written.txt; grep "Properties processed" hash.log; touch .done-hash; fi
ROOT=$(sed -E 's/.*root ([a-z0-9]+)\).*/\1/' car-written.txt)
if [ ! -f .done-validate ]; then step validate-car
  "$V2" validate $G.car --output-csv car-errors.csv > validate-car.log 2>&1 || { echo "FAILED validate-car"; tail -15 validate-car.log; exit 1; }
  grep -E "Blocks|Properties|errors|passed" validate-car.log; touch .done-validate; fi
if [ ! -f .done-ids ]; then step check-ids
  node --max-old-space-size=24000 "$C/pipeline/check-ids.mjs" $G.car expected.tsv $GC "$ROOT" 40000000 | tee check-ids.json
  grep -q '"property_id_mismatch":\[\],"untouched_roots_identical":[0-9]*,"untouched_roots_changed":\[\]' check-ids.json || { echo "FAILED check-ids"; exit 1; }
  touch .done-ids; fi
echo "$(date -u +%FT%TZ) COUNTY_CAR_VALIDATED root=$ROOT"
