#!/bin/bash
# Permits v12 = v11 + approved-rule fixes found by the v11 per-town gap agents (no new decisions):
#  D34 unit links for all towns incl. the full Raleigh portal (v12/unit-links.ndjson; records found on their src_pins),
#  Raleigh trade strict-D9 relinks of retired PINs (v12/relink.json), Cary D31 + Morrisville round-2 strict links
#  (track-e/v12/candidates-approved-archive.ndjson), county-superset parcels the build skipped (v12/extra-parcels.ndjson),
#  Fuquay-Varina legacy trade harvest to date (v12/candidates-esuite_fuquay.ndjson), Apex unit-addressed rows recovered (D29),
#  Durham Brellon (D30). Latest lexicon (Atlas #223). Same steps as v11; no upload.
set -uo pipefail
TB=${WAKE_WORK_DIR}/track-b; V="${ELEPHANT_CLI:-elephant-cli} --offline"; W=$TB/work/full-v12
min_free() { local f; f=$(df -g "$TB" | tail -1 | awk '{print $4}'); if [ "$f" -lt 40 ]; then echo "PAUSE: free disk ${f} GB < 40 GB $(date -u +%FT%TZ)"; exit 9; fi; }
caffeinate -dims -w $$ &
cd "$TB"; min_free
P="$(cat v11/premapped.arg),v12/candidates-apex-crosstown.ndjson:esuite_apex:Apex:esuite_apex,v12/candidates-cary_reports.ndjson:cary_reports:Cary:cary,v12/candidates-suffix-esuite_fuquay.ndjson:esuite_fuquay:Fuquay-Varina:esuite_fuquay,v12/candidates-suffix-esuite_wakeforest.ndjson:esuite_wakeforest:Wake Forest:esuite_wakeforest,v12/candidates-suffix-esuite_apex.ndjson:esuite_apex:Apex:esuite_apex,v12/candidates-suffix-county_portal.ndjson:wake_county_portal:Wake County:wake_county_portal,v12/candidates-wake_tax_report.ndjson:wake_tax_report:Wake County:wake_tax_report,v12/candidates-esuite_fuquay.ndjson:esuite_fuquay:Fuquay-Varina:esuite_fuquay,v12/candidates-esuite_apex-d34.ndjson:esuite_apex:Apex:esuite_apex,v12/candidates-durham.ndjson:durham:Durham:durham"
echo "$P" > v12/premapped.arg
echo "== transform $(date -u +%FT%TZ)"
mkdir -p "$W"
node --max-old-space-size=12000 scripts/transform.mjs write work/full-v12 --links work/links-v3.json --garner garner/permits.ndjson --hs-older holly-springs --hs-v9 holly-springs-v9 --cary cary/candidates.ndjson --wake-repin wake-county-repin/links.json --raleigh-building raleigh-xlsx/candidates.ndjson --esuite esuite/candidates-v8.ndjson --energov energov/candidates-v9.ndjson --archive ../track-e/v9/candidates-cary_archive.ndjson,../track-e/v9/candidates-cary_inspections.ndjson,../track-e/v9/candidates-morrisville.ndjson,../track-e/v12/candidates-approved-archive.ndjson --premapped "$P" --units v12/unit-links.ndjson --unit-cache v12/unit-cache --relink v12/relink.json --extra-parcels v12/extra-parcels.ndjson > logs/transform-full-v12.log 2>&1 || { echo "transform failed"; tail -5 logs/transform-full-v12.log; exit 1; }
cat logs/transform-full-v12.log | tail -3
EXPECT=$(python3 -I -c "import json; d=json.load(open('$W/report.json')); print(d['written']['permits'] - 2230852)")
echo "transform report: $(python3 -I -c "import json; d=json.load(open('$W/report.json')); print(json.dumps({'written': d['written'], 'units': d['units']}))")"
cd "$W"; min_free
echo "== validate $(date -u +%FT%TZ)"
$V --json validate properties --output-csv wake-property_improvement-errors.csv > validate.json 2> validate.err; echo "validate exit $?"
[ "$(wc -l < wake-property_improvement-errors.csv)" -le 1 ] || { echo "validate errors"; exit 1; }
min_free
echo "== hash $(date -u +%FT%TZ)"
$V --json hash properties --output-zip hashed --output-csv wake-property_improvement-hash.csv --output-car wake-property_improvement.car > hash.json 2> hash.err; rc=$?; echo "hash exit $rc"; [ $rc -eq 0 ] || exit 1
min_free
echo "== validate car $(date -u +%FT%TZ)"
$V --json validate wake-property_improvement.car --output-csv wake-property_improvement-car-errors.csv > car-validate.json 2> car-validate.err; rc=$?; echo "car validate exit $rc"; [ $rc -eq 0 ] || exit 1
echo "== export-tables $(date -u +%FT%TZ)"
$V --json export-tables wake-property_improvement.car --output tables --output-json tables-export.json > export.json 2> export.err; rc=$?; echo "export exit $rc"; [ $rc -eq 0 ] || exit 1
echo "== verify vs published $(date -u +%FT%TZ)"
node --max-old-space-size=12000 "$TB/scripts/verify-car.mjs" wake-property_improvement.car manifest.ndjson --full > verify.json; echo "verify exit $?"
echo "== superset v11 -> v12 $(date -u +%FT%TZ)"
node --max-old-space-size=14000 "$TB/scripts/verify-superset.mjs" "$TB/work/full-v11/wake-property_improvement.car" wake-property_improvement.car --added-url "." --expect-added $EXPECT > superset-v11-v12.json; echo "superset exit $?"
echo "== re-read $(date -u +%FT%TZ)"
python3 -I "$TB/scripts/v12-recheck.py" > recheck.out; echo "recheck exit $?"
echo "== done $(date -u +%FT%TZ)"
