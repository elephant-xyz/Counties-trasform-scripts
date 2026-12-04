#!/bin/zsh
# LA county archive build: hash -> CAR validate -> export-tables (+ Atlas page). Local only, no upload.
set -u
cd $HOME/oracle-jobs/ca-los-angeles/runs/car-full
C=$HOME/oracle-jobs/tools/elephant-cli-0876091/node_modules/.bin/elephant-cli
export CI=true NODE_OPTIONS=--max-old-space-size=16384
echo "cli_commit=087609175a555eef6c20e780aa0bc0e3b16b7811 manifest=https://lexicon.elephant.xyz/api/manifest" >> evidence.txt
step() { echo "$(date '+%F %T %Z') $1" >> steps.log; }
step "hash start"
/usr/bin/time -l $C hash la-county-outputs --output-zip ./la-county-hashed --output-csv los-angeles-county-hash.csv --output-car los-angeles-county.car > hash.log 2>&1
echo "hash_exit=$?" >> steps.log; step "hash end"
grep -q "CAR written" hash.log || { step "STOP: no CAR"; exit 1; }
step "car validate start"
/usr/bin/time -l $C validate los-angeles-county.car --output-csv los-angeles-county-car-errors.csv > car-validate.log 2>&1
echo "car_validate_exit=$?" >> steps.log; step "car validate end"
grep -q "CAR passed every check" car-validate.log || { step "STOP: CAR failed checks"; exit 1; }
step "export-tables start"
/usr/bin/time -l $C export-tables los-angeles-county.car --output ./los-angeles-county-tables --part-size 1g \
  --output-json los-angeles-county-tables-export.json \
  --atlas-page $HOME/oracle-jobs/atlas/counties/CA/los-angeles.json --county los-angeles --state CA --fips 06037 > export.log 2>&1
echo "export_exit=$?" >> steps.log; step "ALL DONE"
