#!/bin/bash
# hash -> one CAR, CAR validate, export-tables, check-ids for one data group. Refuses to start unless
# free disk is at least 60 GB plus <need-gb>. Usage: hash-gates.sh <work-dir> <inputs-subdir> <car> <need-gb>
set -u
W=$1; IN=$W/$2; CAR=$3; NEED=$4
CLI=${ELEPHANT_CLI:?set ELEPHANT_CLI to the elephant-cli binary (1.58.1 was used)}
export NODE_OPTIONS="--max-old-space-size=8192"
LOG=$W/gates.log
FREE=$(df -g "$W" | tail -1 | awk '{print $4}')
if [ "$FREE" -lt $((60 + NEED)) ]; then echo "$(date -u +%FT%TZ) HASH NOT STARTED: ${FREE} GB free < 60 + ${NEED}" >> $LOG; exit 3; fi
mkdir -p $W/all
# find, not a glob: 315k names overflow the argument list
if ls $IN/shard-00 | grep -q "\.zip$"; then find $IN -name "*.zip" -exec ln -f {} $W/all/ \; ; else find $IN -mindepth 2 -maxdepth 2 -type d -exec mv {} $W/all/ \; ; fi
N=$(ls $W/all | wc -l); [ "$N" -gt 0 ] || { echo "no inputs linked; stop" >> $LOG; exit 4; }
echo "$(date -u +%FT%TZ) hash start ($(ls $W/all | wc -l) properties, ${FREE} GB free)" >> $LOG
$CLI hash $W/all -o $W/hashed -c $W/hash.csv --output-car $W/$CAR > $W/hash.log 2>&1; echo "hash exit $?" >> $LOG
grep "CAR written" $W/hash.log >> $LOG
rm -rf $W/hashed
$CLI validate $W/$CAR --output-csv $W/car-errors.csv > $W/car-validate.log 2>&1; echo "car validate exit $?" >> $LOG
grep -E "errors|passed|failed" $W/car-validate.log >> $LOG
$CLI export-tables $W/$CAR --output $W/tables > $W/export.log 2>&1; echo "export exit $?" >> $LOG
grep "Tables written" $W/export.log >> $LOG
(cd "${REPAIR_JOB_DIR:-$(cd "$(dirname "$0")/../repair-job" && pwd)}" && node repair/check-ids.mjs $W/tables) >> $LOG 2>&1; echo "check-ids exit $?" >> $LOG
echo "$(date -u +%FT%TZ) ALL DONE" >> $LOG
