#!/bin/bash
HERE=$(cd "$(dirname "$0")/.." && pwd)  # the duval/ folder of this repo
# Local build of the rebuilt Duval property_improvement archive (published + newly linked permits).
# No upload, no commit, no push, no PR; nothing outside full-v2/ and the atlas working tree is written.
set -euo pipefail
W=${DUVAL_WORK_DIR:?set DUVAL_WORK_DIR}; O=$W/full-v2
JS=$W/tools/node_modules/.bin/elephant-cli; C2=$W/tools/cli2/elephant-cli
export ELEPHANT_SCHEMA_CACHE_DIR=$W/tools/cli2/schema-cache NODE_OPTIONS="--max-old-space-size=65536"
step() { echo "=== $(date -u +%FT%TZ) $*"; }
step "wait for clone"; until grep -q "clone exit" $W/logs/clone_v2.log; do sleep 15; done; cat $W/logs/clone_v2.log
grep -q "clone exit 0" $W/logs/clone_v2.log
step "add linked permits"; python3 -I $HERE/transform/add_links_v2.py $O/link/links-final.jsonl $O/convert/properties $O/convert/convert-summary-v2.json
step "validate dir (native)"; $C2 validate $O/convert/properties --output-csv $O/duval-property_improvement-errors.csv 2>&1 | tail -2
step "hash (native)"; $C2 hash $O/convert/properties --output-zip $O/duval-property_improvement-hashed --output-csv $O/duval-property_improvement-hash.csv --output-car $O/duval-property_improvement.car 2>&1 | tail -2 | cut -c1-300
step "validate CAR (native)"; $C2 validate $O/duval-property_improvement.car --output-csv $O/duval-property_improvement-car-errors.csv 2>&1 | tail -11
step "validate CAR (JS main)"; $JS validate $O/duval-property_improvement.car --output-csv $O/duval-property_improvement-car-errors-js.csv 2>&1 | grep -v "unknown format" | tail -13
step "atlas branch"
[ -z "$(git -C $W/atlas status --porcelain)" ] || { echo "atlas clone has local changes; not touching it"; exit 30; }
git -C $W/atlas fetch -q origin main
git -C $W/atlas switch -q -c publish/fl-duval-property_improvement-v2 origin/main
step "export-tables (JS main) + atlas page (uncommitted)"
$JS export-tables $O/duval-property_improvement.car --output $O/duval-property_improvement-tables --part-size 1g --output-json $O/duval-property_improvement-tables-export.json --atlas-page $W/atlas/counties/FL/duval.json --county duval --state FL --fips 12031 2>&1 | grep -v "unknown format" | tail -4
step "V2 PIPELINE DONE"
