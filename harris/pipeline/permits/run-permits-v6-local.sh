#!/bin/zsh
# Harris permits v6, pipeline stage 1 (Local) only: validate group dir -> hash (packed) -> validate CAR -> export-tables
# onto a STAGED copy of the Atlas page. No upload, no Atlas checkout write, no PR. Elephant CLI 2 build 94db3af, live lexicon.
set -u
R=${ORACLE_RUNTIME_DIR:?set ORACLE_RUNTIME_DIR (the use-oracle runtime folder that holds data/)}
E=${ELEPHANT_CLI:?set ELEPHANT_CLI (Elephant CLI 2 build 94db3af)}
V=${VER:-permits-v6}
G=$R/data/groups/harris/$V/property_improvement
P=$R/data/publish/harris/$V/property_improvement
FLOOR=${FLOOR_GB:-60}
guard() { local f=$(df -g $R | tail -1 | awk '{print $4}'); echo "[$(date '+%F %T')] $1: free ${f} GB"; if [ "$f" -lt "$FLOOR" ]; then echo "STOP: free disk below ${FLOOR} GB before $1"; exit 3; fi; }
if [ -n "${WAIT_PID:-}" ]; then while kill -0 $WAIT_PID 2>/dev/null; do sleep 10; done; fi
[ -s $R/data/runs/harris/$V/build-stats.json ] || { echo "STOP: the property rebuild did not finish"; exit 1; }
cd $P; $E --version
guard validate
$E validate $G --output-csv $P/harris-property_improvement-errors.csv > $P/validate.out 2> $P/validate.err; echo "validate exit $?"; cat $P/validate.out | tail -15
guard hash
$E hash $G --output-zip $P/harris-property_improvement-hashed --output-csv $P/harris-property_improvement-hash.csv --output-car $P/harris-property_improvement.car > $P/hash.out 2> $P/hash.err; echo "hash exit $?"; tail -15 $P/hash.out; head -c 600 $P/hash.err
guard validate-car
$E validate $P/harris-property_improvement.car --output-csv $P/harris-property_improvement-car-errors.csv > $P/validate-car.out 2> $P/validate-car.err; echo "validate-car exit $?"; tail -15 $P/validate-car.out
guard export-tables
$E export-tables $P/harris-property_improvement.car --output $P/harris-property_improvement-tables --output-json $P/harris-property_improvement-tables-export.json --atlas-page $P/staged-atlas/counties/TX/harris.json --county harris --state TX --fips 48201 > $P/export.out 2> $P/export.err; echo "export exit $?"; tail -15 $P/export.out
guard done
echo "[$(date '+%F %T')] LOCAL BUILD FINISHED"
