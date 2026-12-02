#!/bin/bash
# Wave-2 stage-1 CLI sequence for property_improvement: validate -> hash (packed) -> validate CAR ->
# export-tables onto a copy of the current Atlas page. Elephant CLI 2 build 94db3af.
CODE=$(cd "$(dirname "$0")/.." && pwd)  # this county folder
set -u
WD=${DALLAS_WORKDIR:?set DALLAS_WORKDIR}
E=$WD/elephant-cli-2/elephant-cli
g=property_improvement
W=${WAVE:-wave2}
PAGE=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")   # absolute before the cd below
OUT=$WD/out/$W; mkdir -p $OUT/atlas/counties/TX; cd $OUT
in=$WD/work/$W/$g
cp "$PAGE" $OUT/atlas/counties/TX/dallas.json   # current merged Atlas page (from an atlas checkout)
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
