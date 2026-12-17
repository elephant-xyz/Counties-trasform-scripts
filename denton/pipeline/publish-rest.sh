#!/bin/zsh
# Denton 2026-11-30: finish both uploads one at a time (kit: one large upload at a time).
# County CAR upload is already running (aws pid passed as $1). Then: permits CAR (S3 import=car),
# both tables folders with elephant-cli upload (parts + tables.car), pin checks, gateway readback.
set -u
AWSPID=$1
P=$HOME/oracle-jobs/tx-denton/publish
CLI=$HOME/oracle-jobs/tools/elephant-cli-v2-94db3af/elephant-cli
C=$P/county-pub-v051 R=$P/permits-pub-v7
CROOT=baguqeera2rcgpu4o6gdflzcca37ppcuxmh6dbzdn2tv3beedmggzlfplqmga CTAB=baguqeerabcoxbgopmitejyuiebyxrvlsbmvaldvbtq7qxovag4dpehr3r7sq
PROOT=baguqeerajl5ph43hzndatbyw2iyeercw5mfwbvq2r6kgxwas5pogbkf3rirq PTAB=baguqeerazv4bvqknrnipazsz4pkvw3lpkzb4khbigvpitvi3rl3t54m6bisq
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
wait_pin() { local i; for i in $(seq 1 $2); do pinned $1 && { log "pinned $1"; return 0; }; sleep 60; done; log "NOT pinned after $2 min: $1"; return 1; }
size_of() { aws s3api head-object --bucket "$FILEBASE_BUCKET" --key "$1" "${S3[@]}" --query 'ContentLength' --output text 2>/dev/null; }
gw() { local code=$(curl -s -o /dev/null -w '%{http_code}' -r 0-0 --max-time 180 "https://ipfs.filebase.io/ipfs/$1"); log "gateway $1 -> HTTP $code"; }

log "waiting for County CAR upload (aws pid $AWSPID)"
while kill -0 $AWSPID 2>/dev/null; do sleep 20; done
CKEY=import/TX-denton-county-$CROOT.car
[[ "$(size_of $CKEY)" == "$(stat -f %z $C/county.car)" ]] && log "County CAR in bucket, full size" || { log "STOP: County CAR size in bucket differs"; exit 1; }

PKEY=import/TX-denton-property_improvement-$PROOT.car
if ! pinned $PROOT && [[ "$(size_of $PKEY)" != "$(stat -f %z $R/property_improvement.car)" ]]; then
  log "upload permits CAR ($(stat -f %z $R/property_improvement.car) bytes) -> $PKEY"
  aws s3 cp $R/property_improvement.car "s3://$FILEBASE_BUCKET/$PKEY" "${S3[@]}" --metadata import=car --only-show-errors >> $P/publish-rest-aws.log 2>&1 \
    || { log "STOP: permits CAR upload failed"; exit 1; }
fi
for t in "$C/county-tables $CTAB" "$R/property_improvement-tables $PTAB"; do
  dir=${t% *}; root=${t#* }
  log "upload tables $dir"
  for try in 1 2 3; do
    "$CLI" upload $dir --api https://rpc.filebase.io --output-json $dir-upload.json >> $P/publish-rest-cli.log 2>&1 && { log "tables upload ok ($root)"; break; }
    log "tables upload try $try failed (see publish-rest-cli.log)"; sleep 60
  done
done
wait_pin $CROOT 120; wait_pin $PROOT 90
for c in $CROOT $CTAB $PROOT $PTAB; do gw $c; done
log "PUBLISH-REST DONE"
