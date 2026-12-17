#!/usr/bin/env bash
# Clark NV (32003) Property Improvement: upload the CAR and the tables to Filebase, then read
# both roots back from public gateways (kit 0.203.0 car-publication.md, step 5b).
# Run in your own shell with FILEBASE_ACCESS_KEY, FILEBASE_SECRET_KEY, FILEBASE_BUCKET exported
# (team bucket: elephant-oracle-county-repair). The keys are never printed or written.
# Then: bash ~/oracle-runtime/scripts/clark-atlas-entry.sh
set -euo pipefail

CLI=${CLI:-$HOME/oracle-tools/elephant-cli-2/elephant-cli}
PUB=${PUB:-$HOME/oracle-runtime/data/publish/clark}
county=clark; group=property_improvement
P=$PUB/out/$county-$group
API=https://rpc.filebase.io
GATEWAYS=${GATEWAYS:-"https://ipfs.filebase.io https://ipfs.io https://dweb.link https://gateway.pinata.cloud"}
log() { echo "[$(TZ=America/Los_Angeles date '+%Y-%m-%d %H:%M %Z')] $*"; }

for v in FILEBASE_ACCESS_KEY FILEBASE_SECRET_KEY FILEBASE_BUCKET; do
  [[ -n "${!v:-}" ]] || { echo "STOP: export $v in this shell first" >&2; exit 2; }
done
for f in "$P.car" "$P-hash.json" "$P-tables-export.json" "$P-tables/tables.car"; do
  [[ -s "$f" ]] || { echo "STOP: missing $f (run clark-publish-pack.sh)" >&2; exit 2; }
done
CAR_ROOT=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["car"]["root"])' "$P-hash.json")
TABLES_ROOT=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["root"])' "$P-tables-export.json")
log "CLI $("$CLI" --version); archive root $CAR_ROOT; tables root $TABLES_ROOT; api $API"

log "upload CAR ($(du -h "$P.car" | cut -f1))"
"$CLI" upload "$P.car" --api "$API" --output-json "$P-upload.json"
log "upload tables ($(du -sh "$P-tables" | cut -f1))"
"$CLI" upload "$P-tables" --api "$API" --output-json "$P-tables-upload.json"

# The upload summaries must name the same roots the archive and the tables index declare.
python3 -I - "$P-upload.json" "$CAR_ROOT" "$P-tables-upload.json" "$TABLES_ROOT" <<'PY'
import sys
for path, root in ((sys.argv[1], sys.argv[2]), (sys.argv[3], sys.argv[4])):
    if root not in open(path).read():
        sys.exit(f"STOP: {path} does not name root {root}")
print("upload summaries name the expected roots")
PY

# Read each root block back from public gateways; its bytes must hash to the CID's digest.
verify() {  # cid -> 0 when at least two gateways serve matching bytes
  local cid=$1 ok=0 gw tmp
  tmp=$(mktemp)
  for gw in $GATEWAYS; do
    if curl -fsS --max-time 120 -H 'Accept: application/vnd.ipld.raw' -o "$tmp" "$gw/ipfs/$cid?format=raw" &&
       python3 -I - "$cid" "$tmp" <<'PY'
import base64, hashlib, sys
cid, path = sys.argv[1], sys.argv[2]
s = cid[1:].upper(); b = base64.b32decode(s + "=" * (-len(s) % 8))
def varint(b, i):
    n = s = 0
    while True:
        x = b[i]; n |= (x & 0x7F) << s; i += 1; s += 7
        if x < 0x80: return n, i
v, i = varint(b, 0); codec, i = varint(b, i); code, i = varint(b, i); ln, i = varint(b, i)
assert v == 1 and code == 0x12 and ln == 32, "expected CIDv1 sha2-256"
sys.exit(0 if hashlib.sha256(open(path, "rb").read()).digest() == b[i:i + ln] else 1)
PY
    then echo "  ok   $gw/ipfs/$cid"; ok=$((ok + 1)); else echo "  miss $gw/ipfs/$cid"; fi
  done
  rm -f "$tmp"
  (( ok >= 2 ))
}

readback() {
  local delays=(0 900 1800 3600) d   # retry at 15, 30 and 60 minutes (pipeline-reporting.md)
  for d in "${delays[@]}"; do
    (( d > 0 )) && { log "readback incomplete; retrying in $((d / 60)) min"; sleep "$d"; }
    log "readback archive root"; if verify "$CAR_ROOT"; then
      log "readback tables root"; verify "$TABLES_ROOT" && return 0
    fi
  done
  return 1
}
if readback; then
  log "both roots read back from public gateways"
  printf '{"archiveRoot":"%s","tablesRoot":"%s","verifiedAt":"%s","gateways":"%s"}\n' \
    "$CAR_ROOT" "$TABLES_ROOT" "$(date -u +%FT%TZ)" "$GATEWAYS" > "$P-readback.json"
  log "next: bash ~/oracle-runtime/scripts/clark-atlas-entry.sh"
else
  echo "STOP: roots not served by two public gateways after the 60-minute retry; do not open the Atlas PR" >&2
  exit 1
fi
