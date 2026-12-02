#!/bin/zsh
# v5 local build with Elephant CLI 2 (no upload, no Atlas page). Usage: run-cli2.sh <work dir> [transform args, e.g. --sample 200]
# Steps: transform (flat property dirs) -> validate dir -> hash (packed, no --linked) -> validate CAR -> export-tables -> check-permits.
set -u
R=${HARRIS_REPAIR_DIR:?set HARRIS_REPAIR_DIR}
E=${ELEPHANT_CLI:?set ELEPHANT_CLI (Elephant CLI 2 build 94db3af)}
W=$1; shift
FLOOR=${FLOOR_GB:-60}
free() { df -g $R | tail -1 | awk '{print $4}'; }
guard() { local f=$(free); echo "[$(date '+%H:%M:%S')] $1: free ${f} GB"; if [ "$f" -lt "$FLOOR" ]; then echo "STOP: free disk ${f} GB below ${FLOOR} GB before $1"; exit 3; fi; }
mkdir -p $W; cd $R
guard transform
node --max-old-space-size=16384 transforms/harris-tx-permits-v5/transform.mjs repair/harris-tx/source/full $W/properties "$@" > $W/transform.json 2> $W/transform.err || { echo "transform failed"; tail -5 $W/transform.err; exit 1; }
guard validate
$E --offline validate $W/properties --output-csv $W/harris-property_improvement-errors.csv > $W/validate.out 2> $W/validate.err; echo "validate exit $?"; cat $W/validate.out
guard hash
$E --offline hash $W/properties --output-zip $W/harris-property_improvement-hashed --output-csv $W/harris-property_improvement-hash.csv --output-car $W/harris-property_improvement.car > $W/hash.out 2> $W/hash.err; echo "hash exit $?"; cat $W/hash.out; head -c 600 $W/hash.err
guard validate-car
$E --offline validate $W/harris-property_improvement.car --output-csv $W/harris-property_improvement-car-errors.csv > $W/validate-car.out 2> $W/validate-car.err; echo "validate-car exit $?"; cat $W/validate-car.out
guard export-tables
$E --offline export-tables $W/harris-property_improvement.car --output $W/harris-property_improvement-tables --output-json $W/harris-property_improvement-tables-export.json > $W/export.out 2> $W/export.err; echo "export exit $?"; cat $W/export.out
P=$(python3 -I -c "import json;j=json.load(open('$W/transform.json'));print(j['permits'],j['properties'])")
node repair/permits/check-permits.mjs $W/harris-property_improvement-tables - ${=P} > $W/check-permits.json 2> $W/check-permits.err; echo "check-permits exit $?"; cat $W/check-permits.json
guard done
