#!/bin/bash
# Process every DCAD roll-correction ZIP listed in dcad/manifest.jsonl (download complete + sha256 recorded).
# Resumable: skips years whose extract dir has stats.json. Waits for downloads until all 11 listed are done.
G=$HOME/oracle-jobs/tx-denton/gap-data
for i in $(seq 1 400); do
  pending=0
  for y in 2025 2024 2023 2022 2021 2020 2019 2018 2017 2016 2015; do
    out=$G/dcad/extract-legacy/$y
    [ -f $out/stats.json ] && continue
    rel=$(grep -o "\"relpath\": \"raw/Roll_Corrections/${y}[_-][0-9]*.zip\"" $G/dcad/manifest.jsonl | head -1 | cut -d'"' -f4)
    if [ -z "$rel" ]; then pending=1; continue; fi
    echo "$(date) extracting $y from $rel"
    python3 -I $G/bin/dcad_legacy_extract.py $G/dcad/$rel $out $G/dcad/legacy8032-layout.json || echo "FAIL $y"
  done
  [ $pending = 0 ] && { echo ALLDONE; exit 0; }
  sleep 60
done
