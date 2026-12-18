#!/bin/zsh
# Upload the LA county archive and tables to Filebase the way the Atlas publish workflow does
# (S3 endpoint, object metadata import=car, which makes Filebase import the CAR and pin its root).
# The RPC dag/import path returned 502 on 2026-11-21 (Atlas dropped it on 2026-11-13 for the same reason).
#   1. county CAR as a plain file      -> its file CID is the Atlas page's `car`
#   2. server-side copy with import=car -> pins the county root (`cid`)
#   3. tables-full CAR with import=car  -> pins the tables root (`tables`); it holds the tables block,
#      every Parquet part and the archive's blocks, because Filebase pins only a complete DAG
#   4. check pins (pin/ls) and the public gateway
# Asks for the keys in the terminal (typing hidden for the two keys); never prints them. Rerun to resume.
set -u
cd "$(dirname "$0")"
ask() {
  local name=$1 label=$2 hidden=$3 val=""
  while [[ -z "$val" || "$val" == "..." ]]; do
    if [[ $hidden == 1 ]]; then read -rs "val?$label: "; echo; else read -r "val?$label: "; fi
    val=${val## }; val=${val%% }
  done
  export $name="$val"
}
[[ -z "${FILEBASE_ACCESS_KEY:-}" || "${FILEBASE_ACCESS_KEY:-}" == "..." ]] && ask FILEBASE_ACCESS_KEY "Filebase access key" 1
[[ -z "${FILEBASE_SECRET_KEY:-}" || "${FILEBASE_SECRET_KEY:-}" == "..." ]] && ask FILEBASE_SECRET_KEY "Filebase secret key" 1
[[ -z "${FILEBASE_BUCKET:-}" || "${FILEBASE_BUCKET:-}" == "..." ]] && ask FILEBASE_BUCKET "Filebase bucket name" 0
export AWS_ACCESS_KEY_ID=$FILEBASE_ACCESS_KEY AWS_SECRET_ACCESS_KEY=$FILEBASE_SECRET_KEY AWS_DEFAULT_REGION=us-east-1
S3=(--endpoint-url https://s3.filebase.com --cli-read-timeout 0 --cli-connect-timeout 60)
if ! aws s3api head-bucket --bucket "$FILEBASE_BUCKET" "${S3[@]}" >/dev/null 2>&1; then
  echo "Filebase did not accept those keys for bucket '$FILEBASE_BUCKET'. Nothing was uploaded. Rerun and try again."; exit 1
fi
echo "Keys accepted by Filebase. Starting the upload (a few hours; you can leave it running)."

ROOT=baguqeeraztoidv6d2kcko4vdk3fbgziydky63srg3dxdrrdksantyydrmzja
TABLES=baguqeeraptqpvzqhsf22l6hwnfpj7eat7rahoiomayxm5fukntr3bb7tunuq
FILE_KEY="car-files/CA-los-angeles-county-$ROOT.car"
IMPORT_KEY="import/CA-los-angeles-county-$ROOT.car"
TABLES_KEY="import/CA-los-angeles-county-tables-full-$TABLES.car"
TOKEN=$(printf '%s' "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n')
log() { echo "$(date '+%F %T %Z') $*" | tee -a steps.log; }
cid_of() { aws s3api head-object --bucket "$FILEBASE_BUCKET" --key "$1" "${S3[@]}" --query 'Metadata.Cid || Metadata.cid' --output text 2>/dev/null; }
# Pinned only when pin/ls lists the CID under Keys (an error such as "not pinned" also names the CID).
pinned() { curl -s --max-time 120 -X POST -H "Authorization: Bearer $TOKEN" "https://rpc.filebase.io/api/v0/pin/ls?arg=$1&type=recursive" \
  | python3 -c 'import sys,json
try: d=json.load(sys.stdin)
except Exception: sys.exit(1)
sys.exit(0 if sys.argv[1] in (d.get("Keys") or {}) else 1)' "$1"; }
wait_pin() { # root, minutes
  local i; for i in $(seq 1 $2); do pinned $1 && { log "pinned $1"; return 0; }; sleep 60; done
  log "NOT pinned after $2 min: $1"; return 1
}

size_of() { aws s3api head-object --bucket "$FILEBASE_BUCKET" --key "$1" "${S3[@]}" --query 'ContentLength' --output text 2>/dev/null; }
# Filebase sets the cid metadata after it finishes processing a large multipart upload: wait for it.
wait_cid() { # key, minutes
  local i c; for i in $(seq 1 $2); do c=$(cid_of "$1"); [[ -n "$c" && "$c" != "None" ]] && { echo "$c"; return 0; }; sleep 60; done; return 1
}

# 1. County CAR as a plain file (its CID is the page's `car`). Skip the upload if the full object is already there.
if [[ "$(size_of "$FILE_KEY")" != "22728403265" ]]; then
  log "upload county CAR file start (22.7 GB) -> $FILE_KEY"
  aws s3 cp los-angeles-county.car "s3://$FILEBASE_BUCKET/$FILE_KEY" "${S3[@]}" --expected-size 22728403265 --only-show-errors > upload-carfile.log 2>&1 \
    || { log "upload county CAR file FAILED (see upload-carfile.log)"; exit 1; }
else
  log "county CAR file already in the bucket (22,728,403,265 bytes); waiting for its CID"
fi
# The `car` field is optional (it only speeds up Atlas's checks). If Filebase gives no CID, go on without it.
CARCID=$(wait_cid "$FILE_KEY" 30) || { CARCID=""; aws s3api head-object --bucket "$FILEBASE_BUCKET" --key "$FILE_KEY" "${S3[@]}" > carfile-head.json 2>&1; log "county CAR file: no CID from Filebase yet; continuing without car (object metadata saved to carfile-head.json)"; }
[[ -n "$CARCID" && ! -s car-file.json ]] && { echo "{\"car\": \"$CARCID\", \"key\": \"$FILE_KEY\"}" > car-file.json; log "county CAR file: car $CARCID"; }

# 2. Server-side copy under import/ with import=car: Filebase imports it and pins the county root.
if ! pinned $ROOT; then
  if [[ "$(size_of "$IMPORT_KEY")" != "22728403265" ]]; then
    log "upload county CAR start (22.7 GB, import=car) -> $IMPORT_KEY"
    # A server-side copy this large is multipart, and Filebase's UploadPartCopy reply has no ETag (aws cli fails), so upload it again.
    aws s3 cp los-angeles-county.car "s3://$FILEBASE_BUCKET/$IMPORT_KEY" "${S3[@]}" --metadata import=car --expected-size 22728403265 --only-show-errors > upload-import.log 2>&1 \
      || { log "import county CAR FAILED (see upload-import.log)"; exit 1; }
  fi
  wait_pin $ROOT 90 || exit 1
else
  log "county root already pinned"
fi

# 3. Tables-full CAR (built and checked locally), import=car.
if ! pinned $TABLES; then
  until grep -q "tables-full CAR check exit=" steps.log; do sleep 60; done
  grep -q "tables-full CAR check exit=0" steps.log || { log "tables-full CAR did not pass its check; not uploading"; exit 1; }
  SIZE=$(stat -f %z los-angeles-county-tables-full.car)
  if [[ "$(size_of "$TABLES_KEY")" != "$SIZE" ]]; then
    log "upload tables-full CAR start ($SIZE bytes, import=car) -> $TABLES_KEY"
    aws s3 cp los-angeles-county-tables-full.car "s3://$FILEBASE_BUCKET/$TABLES_KEY" "${S3[@]}" --metadata import=car --expected-size $SIZE --only-show-errors > upload-tables-full.log 2>&1 \
      || { log "upload tables-full CAR FAILED (see upload-tables-full.log)"; exit 1; }
  fi
  wait_pin $TABLES 90 || exit 1
else
  log "tables root already pinned"
fi

# 4. Public gateway read-back.
for c in $ROOT $TABLES $(python3 -c 'import json;print(json.load(open("car-file.json"))["car"])' 2>/dev/null); do
  code=$(curl -s -o /dev/null -w '%{http_code}' -r 0-0 --max-time 180 "https://ipfs.filebase.io/ipfs/$c")
  log "gateway $c -> HTTP $code"
done
log "ALL UPLOADS DONE"
