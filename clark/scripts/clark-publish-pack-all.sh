#!/usr/bin/env bash
# Clark NV (32003) Property Improvement, ALL sources (combined second PR). Reads the live manifest CIDs,
# merges every permit per parcel, validates, hashes, validates the CAR, exports tables + Atlas page,
# builds the self-contained tables CAR for Filebase S3 import, and writes the PR text.
set -euo pipefail
CLI=$HOME/oracle-tools/elephant-cli-2/elephant-cli
PUB=$HOME/oracle-runtime/data/publish/clark
county=clark; state=NV; fips=32003; group=property_improvement
IN=$PUB/input/$group; OUT=$PUB/out; P=$OUT/$county-$group
log() { echo "[$(TZ=America/Los_Angeles date '+%Y-%m-%d %H:%M %Z')] $*"; }
MANIFEST=${ELEPHANT_SCHEMA_MANIFEST_URL:-https://lexicon.elephant.xyz/api/manifest}
read PI SEED < <(curl -s "$MANIFEST" | python3 -I -c 'import json,sys; d=json.load(sys.stdin); print(d["Property_Improvement"]["ipfsCid"], d["Seed"]["ipfsCid"])')
log "live manifest: Property_Improvement $PI, Seed $SEED"
rm -rf "$IN" "$P-hashed" "$P-tables" "$P.car" "$P"-*.csv "$P-tables-export.json" "$P-hash.json" "$OUT/atlas-page" "$P-tables-full.car" "$P-upload.json" "$P-tables-upload.json" "$P-readback.json" "$PUB/trial-merge"
mkdir -p "$PUB/input" "$OUT"
log "1/6 merge all sources"
python3 -I "$HOME/oracle-runtime/scripts/clark-publish-merge-all.py" "$IN" "$PUB/input/merge-report.json" "$PI" "$SEED"
log "2/6 validate group"
"$CLI" validate "$IN" --output-csv "$P-errors.csv"
rows=$(($(wc -l < "$P-errors.csv") - 1)); [[ $rows -eq 0 ]] || { echo "STOP: $rows validation rows" >&2; exit 1; }
log "3/6 hash (packed)"
"$CLI" --json hash "$IN" --output-zip "$P-hashed" --output-csv "$P-hash.csv" --output-car "$P.car" > "$P-hash.json"
python3 -I -c 'import json,sys; j=json.load(open(sys.argv[1])); print("CAR", j["car"]["root"], j["car"]["blocks"], "blocks | properties", j["properties"]); sys.exit(0 if j["ok"] and not j["failed"] else 1)' "$P-hash.json"
log "4/6 validate CAR"
"$CLI" validate "$P.car" --output-csv "$P-car-errors.csv"
rows=$(($(wc -l < "$P-car-errors.csv") - 1)); [[ $rows -eq 0 ]] || { echo "STOP: $rows CAR validation rows" >&2; exit 1; }
log "5/6 export tables + Atlas page (base: live main page)"
mkdir -p "$OUT/atlas-page"
gh api "repos/elephant-xyz/atlas/contents/counties/$state/$county.json" -H 'Accept: application/vnd.github.raw' > "$OUT/atlas-page/$county.json"
until [[ "$(curl -s https://lexicon.elephant.xyz/api/manifest | python3 -I -c 'import json,sys; print(json.load(sys.stdin)["Property_Improvement"]["ipfsCid"])')" == "$PI" ]]; do log "waiting for lexicon.elephant.xyz to serve $PI"; sleep 60; done
env -u ELEPHANT_SCHEMA_MANIFEST_URL "$CLI" export-tables "$P.car" --output "$P-tables" --part-size 1g --output-json "$P-tables-export.json" \
  --atlas-page "$OUT/atlas-page/$county.json" --county $county --state $state --fips $fips
log "6/6 self-contained tables CAR + PR text"
python3 -I "$HOME/oracle-runtime/scripts/clark-tables-full-car.py" "$P-tables" "$P.car" "$P-tables-full.car" | tail -1
python3 -I "$HOME/oracle-runtime/scripts/clark-pr-text.py"
log "DONE: ready for upload (zsh ~/oracle-runtime/scripts/clark-upload-all-prompt.sh)"
