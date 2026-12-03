#!/usr/bin/env bash
# Clark NV (32003) Property Improvement: one command to (re)pack the county archive.
#   link input (hard links) -> validate -> hash (packed) -> validate CAR -> export-tables
# Re-run after clark-unincorporated/group is refreshed: bash clark-publish-pack.sh
# Override any source with LV_DIR / MESQUITE_DIR / BOULDER_DIR / UNINC_DIR.
# Writes only under $PUB; sources are read-only (hard links, never edited in place).
set -euo pipefail

CLI=${CLI:-$HOME/oracle-tools/elephant-cli-2/elephant-cli}
T=$HOME/oracle-runtime/data/transforms/clark/full-20261128-permits
PUB=${PUB:-$HOME/oracle-runtime/data/publish/clark}
LV_DIR=${LV_DIR:-$T/las-vegas-v2}
MESQUITE_DIR=${MESQUITE_DIR:-$T/mesquite}
BOULDER_DIR=${BOULDER_DIR:-$T/boulder-city}
UNINC_DIR=${UNINC_DIR:-$T/clark-unincorporated/group}
county=clark; state=NV; fips=32003; group=property_improvement
MIN_FREE_GB=${MIN_FREE_GB:-5}
EST_GB=${EST_GB:-5}          # CAR + hashed ZIPs + tables, measured ~2 GB on 2026-11-29

IN=$PUB/input/$group
OUT=$PUB/out
P=$OUT/$county-$group
mkdir -p "$PUB/input" "$OUT"
export COLLISION_KEEP=${COLLISION_KEEP:-$PUB/collision-keep.csv}

free_gb() { df -g "$PUB" | awk 'NR==2{print $4}'; }
need() { local f; f=$(free_gb); if (( f - $1 < MIN_FREE_GB )); then echo "STOP: ${f} GB free, step needs ~$1 GB and must leave ${MIN_FREE_GB} GB" >&2; exit 3; fi; }
log() { echo "[$(TZ=America/Los_Angeles date '+%Y-%m-%d %H:%M %Z')] $*"; }

log "CLI: $("$CLI" --version) (expect build 94db3af)"
# Clear this script's own previous outputs first so a re-pack never doubles disk use.
rm -rf "$IN" "$P-hashed" "$P-tables" "$P.car" "$P"-*.csv "$P-tables-export.json" "$P-hash.json" "$OUT/atlas-page"
need "$EST_GB"

log "1/5 merge every permit per parcel into one zip per APN (live lexicon)"
python3 -I "$HOME/oracle-runtime/scripts/clark-publish-merge-multi.py" "$IN" "$PUB/input/merge-report.json"
python3 -I - <<'PY'
import json,urllib.request
m=json.load(urllib.request.urlopen("https://lexicon.elephant.xyz/api/manifest",timeout=60))
want={"Property_Improvement":"bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu","Seed":"bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"}
bad={k:m[k]["ipfsCid"] for k,v in want.items() if m[k]["ipfsCid"]!=v}
if bad: raise SystemExit(f"STOP: live manifest moved again: {bad}")
print("live manifest matches the build CIDs")
PY

log "2/5 validate group"
"$CLI" validate "$IN" --output-csv "$P-errors.csv"
rows=$(($(wc -l < "$P-errors.csv") - 1)); [[ $rows -eq 0 ]] || { echo "STOP: $rows validation rows" >&2; exit 1; }

log "3/5 hash (packed)"
need 2
"$CLI" --json hash "$IN" --output-zip "$P-hashed" --output-csv "$P-hash.csv" --output-car "$P.car" > "$P-hash.json"
python3 -I -c 'import json,sys; j=json.load(open(sys.argv[1])); print("CAR written:", j["car"]["path"], j["car"]["blocks"], "blocks, root", j["car"]["root"], "| properties", j["properties"], "packed", j["packed"], "not_packed", j["not_packed"]); sys.exit(0 if j["ok"] and not j["failed"] else 1)' "$P-hash.json"

log "4/5 validate CAR"
"$CLI" validate "$P.car" --output-csv "$P-car-errors.csv"

log "5/5 export tables + staged Atlas page"
need 1
mkdir -p "$OUT/atlas-page"
# The live Atlas page (if one exists on main) is the base, so other groups are kept.
if gh api "repos/elephant-xyz/atlas/contents/counties/$state/$county.json" -H 'Accept: application/vnd.github.raw' > "$OUT/atlas-page/$county.json.base" 2>/dev/null; then
  cp "$OUT/atlas-page/$county.json.base" "$OUT/atlas-page/$county.json"
fi
rm -f "$OUT/atlas-page/$county.json.base"
"$CLI" export-tables "$P.car" --output "$P-tables" --part-size 1g --output-json "$P-tables-export.json" \
  --atlas-page "$OUT/atlas-page/$county.json" --county $county --state $state --fips $fips

du -sh "$P.car" "$P-tables" "$P-hashed"
log "done. free: $(free_gb) GB. Next: bash ~/oracle-runtime/scripts/clark-publish-upload.sh"
