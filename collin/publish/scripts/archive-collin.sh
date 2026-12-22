#!/bin/bash
# Archive all Collin TX data to s3://elephant-oracle-prepare (kit PR #486 layout) with the kit's archive CLI.
# Usage: AWS_PROFILE=<prism profile> archive-collin.sh [--dry-run]
# Root-level loose files are hard-linked into a staging dir (the CLI skips symlinks); nothing is copied.
set -u
DRY=${1:-}
W="$(cd "$(dirname "$0")/../../.." && pwd)"
C="$W/collin"; RT="$W/kits/soofi-xyz-team-kit/skills/use-oracle/runtime"
ST="${STAGE:-$TMPDIR/collin-archive-stage}"; rm -rf "$ST"; mkdir -p "$ST"
stage() { local name=$1; shift; mkdir -p "$ST/$name"; for f in "$@"; do [ -e "$f" ] && ln "$f" "$ST/$name/" ; done; echo "$ST/$name"; }
up() { # source kind dir tool [extra...]
  local s=$1 k=$2 d=$3 t=$4; shift 4
  echo "### $s $k ${d#$W/}" >&2
  (cd "$RT" && npm run -s archive -- upload --state tx --county collin --source "$s" --kind "$k" --dir "$d" --tool "$t" --parallel ${PAR:-4} $DRY "$@" 2>>"${ERRLOG:-/dev/null}" | tee -a "${JSONLOG:-/dev/null}") \
    | python3 -I -c "import json,sys;j=json.load(sys.stdin);t=j['totals'];print(json.dumps({'src':'$s','kind':'$k','dir':'${d##*/}',**t,'excluded':{k:v for k,v in j['excluded'].items() if k!='examples' and v},'failed':len(j['failed'])}))"
}
D=$C/run/data; P=$D/permits-portals; B=$D/permits-bulk
# raw downloads
up cama bulk "$D/roll" "Collin CAD open-data roll (Socrata pages)"
up gis-parcels bulk "$D/gis" "Collin CAD GIS parcel pages"
up permits-collin-cad bulk "$D/permits" "Collin CAD permit feed pages"
up licensing bulk "$(stage licensing "$D"/identity/*.jsonl "$D"/identity/*.json)" "TX Comptroller + TDLR snapshots"
for city in allen celina dallas frisco josephine lavon mckinney melissa nevada princeton prosper roysecity weston; do
  up "permits-$city" bulk "$P/$city" "city permit portal harvest ($city)"
done
up permits-mckinney bulk "$B/mckinney-archive" "Internet Archive copies of McKinney permit reports"
up permits-plano bulk "$B/plano-layer" "Plano permit GIS layer"
# derived
up permits derived "$(stage permits-linked "$P"/*.jsonl "$P"/*.json "$P"/*.bak-*)" "city permit linkage (linked.jsonl + backups)" --derived-from permits-allen,permits-frisco,permits-mckinney,permits-plano,cama
up permits derived "$(stage permits-bulk-rows "$B"/*.ndjson "$B"/*.json "$B"/*.csv "$B"/*.geojson)" "permit bulk rows and relink plans" --derived-from cama,gis-parcels
for s in snapshot snapshot-relink snapshot-relink-measure; do up permits derived "$B/$s" "permit bulk $s" --derived-from permits-collin-cad; done
up seeds derived "$C/run/archive" "Collin seed chunks (tar.gz)" --derived-from cama,gis-parcels
up runs derived "$C/run/state" "run state"
up runs derived "$C/run/chunks" "run chunk plans"
up runs derived "$HOME/oracle-data/data/artifacts/permits/collin" "permit source progress.json"
up logs derived "$C/run/logs" "run logs"
up logs derived "$C/publish/logs" "publish logs"
mkdir -p "$ST/publish-v1"; ln "$C"/publish/collin-property_improvement.car "$ST/publish-v1/"
split -b 2500m "$C"/publish/collin-county.car "$ST/publish-v1/collin-county.car.part-"
up publish derived "$ST/publish-v1" "v1 CARs (collin-county.car split into 2500 MiB parts; cat parts in order to restore)" --run v1
rm -rf "$ST/publish-v1"
up publish derived "$C/publish/county" "county group publish dir" --run v1
up publish derived "$C/publish/property_improvement" "property_improvement v1 publish dir" --run v1
for v in v2 v3; do
  up publish derived "$(stage publish-$v "$C"/publish/collin-property_improvement-$v.car "$C"/publish/collin-property_improvement-$v-tables-full.car)" "property_improvement $v CARs" --run $v
  up publish derived "$C/publish/property_improvement-$v" "property_improvement $v publish dir" --run $v
done
rm -rf "$ST"
