#!/usr/bin/env bash
# County group for one ArcGIS-parcel county: seed -> prepare -> transform (--embed-captures) -> validate -> hash -> CAR.
# Usage: _shared/arcgis-parcel/run.sh <county-dir> <seed.csv> <work-dir>   (ELEPHANT_CLI = Elephant CLI 2, default elephant-cli)
# seed.csv: parcel_id,source_identifier,method,url,multiValueQueryString,address,county,county_fips with each parcel's
# request exactly as county-scripts <county>/county.js seedRequest builds it and the site address the layer prints.
# One request at a time, 1.5 s between parcels. Publishes nothing.
set -euo pipefail
# Seed files are not committed (fixtures/seed.csv). Without one, skip cleanly: there is nothing to run.
if [ ! -f "${2:-}" ]; then echo "skip: no seed file at ${2:-<none>} (seeds are not committed; pass your own seed.csv)"; exit 0; fi
C="$(cd "$1" && pwd)"; SEED="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"; W="$3"; E="${ELEPHANT_CLI:-elephant-cli}"
mkdir -p "$W/p" "$W/out"
( cd "$C/scripts" && rm -f "$W/scripts.zip" && zip -qj "$W/scripts.zip" \
    ownerMapping.js structureMapping.js layoutMapping.js utilityMapping.js data_extractor.js address-repair.js )
tail -n +2 "$SEED" | while IFS= read -r line; do
  id="${line%%,*}"; d="$W/p/$(echo "$id" | tr -c 'A-Za-z0-9_\n-' '_')"; rm -rf "$d"; mkdir -p "$d/flat"
  { head -1 "$SEED"; echo "$line"; } > "$d/seed.csv"
  ( cd "$d" && zip -qj seed-in.zip seed.csv )
  "$E" transform --input-zip "$d/seed-in.zip" --output-zip "$d/seed.zip"
  unzip -q "$d/seed.zip" -d "$d/flat" && ( cd "$d/flat/data" && zip -q ../../seed-flat.zip ./*.json )
  FLOW=(); [ -f "$C/prepare/flow.json" ] && FLOW=(--multi-request-flow-file "$C/prepare/flow.json")   # see the county's findings
  "$E" prepare "$d/seed-flat.zip" --output-zip "$d/prepared.zip" ${FLOW[@]+"${FLOW[@]}"}
  "$E" transform --input-zip "$d/prepared.zip" --scripts-zip "$W/scripts.zip" --output-zip "$W/out/$(basename "$d").zip" --embed-captures
  sleep 1.5
done
cd "$W"
"$E" validate out --output-csv errors.csv
"$E" hash out --output-zip hashed --output-csv hash.csv --output-car county.car
"$E" validate county.car --output-csv car-errors.csv
