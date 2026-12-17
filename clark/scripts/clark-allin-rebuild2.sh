#!/usr/bin/env bash
set -euo pipefail
T=$HOME/oracle-runtime/data/transforms/clark/full-20261128-permits; S=$HOME/oracle-runtime/scripts; W=$T/energov-scan
for c in henderson north-las-vegas; do
  ( rm -rf $T/$c-multi-v2; python3 -I $S/clark-energov-multi.py $c $W/$c-all.ndjson $T/$c-multi-v2 $T/$c-multi-v2.summary.json | head -1 ) &
done; wait
for c in henderson north-las-vegas; do rm -rf $T/$c-multi; mv $T/$c-multi-v2 $T/$c-multi; cp $T/$c-multi-v2.summary.json $T/$c-multi.summary.json; done
echo "[$(TZ=America/Los_Angeles date +%H:%M)] multi rebuilt"
bash $S/clark-publish-pack-all.sh
