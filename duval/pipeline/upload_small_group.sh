#!/bin/bash
# Stage 2 (IPFS) for a small data group, as car-publication.md steps 5b-6 describe:
#   1. elephant-cli upload of the archive and of the tables to Filebase (Kubo RPC), each read back
#      (when Filebase refuses tables.car for blocks it links but does not hold, the same tables
#      root is imported from one self-contained CAR; see bundle-tables-car.mjs)
#   2. pin/ls must list the archive root and the tables root
#   3. the archive added as one plain file (pinned), its first 64 KiB read back from the gateway
#   4. that file CID written as the group's `car` on the local copy of the county page
# For multi-GB archives use upload_group.sh. Prints no credentials; reads them from
# FILEBASE_ENV_FILE (default ~/.config/oracle/filebase.env, mode 600, never committed).
#
# Usage: GROUP=mortgage upload_small_group.sh <pack dir>
#   <pack dir> holds <county>-<group>.car (or CAR=...), tables/, tables-export.json and the
#   county page copy written by export-tables (PAGE_FILE=..., default atlas-page-duval.json).
set -euo pipefail
PACK=${1:?pack dir}
GROUP=${GROUP:?data group, e.g. mortgage}
CAR=${CAR:-$PACK/duval-$GROUP.car}
PAGE_FILE=${PAGE_FILE:-$PACK/atlas-page-duval.json}
CLI=${ELEPHANT_CLI:-elephant-cli}
NODE=${NODE:-node}
HERE=$(cd "$(dirname "$0")" && pwd)
ENV_FILE=${FILEBASE_ENV_FILE:-$HOME/.config/oracle/filebase.env}
[ -f "$ENV_FILE" ] || { echo "no Filebase key file at $ENV_FILE"; exit 2; }
set -a; . "$ENV_FILE"; set +a
: "${FILEBASE_ACCESS_KEY:?missing in key file}" "${FILEBASE_SECRET_KEY:?missing in key file}" "${FILEBASE_BUCKET:?missing in key file}"
[ "$FILEBASE_BUCKET" = elephant-oracle-county-repair ] || { echo "bucket is not the team county bucket; stopping"; exit 3; }
API=https://rpc.filebase.io GW=https://ipfs.filebase.io
ROOT=$(jq -r .countyRoot "$PACK/tables-export.json")
TROOT=$(jq -r .root "$PACK/tables-export.json")
say() { echo "$(date -u +%T) $*"; }
TOKEN=$(printf %s "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n')
rpc() { curl -sfS -X POST -H "Authorization: Bearer $TOKEN" "$@"; }
pinned() { rpc "$API/api/v0/pin/ls?arg=$1&type=recursive" 2>/dev/null | jq -e --arg c "$1" '.Keys | has($c)' >/dev/null; }
retry() { local n; for n in 1 2 3; do "$@" && return 0; say "attempt $n failed: $*"; [ $n = 3 ] || sleep $((n * 900)); done; return 1; }  # 15, 30 min

say "1a. archive $(basename "$CAR") root $ROOT"
retry "$CLI" upload "$CAR" --api $API --gateway $GW --output-json "$PACK/upload-car.json" | tail -3
say "1b. tables root $TROOT"
tables_upload() { "$CLI" upload "$PACK/tables" --api $API --gateway $GW --output-json "$PACK/upload-tables.json" > "$PACK/upload-tables.out" 2>&1; }
if tables_upload; then
  tail -3 "$PACK/upload-tables.out"
elif grep -q "missing blocks its DAG requires" "$PACK/upload-tables.out"; then
  # Filebase dag/import refuses tables.car (one index block linking parts already added and the
  # archive root) unless the CAR itself holds every linked block. The CLI has added and checked
  # every part by now. Import one self-contained CAR with the same root instead: the index block,
  # the parts and the archive blocks, bytes copied and hash-checked (bundle-tables-car.mjs).
  tail -1 "$PACK/upload-tables.out"
  say "   importing a self-contained tables CAR (same root)"
  "$NODE" "$HERE/bundle-tables-car.mjs" --tables "$PACK/tables" --archive "$CAR" --out "$PACK/tables-import.car"
  answer=$(rpc -F "file=@$PACK/tables-import.car" "$API/api/v0/dag/import?pin-roots=true&stats=true")
  got=$(jq -rs '[.[] | .Root.Cid["/"] // empty][0]' <<<"$answer")
  pinerr=$(jq -rs '[.[] | .Root.PinErrorMsg // empty | select(. != "")][0] // ""' <<<"$answer")
  [ "$got" = "$TROOT" ] && [ -z "$pinerr" ] || { say "dag/import reported root '$got' (pin error '$pinerr'), expected $TROOT"; exit 8; }
  for table in $(jq -r '.tables | keys[]' "$PACK/tables-export.json"); do
    part=$PACK/tables/$table/part-00000.parquet; ok=0
    for n in $(seq 1 20); do curl -sfS "$GW/ipfs/$TROOT/tables/$table/parts/0/cid" | cmp -s - "$part" && { ok=1; break; }; sleep 30; done
    [ $ok = 1 ] || { say "gateway did not serve $table part 0 by path from $TROOT; stopping"; exit 8; }
  done
  say "   every part read back by path from the tables root"
  jq -n --arg api $API --arg root "$TROOT" --arg county "$ROOT" --arg gw "$GW" --arg at "$(date -u +%FT%TZ)" \
    --argjson parts "$(jq '[.tables[].parts | length] | add' "$PACK/tables-export.json")" \
    '{api:$api, root:$root, countyRoot:$county, parts:$parts, gatewayUrl:"\($gw)/ipfs/\($root)", uploadedAt:$at,
      transport:"dag/import of a self-contained CAR (bundle-tables-car.mjs); parts added by elephant-cli upload"}' > "$PACK/upload-tables.json"
else
  tail -3 "$PACK/upload-tables.out"
  retry tables_upload
  tail -3 "$PACK/upload-tables.out"
fi

say "2. pins"
for c in "$ROOT" "$TROOT"; do
  ok=0; for n in $(seq 1 20); do pinned "$c" && { ok=1; break; }; sleep 30; done
  [ $ok = 1 ] || { say "pin/ls does not list $c after 10 min; stopping"; exit 4; }
  say "   pinned $c"
done

say "3. archive as one file"
FILE_CID=$(rpc -F "file=@$CAR" "$API/api/v0/add?pin=true&cid-version=1&raw-leaves=true&chunker=size-262144" | tail -n1 | jq -r .Hash)
[ -n "$FILE_CID" ] && [ "$FILE_CID" != null ] || { say "add returned no Hash"; exit 5; }
ok=0; for n in $(seq 1 20); do pinned "$FILE_CID" && { ok=1; break; }; sleep 30; done
[ $ok = 1 ] || { say "file $FILE_CID not pinned; stopping"; exit 6; }
ok=0; for n in $(seq 1 20); do
  curl -sfS -r 0-65535 "$GW/ipfs/$FILE_CID" | cmp -s - <(head -c 65536 "$CAR") && { ok=1; break; }; sleep 30; done
[ $ok = 1 ] || { say "gateway did not serve $FILE_CID byte-identical; stopping"; exit 7; }
say "   file $FILE_CID pinned and read back"

say "4. county page copy: groups.$GROUP.car"
jq --arg g "$GROUP" --arg car "$FILE_CID" '.groups[$g].car = $car' "$PAGE_FILE" > "$PAGE_FILE.tmp" && mv "$PAGE_FILE.tmp" "$PAGE_FILE"
jq -n --arg group "$GROUP" --arg root "$ROOT" --arg tables "$TROOT" --arg car "$FILE_CID" --arg gw "$GW" --arg at "$(date -u +%FT%TZ)" \
  '{group:$group, archiveRoot:$root, tablesRoot:$tables, carFile:$car, readback:{archive:"\($gw)/ipfs/\($root)", tables:"\($gw)/ipfs/\($tables)", carFile:"\($gw)/ipfs/\($car)"}, finishedAt:$at}' \
  > "$PACK/stage2-summary.json"
say "UPLOAD DONE"; cat "$PACK/stage2-summary.json"
