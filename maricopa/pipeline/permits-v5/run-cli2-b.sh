#!/bin/zsh
# Build b: CLI 2 steps on cli2-packed-b/properties (derived by scripts/derive-b.mjs). No upload. Usage: zsh run-cli2-b.sh <permits> <properties>
set -u
H=${0:A:h}; ROOT=${COUNTY_REPAIR_JOB_DIR:?set COUNTY_REPAIR_JOB_DIR}; B=$ROOT/repair/maricopa-az-permits-v5/cli2-packed-b; CLI=${ELEPHANT_CLI:?set ELEPHANT_CLI}
CAR=$B/maricopa-property_improvement.car; T=$B/maricopa-property_improvement-tables
free() { df -g $ROOT | tail -1 | awk '{print $4}'; }
step() { local name=$1 need=$2; shift 2; local f=$(free); if [ $f -lt $((60 + need)) ]; then echo "STOP $name: $f GB free"; exit 3; fi; local t=$(date +%s); echo "$(date) $name start ($f GB free)"; "$@" > $B/$name.json 2> $B/$name.err; local rc=$?; echo "$(date) $name rc=$rc in $(( $(date +%s) - t )) s"; if [ $rc -ne 0 ]; then tail -5 $B/$name.err; exit 1; fi; }
step validate-dir 0 $CLI --json validate $B/properties --output-csv $B/errors.csv
step hash 10 $CLI --json hash $B/properties --output-zip $B/hashed --output-csv $B/hash.csv --output-car $CAR
step validate-car 0 $CLI --json validate $CAR --output-csv $B/car-errors.csv
step export-tables 3 $CLI --json export-tables $CAR --output $T --output-json $B/tables-export.json
cd $ROOT
step property-ids 0 node $H/../shared/check-ids.mjs $T
step permits-checks 0 node $H/../shared/check-permits.mjs $T repair/maricopa-az-permits-v4/county-tables $1 $2
echo "errors.csv rows: $(($(wc -l < $B/errors.csv) - 1)); car-errors.csv rows: $(($(wc -l < $B/car-errors.csv) - 1))"
echo DONE
