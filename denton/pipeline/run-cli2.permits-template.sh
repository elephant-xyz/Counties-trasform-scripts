#!/bin/zsh
# Denton property_improvement (all issuers, transform v0.3.0) with Elephant CLI 2 build 94db3af,
# per soofi-xyz-team-kit v0.203.0 car-publication.md: validate dir -> hash (packed) -> validate CAR -> export-tables.
set -u
CLI=$HOME/oracle-jobs/tools/elephant-cli-v2-94db3af/elephant-cli
IN=/Volumes/DentonBuild/permits-all-v3/group
OUT=/Volumes/DentonBuild/permits-pub
ATLAS=$HOME/oracle-jobs/tx-denton/pr-work/atlas
G=denton-property_improvement
cd $OUT || exit 2
rm -rf $G-hashed $G-tables
"$CLI" --version
echo "== 1 validate outputs $(date '+%I:%M %p')"
caffeinate -i "$CLI" validate $IN --output-csv $G-errors.csv > $G-validate.log 2>&1; rc=$?; tail -12 $G-validate.log; echo "validate rc=$rc"
[ $rc -eq 0 ] || { echo STOP: outputs failed validation; exit 1; }
echo "== 2 hash (packed) $(date '+%I:%M %p')"
caffeinate -i "$CLI" hash $IN --output-zip ./$G-hashed --output-csv $G-hash.csv --output-car $G.car > $G-hash.log 2>&1; rc=$?; tail -6 $G-hash.log; echo "hash rc=$rc"
[ $rc -eq 0 ] || { echo STOP: hash failed; exit 1; }
echo "== 3 validate CAR $(date '+%I:%M %p')"
caffeinate -i "$CLI" validate $G.car --output-csv $G-car-errors.csv > $G-car-validate.log 2>&1; rc=$?; tail -15 $G-car-validate.log; echo "car validate rc=$rc"
[ $rc -eq 0 ] || { echo STOP: CAR failed validation; exit 1; }
echo "== 4 export-tables $(date '+%I:%M %p')"
caffeinate -i "$CLI" export-tables $G.car --output ./$G-tables --part-size 1g --output-json $G-tables-export.json \
  --atlas-page $ATLAS/counties/TX/denton.json > $G-export.log 2>&1; rc=$?; tail -6 $G-export.log; echo "export rc=$rc"
echo "== done $(date '+%I:%M %p')"
