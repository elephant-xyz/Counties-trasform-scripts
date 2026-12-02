#!/bin/bash
HERE=$(cd "$(dirname "$0")/.." && pwd)  # the duval/ folder of this repo
# Local rebuild of the Duval county group. No upload, no push, no PR, no DB write.
set -euo pipefail
W=${DUVAL_WORK_DIR:?set DUVAL_WORK_DIR}; O=$W/county-rebuild/full
JS=$W/tools/node_modules/.bin/elephant-cli; C2=$W/tools/cli2/elephant-cli
export ELEPHANT_SCHEMA_CACHE_DIR=$W/tools/cli2/schema-cache NODE_OPTIONS="--max-old-space-size=65536"
step() { echo "=== $(date -u +%FT%TZ) $*"; }
mkdir -p $O $W/county-rebuild/atlas-scratch/counties/FL
step rebuild; python3 $HERE/transform/rebuild_county.py $O/convert
step "validate dir (native)"; $C2 validate $O/convert/properties --output-csv $O/duval-county-errors.csv 2>&1 | tail -3
step "hash (native)"; $C2 hash $O/convert/properties --output-zip $O/duval-county-hashed --output-csv $O/duval-county-hash.csv --output-car $O/duval-county.car 2>&1 | tail -3 | cut -c1-400
step "validate CAR (native)"; $C2 validate $O/duval-county.car --output-csv $O/duval-county-car-errors.csv 2>&1 | tail -11
step "validate CAR (JS main)"; $JS validate $O/duval-county.car --output-csv $O/duval-county-car-errors-js.csv 2>&1 | grep -v "unknown format" | tail -13
step "export-tables (JS main) to scratch atlas page"
git -C $W/atlas show origin/main:counties/FL/duval.json > $W/county-rebuild/atlas-scratch/counties/FL/duval.json
$JS export-tables $O/duval-county.car --output $O/duval-county-tables --part-size 1g --output-json $O/duval-county-tables-export.json --atlas-page $W/county-rebuild/atlas-scratch/counties/FL/duval.json --county duval --state FL --fips 12031 2>&1 | grep -v "unknown format" | tail -4
step "COUNTY PIPELINE DONE"
