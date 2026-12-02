#!/bin/bash
# packed archive: validate -> property-id check -> export tables (+ Atlas page) -> row counts vs the linked build
# usage: post-hash.sh <dir> <car> <group schema cid> <linked dir> <atlas clone>
set -uo pipefail
D=$1; CAR=$2; GC=$3; LINKED=$4; ATLAS=$5; C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; V2="${ELEPHANT_CLI:-elephant-cli}"; cd "$D"
ROOT=$(python3 -c "import json;print(json.load(open('hash.json'))['car']['root'])"); echo "CAR written: $CAR ($(python3 -c "import json;print(json.load(open('hash.json'))['car']['blocks'])") blocks, root $ROOT)" > car-written.txt
"$V2" validate $CAR --output-csv car-errors.csv > validate-car.log 2>&1 || { echo "FAILED validate"; tail -12 validate-car.log; exit 1; }
grep -E "Blocks|Properties|Data groups|errors|passed" validate-car.log | tr '\n' ';'; echo
node --max-old-space-size=16000 "$C/pipeline/check-ids.mjs" $CAR "$LINKED/expected.tsv" $GC "$ROOT" 8000000 > check-ids.json; python3 -c "
import json;d=json.load(open('check-ids.json'));print({k:d[k] for k in ['archive_properties','declared','expected','property_id_equal_published']}, 'mismatch', len(d['property_id_mismatch']));assert d['archive_properties']==d['expected']==d['property_id_equal_published'] and not d['property_id_mismatch']" || { echo "FAILED property ids"; exit 1; }
"$V2" export-tables $CAR --output tables --output-json tables-export.json --atlas-page "$ATLAS/counties/NC/mecklenburg.json" --county mecklenburg --state NC --fips 37119 > export.log 2>&1 || { echo "FAILED export"; tail -5 export.log; exit 1; }
grep -E "Tables written" export.log
python3 -c "
import json
a=json.load(open('tables-export.json'))['tables'];b=json.load(open('$LINKED/tables-export.json'))['tables']
ra={k:v['rows'] for k,v in a.items()};rb={k:v['rows'] for k,v in b.items()}
print('table rows equal to linked build:', ra==rb, len(ra),'tables', sum(ra.values()),'rows'); 
if ra!=rb: print({k:(ra.get(k),rb.get(k)) for k in set(ra)|set(rb) if ra.get(k)!=rb.get(k)}); raise SystemExit(1)" || { echo "FAILED row counts"; exit 1; }
echo "POST_HASH_OK root=$ROOT"
