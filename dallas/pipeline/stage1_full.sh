#!/bin/bash
# Full stage-1 CLI sequence for one group: validate -> hash (packed) -> validate CAR -> export-tables.
CODE=$(cd "$(dirname "$0")/.." && pwd)  # this county folder
set -u
g=$1
WD=${DALLAS_WORKDIR:?set DALLAS_WORKDIR}
E=$WD/elephant-cli-2/elephant-cli
OUT=$WD/out/full; mkdir -p $OUT/atlas/counties/TX; cd $OUT
in=$WD/work/full/$g
ts() { date -u +%FT%TZ; }
echo "$(ts) start $g"
$E --json validate $in --output-csv dallas-$g-errors.csv > dallas-$g-validate.json 2> dallas-$g-validate.err; echo "$(ts) validate exit=$?"
rm -rf dallas-$g-hashed dallas-$g.car dallas-$g-tables
$E --json hash $in --output-zip dallas-$g-hashed --output-csv dallas-$g-hash.csv --output-car dallas-$g.car > dallas-$g-hash.json 2> dallas-$g-hash.err; echo "$(ts) hash exit=$?"
$E --json validate dallas-$g.car --output-csv dallas-$g-car-errors.csv > dallas-$g-car-validate.json 2> dallas-$g-car-validate.err; echo "$(ts) validate-car exit=$?"
$E --json export-tables dallas-$g.car --output dallas-$g-tables --output-json dallas-$g-tables-export.json \
  --atlas-page $OUT/atlas/counties/TX/dallas.json --county dallas --state TX --fips 48113 > dallas-$g-export.json 2> dallas-$g-export.err; echo "$(ts) export exit=$?"
$WD/.venv/bin/python $CODE/pipeline/car_max_block.py dallas-$g.car > dallas-$g-maxblock.json; cat dallas-$g-maxblock.json
echo "$(ts) end $g"
