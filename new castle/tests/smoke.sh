#!/bin/zsh
# Runs both transforms on fixtures/source (a few real rows per layer) and checks they write properties.
# Needs Node 22 and network access to the live lexicon manifest. Usage: tests/smoke.sh
set -eu
ROOT=${0:A:h:h}
OUT=$(mktemp -d)
trap 'rm -rf $OUT' EXIT
node $ROOT/transform/county/transform.mjs $ROOT/fixtures/source/rows.ndjson.gz $OUT/county > $OUT/county.out
node $ROOT/transform/permits/transform.mjs $ROOT/fixtures/source $OUT/permits > $OUT/permits.out
n=$(ls $OUT/county | wc -l | tr -d ' ')
[[ $n -ge 3 ]] || { echo "FAIL: county wrote $n properties"; exit 1; }
echo "county: $(tail -1 $OUT/county.out | head -c 300)"
echo "permits: $(tail -1 $OUT/permits.out | head -c 300)"
python3 -I $ROOT/capture/smyrna.py parse $ROOT/fixtures/smyrna
grep -q '"Parcel #": "2800400003"' $ROOT/fixtures/smyrna/permits.ndjson && ! grep -qi contractor $ROOT/fixtures/smyrna/permits.ndjson || { echo "FAIL: smyrna parse"; exit 1; }
rm $ROOT/fixtures/smyrna/permits.ndjson
python3 -I $ROOT/capture/wilmington.py parse $ROOT/fixtures/wilmington
grep -q '"number": "00010130".*"issued": "1/19/2000"' $ROOT/fixtures/wilmington/permits.ndjson || { echo "FAIL: wilmington parse"; exit 1; }
rm $ROOT/fixtures/wilmington/permits.ndjson
echo PASS
