#!/usr/bin/env bash
# Rebuild Henderson + NLV multi zips with every case: detail scan + list-page fallback for cases with no detail.
set -euo pipefail
T=$HOME/oracle-runtime/data/transforms/clark/full-20261128-permits; S=$HOME/oracle-runtime/scripts; W=$T/energov-scan; mkdir -p $W
run() { c=$1
  python3 -I $S/clark-energov-scan.py $c $W/$c-detail.ndjson
  python3 -I $S/clark-energov-listonly.py $c $W/$c-detail.ndjson $W/$c-all.ndjson
  rm -rf $T/$c-multi-v2; python3 -I $S/clark-energov-multi.py $c $W/$c-all.ndjson $T/$c-multi-v2 $T/$c-multi-v2.summary.json | head -1
  echo "$(TZ=America/Los_Angeles date +%H:%M) $c done"; }
run henderson > $W/henderson.log 2>&1 & run north-las-vegas > $W/north-las-vegas.log 2>&1 & wait
cat $W/*.log
