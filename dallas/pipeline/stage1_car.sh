#!/bin/bash
# Stage-1 local sequence per data group: validate -> hash (packed) -> validate CAR -> export-tables.
# No upload, no Atlas PR. The Atlas page written here is a local scratch copy, never committed.
set -u
WD=${DALLAS_WORKDIR:?set DALLAS_WORKDIR}
E=$WD/elephant-cli-2/elephant-cli
OUT=$WD/out; mkdir -p $OUT/atlas/counties/TX
cd $OUT
for g in county property_improvement; do
  in=$WD/work/pilot/$g
  rm -rf dallas-$g-hashed dallas-$g-tables dallas-$g.car
  $E validate $in --output-csv dallas-$g-errors.csv; echo "validate $g exit=$?"
  $E --json hash $in --output-zip dallas-$g-hashed --output-csv dallas-$g-hash.csv --output-car dallas-$g.car > dallas-$g-hash.json; echo "hash $g exit=$?"
  $E --json validate dallas-$g.car --output-csv dallas-$g-car-errors.csv > dallas-$g-car-validate.json; echo "validate car $g exit=$?"
  $E --json export-tables dallas-$g.car --output dallas-$g-tables --output-json dallas-$g-tables-export.json \
     --atlas-page $OUT/atlas/counties/TX/dallas.json --county dallas --state TX --fips 48113 > dallas-$g-export.json; echo "export $g exit=$?"
done
