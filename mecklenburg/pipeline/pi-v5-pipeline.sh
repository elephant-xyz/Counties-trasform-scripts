#!/bin/bash
# Permits v5, local part: join -> build -> validate dir -> hash packed -> merge with published -> validate CAR -> export tables.
# usage: pi-v5-pipeline.sh <tag>   (work/pi-v5/<tag>-*)  Stops before any upload.
set -uo pipefail
C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; V2="${ELEPHANT_CLI:-elephant-cli}"; D="$W/work/pi-v5"; T=${1:-full}; cd "$D"
say() { echo "$(date -u +%FT%TZ) pi-v5 $T $*"; }
python3 -I "$C/transform/webpermit_join.py" > $T-join.json || { say "FAILED join"; exit 1; }; say "join $(cat $T-join.json)"
node --max-old-space-size=12000 "$C/transform/permits-v5-build.mjs" "$D/changed" > $T-build.json || { say "FAILED build"; exit 1; }
"$V2" validate changed --output-csv $T-dir-errors.csv > $T-dir-validate.log 2>&1 || { say "FAILED directory validate: $(tail -1 $T-dir-validate.log)"; head -3 $T-dir-errors.csv | cut -c1-400; exit 1; }; say "$(tail -1 $T-dir-validate.log)"
rm -rf changed-hashed; "$V2" --json hash changed --output-zip changed-hashed --output-csv changed-hash.csv --output-car changed.car > changed-hash.json 2> changed-hash.err || { say "FAILED hash"; exit 1; }
NEW=$(python3 -c "import json;d=json.load(open('changed-hash.json'));assert d['failed']==0 or d['failed']==[] ;print(d['car']['root'])") || { say "FAILED hash had failures"; exit 1; }; say "hash $(python3 -c "import json;d=json.load(open('changed-hash.json'));print(dict((k,d[k]) for k in ('properties','succeeded','packed','not_packed')))")"
node --max-old-space-size=12000 "$C/transform/merge-cars.mjs" --out mecklenburg-property_improvement.car --order "$W/work/county-v3/order.tsv" --replace published.car:baguqeeraajzyiype7g3jysxc7jesbsdg275x6vxyq4afc4os4g77neh4glta changed.car:$NEW > merge.log 2>&1 || { say "FAILED merge"; tail -3 merge.log; exit 1; }
head -1 merge.log > car-written.txt; say "$(cat merge.log | tr '\n' ' ')"
"$V2" validate mecklenburg-property_improvement.car --output-csv car-errors.csv > validate-car.log 2>&1 || { say "FAILED validate"; tail -12 validate-car.log; exit 1; }; say "validate $(grep -E 'Blocks|Properties|errors|passed' validate-car.log | tr -s ' ' | tr '\n' ';')"
rm -rf tables; mkdir -p atlas-page/counties/NC; git -C "$W/atlas-county" fetch -q origin; git -C "$W/atlas-county" show origin/main:counties/NC/mecklenburg.json > atlas-page/counties/NC/mecklenburg.json
"$V2" export-tables mecklenburg-property_improvement.car --output tables --output-json tables-export.json --atlas-page atlas-page/counties/NC/mecklenburg.json --county mecklenburg --state NC --fips 37119 > export.log 2>&1 || { say "FAILED export"; tail -4 export.log; exit 1; }
say "$(grep 'Tables written' export.log) rows $(python3 -c "import json;d=json.load(open('tables-export.json'));print(dict((k,v['rows']) for k,v in d['tables'].items()))")"; say "LOCAL_DONE"
