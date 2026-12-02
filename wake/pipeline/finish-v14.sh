#!/bin/bash
# v14: validate -> hash -> CAR validate -> export-tables -> verify vs published -> superset of v13. Stops on any failure.
set -uo pipefail
TB=${WAKE_WORK_DIR}/track-b; V="${ELEPHANT_CLI:-elephant-cli} --offline"; cd "$TB/work/full-v14"
min_free() { local f; f=$(df -g . | tail -1 | awk '{print $4}'); [ "$f" -ge 40 ] || { echo "PAUSE: free disk ${f} GB < 40 GB"; exit 9; }; }
min_free
echo "== validate $(date -u +%FT%TZ)"; $V --json validate properties --output-csv wake-property_improvement-errors.csv > validate.json 2> validate.err; echo "validate exit $?"
[ -f wake-property_improvement-errors.csv ] || { echo "STOP: no errors csv"; head -c 400 validate.err; exit 1; }
E=$(($(wc -l < wake-property_improvement-errors.csv) - 1)); echo "lexicon errors: $E"
[ "$E" -eq 0 ] || { echo "STOP: validation errors"; head -6 wake-property_improvement-errors.csv | cut -c1-300; exit 1; }
min_free; echo "== hash $(date -u +%FT%TZ)"; $V --json hash properties --output-zip hashed --output-csv wake-property_improvement-hash.csv --output-car wake-property_improvement.car > hash.json 2> hash.err; rc=$?; echo "hash exit $rc"; [ $rc -eq 0 ] || { head -c 400 hash.err; exit 1; }
echo "== validate car $(date -u +%FT%TZ)"; $V --json validate wake-property_improvement.car --output-csv wake-property_improvement-car-errors.csv > car-validate.json 2> car-validate.err; rc=$?; CE=$(($(wc -l < wake-property_improvement-car-errors.csv) - 1)); echo "car validate exit $rc errors $CE"; [ $rc -eq 0 ] && [ "$CE" -eq 0 ] || exit 1
echo "== export-tables $(date -u +%FT%TZ)"; $V --json export-tables wake-property_improvement.car --output tables --output-json tables-export.json > export.json 2> export.err; rc=$?; echo "export exit $rc"; [ $rc -eq 0 ] || exit 1
echo "== verify vs published $(date -u +%FT%TZ)"; node --max-old-space-size=12000 "$TB/scripts/verify-car.mjs" wake-property_improvement.car manifest.ndjson --full > verify.json; echo "verify exit $?"
echo "== superset v13 -> v14 $(date -u +%FT%TZ)"; node --max-old-space-size=14000 "$TB/scripts/verify-superset.mjs" "$TB/work/full-v13/wake-property_improvement.car" wake-property_improvement.car --added-url "." --expect-added ${EXPECT_ADDED:?set EXPECT_ADDED} > superset-v13-v14.json; echo "superset exit $?"
echo "== done $(date -u +%FT%TZ)"; df -g . | tail -1 | awk '{print "free: "$4" GB"}'
