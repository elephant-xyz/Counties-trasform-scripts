#!/bin/bash
# Permits v13 CANDIDATE (local only) = v12 inputs + D42 Holly Springs (196) + D43 Cary 2013 H2 (44) + Wake recheck handoff snapshot ($SNAP)
# (D45 AWS-collected EnerGov rows, D46 Cary Click2Gov rows; P48 robots question open). Steps: transform -> validate. NO hash, NO upload, NO PR
# until the FINAL snapshot is merged and the user approves.
# Usage: scripts/build-v13.sh plan|write <snapshot-dir>
set -uo pipefail
MODE=$1; SNAP=$2; R=$SNAP/v13
TB=${WAKE_WORK_DIR}/track-b; V="${ELEPHANT_CLI:-elephant-cli} --offline"
W=$TB/work/$([ "$MODE" = plan ] && echo plan-v13 || echo full-v13)
min_free() { local f; f=$(df -g "$TB" | tail -1 | awk '{print $4}'); if [ "$f" -lt 40 ]; then echo "PAUSE: free disk ${f} GB < 40 GB $(date -u +%FT%TZ)"; exit 9; fi; }
cd "$TB"; min_free
jur() { case $1 in esuite_apex|apex_civic_access) echo Apex;; esuite_fuquay) echo Fuquay-Varina;; raleigh_*) echo Raleigh;; morrisville_portal) echo Morrisville;;
  cary_click2gov) echo Cary;; garner_smartgov) echo Garner;; harnett_trakit) echo "Harnett County";; hs_cityview) echo "Holly Springs";; wakeforest_geocivix) echo "Wake Forest";; *) echo "Wake County";; esac; }
P="$(cat v12/premapped.arg),v13/candidates-hs_d42.ndjson:hs_d42:Holly Springs:holly_springs,v13/candidates-cary_d43.ndjson:cary_d43:Cary:cary"
for f in "$R"/candidates-recheck-*.ndjson; do s=$(basename "$f" .ndjson); s=${s#candidates-recheck-}; P="$P,$f:recheck_$s:$(jur $s):recheck_$s"; done
echo "$P" > v13/premapped.arg
mkdir -p "$W"; echo "== transform $MODE $(date -u +%FT%TZ)"
node --max-old-space-size=12000 scripts/transform.mjs $MODE "$W" --links work/links-v3.json --garner garner/permits.ndjson --hs-older holly-springs --hs-v9 holly-springs-v9 --cary cary/candidates.ndjson --wake-repin wake-county-repin/links.json --raleigh-building raleigh-xlsx/candidates.ndjson --esuite esuite/candidates-v8.ndjson --energov energov/candidates-v9.ndjson --archive ../track-e/v9/candidates-cary_archive.ndjson,../track-e/v9/candidates-cary_inspections.ndjson,../track-e/v9/candidates-morrisville.ndjson,../track-e/v12/candidates-approved-archive.ndjson --premapped "$P" --units v12/unit-links.ndjson --unit-cache v12/unit-cache --relink v12/relink.json --extra-parcels v12/extra-parcels.ndjson > logs/transform-$MODE-v13.log 2>&1 || { echo "transform failed"; tail -5 logs/transform-$MODE-v13.log; exit 1; }
tail -3 logs/transform-$MODE-v13.log
[ "$MODE" = plan ] && { python3 -I -c "import json; d=json.load(open('$W/plan.json')); print(json.dumps({k: d[k] for k in ('published_properties','new_permits','properties_with_new_permits','new_properties','total_properties')}))"; exit 0; }
cd "$W"; min_free
echo "== validate $(date -u +%FT%TZ)"
$V --json validate properties --output-csv wake-property_improvement-errors.csv > validate.json 2> validate.err; echo "validate exit $?"
echo "errors: $(($(wc -l < wake-property_improvement-errors.csv) - 1))"
echo "== done $(date -u +%FT%TZ) (no hash/upload: candidate only)"
