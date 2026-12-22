#!/usr/bin/env bash
# Pinal County, AZ - county data group: seed -> prepare -> transform -> validate -> hash -> CAR -> tables.
# Usage: PINAL_WORK_DIR=<dir> PINAL_SEED=<seed.csv> ELEPHANT_CLI=<elephant-cli 2> pipeline/run.sh
# PINAL_SEED: elephant-cli seed CSV (parcel_id,source_identifier,method,url,multiValueQueryString,address,county,...)
# with each parcel's request to the Assessor page (county-scripts pinal-az/county.js seedRequest) and its
# situs address as the page prints it. A parcel with no situs cannot have a valid Seed (see findings).
# Publishes nothing: upload and the Atlas page follow use-oracle/reference/car-publication.md.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
W="${PINAL_WORK_DIR:?set PINAL_WORK_DIR}"; SEED="${PINAL_SEED:?set PINAL_SEED}"; E="${ELEPHANT_CLI:-elephant-cli}"
mkdir -p "$W/p" "$W/county-outputs"
( cd "$HERE/scripts" && rm -f "$W/scripts.zip" && zip -qj "$W/scripts.zip" \
    ownerMapping.js structureMapping.js layoutMapping.js utilityMapping.js data_extractor.js )
for id in $(tail -n +2 "$SEED" | cut -d, -f1); do
  d="$W/p/$id"; rm -rf "$d"; mkdir -p "$d/flat"
  { head -1 "$SEED"; grep "^$id," "$SEED"; } > "$d/seed.csv"
  ( cd "$d" && zip -qj seed-in.zip seed.csv )
  "$E" transform --input-zip "$d/seed-in.zip" --output-zip "$d/seed.zip"           # Seed records
  unzip -q "$d/seed.zip" -d "$d/flat" && ( cd "$d/flat/data" && zip -q ../../seed-flat.zip ./*.json )
  "$E" prepare "$d/seed-flat.zip" --output-zip "$d/prepared.zip"                   # one GET: the Assessor page
  "$E" transform --input-zip "$d/prepared.zip" --scripts-zip "$W/scripts.zip" \
    --output-zip "$W/county-outputs/$id.zip" --embed-captures                     # County group
  sleep 1
done
cd "$W"
"$E" validate county-outputs --output-csv pinal-county-errors.csv
"$E" hash county-outputs --output-zip pinal-county-hashed --output-csv pinal-county-hash.csv --output-car pinal-county.car
"$E" validate pinal-county.car --output-csv pinal-county-car-errors.csv
"$E" export-tables pinal-county.car --output pinal-county-tables --output-json pinal-county-tables-export.json \
  ${ATLAS_PAGE:+--atlas-page "$ATLAS_PAGE" --county pinal --state AZ --fips 04021}
