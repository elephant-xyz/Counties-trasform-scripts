#!/bin/bash
# validate -> hash (packed) -> validate CAR -> export tables, one CLI build (Elephant CLI 2, build 94db3af).
# Stops at the first failing step. No upload, no Atlas page (the parent does those).
set -uo pipefail
V=${ELEPHANT_CLI:-elephant-cli}
W=${WAKE_WORK_DIR}/track-b/work/full
cd "$W" || exit 2
min_free() { local f; f=$(df -g "$W" | tail -1 | awk '{print $4}'); if [ "$f" -lt 40 ]; then echo "PAUSE: free disk ${f} GB < 40 GB"; exit 9; fi; }
min_free
echo "== validate $(date -u +%FT%TZ)"
$V --json validate properties --output-csv wake-property_improvement-errors.csv > validate.json 2> validate.err; echo "validate exit $?"
[ "$(wc -l < wake-property_improvement-errors.csv)" -le 1 ] || { echo "validate errors"; exit 1; }
min_free
echo "== hash $(date -u +%FT%TZ)"
rm -rf hashed
$V --json hash properties --output-zip hashed --output-csv wake-property_improvement-hash.csv --output-car wake-property_improvement.car > hash.json 2> hash.err; rc=$?; echo "hash exit $rc"; [ $rc -eq 0 ] || exit 1
min_free
echo "== validate car $(date -u +%FT%TZ)"
$V --json validate wake-property_improvement.car --output-csv wake-property_improvement-car-errors.csv > car-validate.json 2> car-validate.err; rc=$?; echo "car validate exit $rc"; [ $rc -eq 0 ] || exit 1
echo "== export-tables $(date -u +%FT%TZ)"
rm -rf tables
$V --json export-tables wake-property_improvement.car --output tables --output-json tables-export.json > export.json 2> export.err; rc=$?; echo "export exit $rc"
echo "== done $(date -u +%FT%TZ)"
