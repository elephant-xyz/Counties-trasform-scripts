#!/bin/bash
# county group (full sales chain): build -> hash (linked) -> validate CAR -> identity check -> export tables.
# Resumable: each finished step leaves work/pi/.done-<step>; delete a marker to redo that step.
# No upload and no Atlas change happen here.
set -uo pipefail
C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; CLI="${ELEPHANT_CLI:-elephant-cli}"; D="$W/work/county"; G=mecklenburg-county
PI=bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq
mkdir -p "$D"; cd "$D"; step() { echo "$(date -u +%FT%TZ) STEP $1"; }
if [ ! -f .done-build ]; then step build
  node --max-old-space-size=24000 "$C/transform/sales-build.mjs" "$W/capture/TaxParcelSales" "$D/properties" > build.json || { echo "FAILED build"; exit 1; }
  [ "$(node -e "console.log(JSON.parse(require('fs').readFileSync('build.json')).skipped_no_base_blocks)")" = "0" ] || { echo "FAILED build: parcels without base blocks (base fetch not complete)"; exit 1; }
  touch .done-build; fi
if [ ! -f .done-hash ]; then step hash; rm -rf hashed hash.csv $G.car
  "$CLI" hash properties --linked --output-zip hashed --output-csv hash.csv --output-car $G.car > hash.log 2>&1 || { echo "FAILED hash"; tail -5 hash.log; exit 1; }
  grep "CAR written" hash.log | tee car-written.txt; touch .done-hash; fi
ROOT=$(sed -E 's/.*root ([a-z0-9]+)\).*/\1/' car-written.txt)
if [ ! -f .done-validate ]; then step validate-car
  "$CLI" validate $G.car --output-csv car-errors.csv > validate-car.log 2>&1 || { echo "FAILED validate-car"; tail -15 validate-car.log; exit 1; }
  grep -E "Blocks|Properties|errors|passed" validate-car.log; touch .done-validate; fi
if [ ! -f .done-ids ]; then step check-ids
  node --max-old-space-size=24000 "$C/pipeline/check-ids.mjs" $G.car expected.tsv $PI "$ROOT" 40000000 | tee check-ids.json
  grep -q '"property_id_mismatch":\[\],"untouched_roots_identical":[0-9]*,"untouched_roots_changed":\[\]' check-ids.json || { echo "FAILED check-ids"; exit 1; }
  touch .done-ids; fi
if [ ! -f .done-export ]; then step export-tables; rm -rf tables
  ATLAS="$W/atlas-county"; [ -d "$ATLAS/.git" ] || git clone -q git@github.com:elephant-xyz/atlas.git "$ATLAS" || { echo "FAILED atlas clone"; exit 1; }
  (cd "$ATLAS" && git checkout -q main && git pull -q && (git checkout -q -b publish/nc-mecklenburg-county 2>/dev/null || git checkout -q publish/nc-mecklenburg-county))
  "$CLI" export-tables $G.car --output tables --output-json tables-export.json --atlas-page "$ATLAS/counties/NC/mecklenburg.json" --county mecklenburg --state NC --fips 37119 > export.log 2>&1 || { echo "FAILED export-tables"; tail -5 export.log; exit 1; }
  grep -E "Tables written|Atlas page" export.log; (cd "$ATLAS" && git status --short && git diff --stat); touch .done-export; fi
echo "$(date -u +%FT%TZ) COUNTY_READY_FOR_UPLOAD root=$ROOT"
