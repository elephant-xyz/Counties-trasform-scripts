#!/usr/bin/env bash
# Clark NV tables: Filebase S3 CAR import of the self-contained tables CAR (tables blocks + every
# archive block, root = tables root), then readback of both roots, then the summary files that
# clark-atlas-entry.sh checks. Needs FILEBASE_ACCESS_KEY / FILEBASE_SECRET_KEY / FILEBASE_BUCKET.
set -euo pipefail
P=$HOME/oracle-runtime/data/publish/clark/out/clark-property_improvement
CAR=$P-tables-full.car
for v in FILEBASE_ACCESS_KEY FILEBASE_SECRET_KEY FILEBASE_BUCKET; do [[ -n "${!v:-}" ]] || { echo "STOP: export $v in this shell first" >&2; exit 2; }; done
log() { echo "[$(TZ=America/Los_Angeles date '+%Y-%m-%d %H:%M %Z')] $*"; }
CAR_ROOT=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["car"]["root"])' "$P-hash.json")
TABLES_ROOT=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["root"])' "$P-tables-export.json")
KEY="clark-nv-property_improvement-tables-$TABLES_ROOT.car"
log "S3 CAR import $(du -h "$CAR" | cut -f1) -> s3://$FILEBASE_BUCKET/$KEY (root $TABLES_ROOT)"
AWS_ACCESS_KEY_ID=$FILEBASE_ACCESS_KEY AWS_SECRET_ACCESS_KEY=$FILEBASE_SECRET_KEY AWS_DEFAULT_REGION=us-east-1 \
  aws --endpoint-url https://s3.filebase.com s3 cp "$CAR" "s3://$FILEBASE_BUCKET/$KEY" --metadata import=car --only-show-errors
CID=$(AWS_ACCESS_KEY_ID=$FILEBASE_ACCESS_KEY AWS_SECRET_ACCESS_KEY=$FILEBASE_SECRET_KEY AWS_DEFAULT_REGION=us-east-1 \
  aws --endpoint-url https://s3.filebase.com s3api head-object --bucket "$FILEBASE_BUCKET" --key "$KEY" --query 'Metadata.cid' --output text)
log "Filebase reports cid $CID"
[[ "$CID" == "$TABLES_ROOT" || "$CID" == "None" ]] || { echo "STOP: Filebase cid $CID != tables root $TABLES_ROOT" >&2; exit 1; }
printf '{"method":"filebase-s3-import-car","bucket":"%s","key":"%s","root":"%s","countyRoot":"%s","uploadedAt":"%s"}\n' \
  "$FILEBASE_BUCKET" "$KEY" "$TABLES_ROOT" "$CAR_ROOT" "$(date -u +%FT%TZ)" > "$P-tables-upload.json"
verify() { # root block bytes from the gateway must be served (HTTP 200) for the root
  local code; code=$(curl -s -o /dev/null -w '%{http_code}' -m 120 "https://ipfs.filebase.io/ipfs/$1?format=raw")
  echo "  $1 -> HTTP $code"; [[ "$code" == 200 ]]
}
for i in 1 2 3 4 5 6 7 8 9 10; do
  log "readback (try $i)"
  if verify "$CAR_ROOT" && verify "$TABLES_ROOT"; then
    printf '{"archiveRoot":"%s","tablesRoot":"%s","verifiedAt":"%s","gateways":"https://ipfs.filebase.io"}\n' "$CAR_ROOT" "$TABLES_ROOT" "$(date -u +%FT%TZ)" > "$P-readback.json"
    log "DONE: both roots served. Next: bash ~/oracle-runtime/scripts/clark-atlas-entry.sh"; exit 0
  fi
  sleep 30
done
echo "STOP: roots not served yet" >&2; exit 1
