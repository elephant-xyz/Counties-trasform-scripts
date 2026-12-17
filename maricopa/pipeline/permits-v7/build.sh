#!/bin/zsh
# Maricopa permits ${VER} (default permits-v7; same steps as permits-v6/build.sh), after the transform (runs/maricopa-az/$VER/build-a): derive (build b rules) -> Elephant CLI 2
# validate dir -> hash (packed) -> validate CAR -> export-tables onto the Atlas page -> check-ids -> check-permits.
# No upload. A step whose <name>.json exists with rc 0 is not redone. Stops when free disk < FLOOR_GB (default 60) GB + what the step needs.
#   zsh pipeline/permits-v7/build.sh <atlas checkout>
set -u
VER=${VER:-permits-v7}
H=${0:A:h}; C=${H:h:h}; DATA_DIR=${DATA_DIR:?set DATA_DIR}
CLI=${ELEPHANT_CLI:?set ELEPHANT_CLI}
ATLAS=${1:?atlas checkout}
A=$DATA_DIR/runs/maricopa-az/${VER}/build-a
G=$DATA_DIR/groups/maricopa-az/${VER}/property_improvement; GB=${G:h}
P=$DATA_DIR/publish/maricopa-az/${VER}/property_improvement; mkdir -p $GB $P
CAR=$P/maricopa-property_improvement.car; T=$P/maricopa-property_improvement-tables
free() { df -g $DATA_DIR | tail -1 | awk '{print $4}'; }
step() { local name=$1 need=$2; shift 2
  if [[ -f $P/$name.rc ]] && [[ $(cat $P/$name.rc) == 0 ]]; then echo "$name already done"; return; fi
  local f=$(free); if (( f < ${FLOOR_GB:-60} + need )); then echo "STOP $name: $f GB free"; exit 3; fi
  local t=$(date +%s); echo "$(date -u +%FT%TZ) $name start ($f GB free)"
  "$@" > $P/$name.json 2> $P/$name.err; local rc=$?; echo $rc > $P/$name.rc
  echo "$(date -u +%FT%TZ) $name rc=$rc in $(( $(date +%s) - t )) s"; (( rc == 0 )) || { tail -5 $P/$name.err; exit 1; } }
# group directory: the transform's properties moved (same volume), then build b's drop rules applied in place
if [[ ! -d $G ]]; then mv $A/properties $G || exit 1; fi
step derive-plan 0 node $C/pipeline/permits-v6/derive.mjs plan $A $G
step derive-apply 0 node $C/pipeline/permits-v6/derive.mjs apply $A $G
step validate-dir 0 $CLI --json validate $G --output-csv $P/errors.csv
step hash 10 $CLI --json hash $G --output-zip $P/hashed --output-csv $P/hash.csv --output-car $CAR
step validate-car 0 $CLI --json validate $CAR --output-csv $P/car-errors.csv
step export-tables 3 $CLI --json export-tables $CAR --output $T --output-json $P/tables-export.json \
  --atlas-page $ATLAS/counties/AZ/maricopa.json --county maricopa --state AZ --fips 04013
step property-ids 0 node $C/pipeline/shared/check-ids.mjs $T
PERMITS=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$GB/derive-plan.json','utf8')).permits_kept)")
PROPS=$(ls $G | wc -l | tr -d ' ')
step permits-checks 0 node $C/pipeline/shared/check-permits.mjs $T $DATA_DIR/artifacts/permits/maricopa-az/v4/county-tables $PERMITS $PROPS
echo "errors.csv rows: $(( $(wc -l < $P/errors.csv) - 1 )); car-errors.csv rows: $(( $(wc -l < $P/car-errors.csv) - 1 )); permits $PERMITS; properties $PROPS"
echo DONE
