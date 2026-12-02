#!/bin/bash
HERE=$(cd "$(dirname "$0")/.." && pwd)  # the duval/ folder of this repo
# Full local permits pipeline for Duval FL, Property_Improvement group. Stops at the first failure.
# No upload, no pin, no push, no PR: the last step is export-tables into a LOCAL atlas clone.
set -euo pipefail
W=${DUVAL_WORK_DIR:?set DUVAL_WORK_DIR}
OUT=$W/full
SEED=bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu
PI=bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu
JS=$W/tools/node_modules/.bin/elephant-cli          # @elephant-xyz/cli main @ 0876091 (1.58.1)
C2=$W/tools/cli2/elephant-cli                       # elephant-cli 2.0.0-alpha.0 build 94db3af (official release binary)
export ELEPHANT_SCHEMA_CACHE_DIR=$W/tools/cli2/schema-cache
export NODE_OPTIONS="--max-old-space-size=65536"
step() { echo "=== $(date -u +%FT%TZ) $*"; }

step "wait for harvest"
until [ -f $W/raw/bid/DONE.json ] || ! pgrep -f capture/harvest_bid.py >/dev/null; do sleep 20; done
[ -f $W/raw/bid/DONE.json ] || { echo "harvest ended without DONE.json"; exit 10; }
cat $W/raw/bid/DONE.json; echo
python3 -I - <<'EOF'
import json,sys
d=json.load(open(''+__import__("os").environ["DUVAL_WORK_DIR"]+'/raw/bid/DONE.json'))
if d['rows']!=d['snapshotCount']:
    print('ROW COUNT MISMATCH harvested',d['rows'],'snapshot',d['snapshotCount']); sys.exit(11)
print('harvest rows == snapshot count',d['rows'])
EOF

mkdir -p $OUT
step "convert"
python3 -I $HERE/transform/convert_permits.py $W/raw/bid $W/county-published/identity.jsonl $OUT/convert $SEED $PI --snapshot-date 2026-11-26

step "validate group dir (native CLI, every property)"
$C2 validate $OUT/convert/properties --output-csv $OUT/duval-property_improvement-errors.csv 2>&1 | tail -5

step "hash -> CAR (native CLI)"
$C2 hash $OUT/convert/properties --output-zip $OUT/duval-property_improvement-hashed \
  --output-csv $OUT/duval-property_improvement-hash.csv --output-car $OUT/duval-property_improvement.car 2>&1 | tail -4

step "validate CAR (native CLI)"
$C2 validate $OUT/duval-property_improvement.car --output-csv $OUT/duval-property_improvement-car-errors.csv 2>&1 | tail -12

step "validate CAR (JS CLI main)"
$JS validate $OUT/duval-property_improvement.car --output-csv $OUT/duval-property_improvement-car-errors-js.csv 2>&1 | grep -v "unknown format" | tail -14

step "export-tables (JS CLI main) + local atlas page"
$JS export-tables $OUT/duval-property_improvement.car --output $OUT/duval-property_improvement-tables \
  --part-size 1g --output-json $OUT/duval-property_improvement-tables-export.json \
  --atlas-page $W/atlas/counties/FL/duval.json --county duval --state FL --fips 12031 2>&1 | grep -v "unknown format" | tail -6

step "PIPELINE DONE"
