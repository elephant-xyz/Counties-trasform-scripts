#!/bin/bash
# Permits v14 (owner-approved 2026-12-02) = v13 inputs (v13/premapped.arg) + dated rows of recheck snapshot 20261201-0315
# (scripts/v14-recheck-validate.py -> recheck/snapshot-20261201-0315/v14/) + dated rows of dates-fill snapshot 20261202-0906
# (scripts/v14-dates-candidates.py -> v14/candidates-dfill_*.ndjson). Dated permits only. Steps: transform -> validate.
# Then scripts/finish-v14.sh (hash, CAR checks, export-tables, verify, superset of v13).
# Usage: scripts/build-v14.sh plan|write
set -uo pipefail
MODE=$1
TB=${WAKE_WORK_DIR}/track-b; V="${ELEPHANT_CLI:-elephant-cli} --offline"
R=${WAKE_WORK_DIR}/recheck/snapshot-20261201-0315/v14
W=$TB/work/$([ "$MODE" = plan ] && echo plan-v14 || echo full-v14)
min_free() { local f; f=$(df -g "$TB" | tail -1 | awk '{print $4}'); if [ "$f" -lt 40 ]; then echo "PAUSE: free disk ${f} GB < 40 GB $(date -u +%FT%TZ)"; exit 9; fi; }
cd "$TB"; [ "$MODE" = plan ] || min_free
jur() { case $1 in esuite_apex|apex_civic_access) echo Apex;; esuite_fuquay) echo Fuquay-Varina;; raleigh_*) echo Raleigh;; morrisville_portal) echo Morrisville;;
  cary_click2gov) echo Cary;; garner_smartgov) echo Garner;; harnett_trakit) echo "Harnett County";; hs_cityview) echo "Holly Springs";; wakeforest_geocivix) echo "Wake Forest";; *) echo "Wake County";; esac; }
P="$(cat v13/premapped.arg)"
# 0315: own source names, same authority as the v13 recheck rows (so a repeat of a v13 recheck row is caught by dedupe 2)
for f in "$R"/candidates-recheck-*.ndjson; do s=$(basename "$f" .ndjson); s=${s#candidates-recheck-}; P="$P,$f:recheck0315_$s:$(jur $s):recheck_$s"; done
dj() { case $1 in dfill_raleigh_open_data) echo Raleigh;; dfill_apex_co) echo Apex;; dfill_cary_*) echo Cary;; dfill_hs_portal) echo "Holly Springs";; *) echo "Wake County";; esac; }
for f in v14/candidates-dfill_*.ndjson; do s=$(basename "$f" .ndjson); s=${s#candidates-}; P="$P,$f:$s:$(dj $s):$s"; done
echo "$P" > v14/premapped.arg
mkdir -p "$W"; echo "== transform $MODE $(date -u +%FT%TZ)"
node --max-old-space-size=12000 scripts/transform.mjs $MODE "$W" --links work/links-v3.json --garner garner/permits.ndjson --hs-older holly-springs --hs-v9 holly-springs-v9 --cary cary/candidates.ndjson --wake-repin wake-county-repin/links.json --raleigh-building raleigh-xlsx/candidates.ndjson --esuite esuite/candidates-v8.ndjson --energov energov/candidates-v9.ndjson --archive ../track-e/v9/candidates-cary_archive.ndjson,../track-e/v9/candidates-cary_inspections.ndjson,../track-e/v9/candidates-morrisville.ndjson,../track-e/v12/candidates-approved-archive.ndjson --premapped "$P" --units v12/unit-links.ndjson --unit-cache v12/unit-cache --relink v12/relink.json --extra-parcels v12/extra-parcels.ndjson > logs/transform-$MODE-v14.log 2>&1 || { echo "transform failed"; tail -5 logs/transform-$MODE-v14.log; exit 1; }
tail -3 logs/transform-$MODE-v14.log
[ "$MODE" = plan ] && { python3 -I -c "import json; d=json.load(open('$W/plan.json')); print(json.dumps({k: d[k] for k in ('published_properties','new_permits','properties_with_new_permits','new_properties','total_properties')}))"; exit 0; }
cd "$W"; min_free
echo "== validate $(date -u +%FT%TZ)"
$V --json validate properties --output-csv wake-property_improvement-errors.csv > validate.json 2> validate.err; echo "validate exit $?"
echo "errors: $(($(wc -l < wake-property_improvement-errors.csv) - 1))"
echo "== done $(date -u +%FT%TZ)"
