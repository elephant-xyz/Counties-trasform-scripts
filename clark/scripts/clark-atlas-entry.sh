#!/usr/bin/env bash
# Clark NV (32003): after clark-publish-upload.sh read both roots back, write the
# property_improvement entry on counties/NV/clark.json and stage it. Never commits or pushes.
# The page is written only by `elephant-cli export-tables --atlas-page` (never by hand).
set -euo pipefail

CLI=${CLI:-$HOME/oracle-tools/elephant-cli-2/elephant-cli}
PUB=${PUB:-$HOME/oracle-runtime/data/publish/clark}
county=clark; state=NV; fips=32003; group=property_improvement
P=$PUB/out/$county-$group
ATLAS=$PUB/atlas
PAGE=counties/$state/$county.json
log() { echo "[$(TZ=America/Los_Angeles date '+%Y-%m-%d %H:%M %Z')] $*"; }

for f in "$P-upload.json" "$P-tables-upload.json" "$P-readback.json" "$P-hash.json" "$P-tables-export.json"; do
  [[ -s "$f" ]] || { echo "STOP: missing $f (run clark-publish-upload.sh first)" >&2; exit 2; }
done
CAR_ROOT=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["car"]["root"])' "$P-hash.json")
TABLES_ROOT=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["root"])' "$P-tables-export.json")
python3 -I - "$P-upload.json" "$CAR_ROOT" "$P-tables-upload.json" "$TABLES_ROOT" "$P-readback.json" <<'PY'
import json, sys
for path, root in ((sys.argv[1], sys.argv[2]), (sys.argv[3], sys.argv[4])):
    if root not in open(path).read(): sys.exit(f"STOP: {path} does not name {root}")
rb = json.load(open(sys.argv[5]))
if rb["archiveRoot"] != sys.argv[2] or rb["tablesRoot"] != sys.argv[4]: sys.exit("STOP: readback roots differ")
PY

cd "$ATLAS"
git fetch -q origin main
git switch -q publish/nv-clark-permits 2>/dev/null || git switch -q -c publish/nv-clark-permits origin/main
[[ -z "$(git status --porcelain)" ]] || { echo "STOP: atlas clone has uncommitted changes" >&2; git status --short; exit 2; }
ahead=$(git rev-list --count origin/main..HEAD)
[[ "$ahead" -eq 0 ]] || { echo "STOP: publish/nv-clark-permits already has $ahead local commit(s)" >&2; exit 2; }
git reset -q --hard origin/main      # follow the current main (nothing local to lose, checked above)
mkdir -p "counties/$state"

if git cat-file -e "origin/main:$PAGE" 2>/dev/null; then
  # Another group was merged for Clark (e.g. county); let export-tables add ours beside it.
  log "$PAGE exists on main; re-exporting onto it (tables are deterministic)"
  TMP=$PUB/tmp-tables-reexport; rm -rf "$TMP"
  "$CLI" export-tables "$P.car" --output "$TMP" --part-size 1g --output-json "$TMP.json" \
    --atlas-page "$PAGE" --county $county --state $state --fips $fips
  r=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["root"])' "$TMP.json")
  rm -rf "$TMP" "$TMP.json"
  [[ "$r" == "$TABLES_ROOT" ]] || { echo "STOP: re-export tables root $r != uploaded $TABLES_ROOT" >&2; git checkout -- "$PAGE"; exit 1; }
else
  cp "$PUB/out/atlas-page/$county.json" "$PAGE"    # written by export-tables in clark-publish-pack.sh
fi

python3 -I - "$PAGE" "$CAR_ROOT" "$TABLES_ROOT" <<'PY'
import json, sys
g = json.load(open(sys.argv[1]))["groups"]["property_improvement"]
assert g["cid"] == sys.argv[2] and g["tables"] == sys.argv[3], g
import urllib.request
live = json.load(urllib.request.urlopen("https://lexicon.elephant.xyz/api/manifest", timeout=60))["Property_Improvement"]["ipfsCid"]
assert g["schema"] == live, (g, live)
print("page entry:", json.dumps(g))
PY
changed=$(git status --porcelain -uall | awk '{print $2}')
[[ "$changed" == "$PAGE" ]] || { echo "STOP: changes outside $PAGE: $changed" >&2; exit 1; }
git add "$PAGE"
git diff --cached --stat
log "staged $PAGE on publish/nv-clark-permits. Next: the commit/push/gh pr create block in $PUB/PR-COMMAND.md"
