#!/bin/zsh
# Denton 2026-11-30: tables-full CARs (tables block + every Parquet part + the archive it points at, built by
# atlas/local-la-tables-car.tmp.mjs) as Filebase S3 import=car, one at a time; pin checks; gateway readback;
# then the County CAR as a plain file (Atlas `car`). Keys from .env, never printed.
set -u
P=$HOME/oracle-jobs/tx-denton/publish
C=$P/county-pub-v051b R=$P/permits-pub-v8
rootof() { python3 -I -c 'import json,sys;d=json.load(open(sys.argv[1]));print(d[sys.argv[2]])' $1 $2; }
waitfile() { until [[ -f $1 ]] && ! pgrep -f "$(basename $1)" >/dev/null; do sleep 20; done; }
waitfile $C/county-tables-export.json
CROOT=$(rootof $C/county-tables-export.json countyRoot) CTAB=$(rootof $C/county-tables-export.json root)
log() { echo "$(date '+%F %I:%M %p %Z') $*" | tee -a $P/publish-rest.log; }
set -a; source $P/.env; set +a
export AWS_ACCESS_KEY_ID=$FILEBASE_ACCESS_KEY AWS_SECRET_ACCESS_KEY=$FILEBASE_SECRET_KEY AWS_DEFAULT_REGION=us-east-1
S3=(--endpoint-url https://s3.filebase.com --cli-read-timeout 0 --cli-connect-timeout 60)
TOKEN=$(printf '%s' "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n')
pinned() { curl -s --max-time 120 -X POST -H "Authorization: Bearer $TOKEN" "https://rpc.filebase.io/api/v0/pin/ls?arg=$1&type=recursive" \
  | python3 -I -c 'import sys,json
try: d=json.load(sys.stdin)
except Exception: sys.exit(1)
sys.exit(0 if sys.argv[1] in (d.get("Keys") or {}) else 1)' "$1"; }
wait_pin() { local i; for i in $(seq 1 $2); do pinned $1 && { log "pinned $1"; return 0; }; sleep 30; done; log "NOT pinned after $2 checks: $1"; return 1; }
size_of() { aws s3api head-object --bucket "$FILEBASE_BUCKET" --key "$1" "${S3[@]}" --query 'ContentLength' --output text 2>/dev/null; }
put() { # file key [import]
  local size=$(stat -f %z $1)
  [[ "$(size_of $2)" == "$size" ]] && { log "already in bucket: $2"; return 0; }
  log "upload $1 ($size bytes) -> $2"
  if [[ ${3:-} == import ]]; then
    aws s3 cp $1 "s3://$FILEBASE_BUCKET/$2" "${S3[@]}" --metadata import=car --expected-size $size --only-show-errors >> $P/publish-rest-aws.log 2>&1
  else
    aws s3 cp $1 "s3://$FILEBASE_BUCKET/$2" "${S3[@]}" --expected-size $size --only-show-errors >> $P/publish-rest-aws.log 2>&1
  fi || { log "STOP: upload of $1 failed"; exit 1; }
}
gw() { local code=$(curl -s -o /dev/null -w '%{http_code}' -r 0-0 --max-time 300 "https://ipfs.filebase.io/ipfs/$1"); log "gateway $1 -> HTTP $code"; }

log "County root $CROOT tables $CTAB"
put $C/county.car import/TX-denton-county-$CROOT.car import
waitfile $R/property_improvement-tables-export.json
PROOT=$(rootof $R/property_improvement-tables-export.json countyRoot) PTAB=$(rootof $R/property_improvement-tables-export.json root)
log "permits root $PROOT tables $PTAB"
put $R/property_improvement.car import/TX-denton-property_improvement-$PROOT.car import
until grep -q "REBUILD DONE" $P/rebuild-chain.log; do grep -q STOP $P/rebuild-chain.log && { log "STOP: rebuild chain stopped"; exit 1; }; sleep 20; done
put $R/property_improvement-tables-full.car import/TX-denton-property_improvement-tables-full-$PTAB.car import
put $C/county-tables-full.car import/TX-denton-county-tables-full-$CTAB.car import
wait_pin $CROOT 120 || exit 1
wait_pin $PROOT 120 || exit 1
wait_pin $PTAB 120 || exit 1
wait_pin $CTAB 180 || exit 1
for c in $CROOT $CTAB $PROOT $PTAB; do gw $c; done
log "TABLES DONE"
echo "{\"county\": [\"$CROOT\", \"$CTAB\"], \"property_improvement\": [\"$PROOT\", \"$PTAB\"]}" > $P/roots-v8.json

KEY=car-files/TX-denton-county-$CROOT.car
put $C/county.car $KEY
for i in $(seq 1 40); do
  CID=$(aws s3api head-object --bucket $FILEBASE_BUCKET --key $KEY "${S3[@]}" --query 'Metadata.cid || Metadata.Cid' --output text 2>/dev/null)
  [[ -n "$CID" && "$CID" != "None" ]] && break; sleep 30
done
[[ -n "$CID" && "$CID" != "None" ]] || { log "STOP: no CID for CAR file yet"; exit 1; }
echo "{\"car\": \"$CID\", \"key\": \"$KEY\"}" > $C/car-file.json
gw $CID
log "CARFILE DONE car=$CID"
