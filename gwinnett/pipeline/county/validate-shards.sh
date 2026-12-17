#!/bin/bash
# elephant-cli validate on every shard of a data group in parallel (together the shards are the whole
# group). Writes only small CSV/log files. Usage: validate-shards.sh <work-dir> <inputs-subdir>
set -u
W=$1; IN=$W/$2
CLI=${ELEPHANT_CLI:?set ELEPHANT_CLI to the elephant-cli binary (1.58.1 was used)}
export NODE_OPTIONS="--max-old-space-size=4096"
LOG=$W/gates.log
echo "$(date -u +%FT%TZ) start validate shards" >> $LOG
for s in $IN/shard-*; do n=$(basename $s); ( $CLI validate $s --output-csv $W/validate-$n.csv > $W/validate-$n.log 2>&1; echo "$n exit $?" >> $LOG ) & done
wait
echo "$(date -u +%FT%TZ) validate done" >> $LOG
grep -h "Properties processed" $W/validate-shard-*.log >> $LOG
