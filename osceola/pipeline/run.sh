#!/usr/bin/env bash
# Osceola County, FL - county data group: seed -> prepare -> transform -> validate -> hash -> CAR -> tables.
# Usage: OSCEOLA_WORK_DIR=<dir> COUNTY_SCRIPTS_DIR=<checkout of elephant-xyz/county-scripts> \
#        ELEPHANT_CLI=<path to elephant-cli 2> pipeline/run.sh <parcel-id> [...]
# The prepare step (seed builder + flow) lives in county-scripts: osceola-fl/prepare/.
# Needs Node 22+ (for county-scripts osceola-fl/prepare/build-seed.js) and Elephant CLI 2 (build 94db3af or newer, packed hash).
# Upload and the Atlas page are separate steps (see README): this script publishes nothing.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
W="${OSCEOLA_WORK_DIR:?set OSCEOLA_WORK_DIR}"; P="${COUNTY_SCRIPTS_DIR:?set COUNTY_SCRIPTS_DIR}/osceola-fl/prepare"; E="${ELEPHANT_CLI:-elephant-cli}"
[ $# -gt 0 ] || { echo "usage: pipeline/run.sh <parcel-id> ..."; exit 2; }
mkdir -p "$W/p" "$W/county-outputs"

node "$P/build-seed.js" "$@" > "$W/seed.csv"
( cd "$HERE/scripts" && rm -f "$W/scripts.zip" && zip -qj "$W/scripts.zip" \
    ownerMapping.js structureMapping.js layoutMapping.js utilityMapping.js data_extractor.js address-repair.js )

for id in "$@"; do
  d="$W/p/$id"; rm -rf "$d"; mkdir -p "$d/flat"
  { head -1 "$W/seed.csv"; grep "^$id," "$W/seed.csv"; } > "$d/seed.csv"
  ( cd "$d" && zip -qj seed-in.zip seed.csv )
  "$E" transform --input-zip "$d/seed-in.zip" --output-zip "$d/seed.zip"            # Seed records
  unzip -q "$d/seed.zip" -d "$d/flat" && ( cd "$d/flat/data" && zip -q ../../seed-flat.zip ./*.json )
  "$E" prepare "$d/seed-flat.zip" --output-zip "$d/prepared.zip" \
    --multi-request-flow-file "$P/flow.json"                             # 8 GETs, one at a time
  "$E" transform --input-zip "$d/prepared.zip" --scripts-zip "$W/scripts.zip" \
    --output-zip "$W/county-outputs/$id.zip" --embed-captures                      # County group
  sleep 1
done

cd "$W"
"$E" validate county-outputs --output-csv osceola-county-errors.csv
"$E" hash county-outputs --output-zip osceola-county-hashed --output-csv osceola-county-hash.csv --output-car osceola-county.car
"$E" validate osceola-county.car --output-csv osceola-county-car-errors.csv
"$E" export-tables osceola-county.car --output osceola-county-tables --output-json osceola-county-tables-export.json \
  ${ATLAS_PAGE:+--atlas-page "$ATLAS_PAGE" --county osceola --state FL --fips 12097}
