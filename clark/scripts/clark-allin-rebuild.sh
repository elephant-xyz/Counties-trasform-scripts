#!/usr/bin/env bash
# Everything-in rebuild: EnerGov multi (detail + list-only, County seed fallback) -> address links -> dedupe -> pack-all.
set -euo pipefail
T=$HOME/oracle-runtime/data/transforms/clark/full-20261128-permits; S=$HOME/oracle-runtime/scripts; W=$T/energov-scan
log() { echo "[$(TZ=America/Los_Angeles date '+%H:%M')] $*"; }
for c in henderson north-las-vegas; do
  ( rm -rf $T/$c-multi-v2; python3 -I $S/clark-energov-multi.py $c $W/$c-all.ndjson $T/$c-multi-v2 $T/$c-multi-v2.summary.json | head -1 ) &
done; wait
for c in henderson north-las-vegas; do rm -rf $T/$c-multi-old; mv $T/$c-multi $T/$c-multi-old; mv $T/$c-multi-v2 $T/$c-multi; cp $T/$c-multi-v2.summary.json $T/$c-multi.summary.json; done
log "multi swapped"
mkdir -p $T/address-links-old && cp $T/address-links/*.ndjson $T/address-links/*.json $T/address-links-old/
cd $T && $HOME/.local/bin/uv run -q --with pyarrow python -I $S/clark-address-link.py \
  "${COUNTY_ADDRESS_PARQUET:?set COUNTY_ADDRESS_PARQUET to the County address.parquet}" \
  $W/henderson-all.ndjson $W/north-las-vegas-all.ndjson | tail -3
log "address links done"
python3 -I $S/clark-address-link-dedupe.py | tail -3
log "dedupe done"
bash $S/clark-publish-pack-all.sh
