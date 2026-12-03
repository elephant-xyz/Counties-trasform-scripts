#!/bin/zsh
# Denton 2026-11-30 republish, one data group per run, Elephant CLI 2 build 94db3af
# (soofi-xyz team kit v0.203.0 car-publication): validate dir -> hash (packed) -> validate CAR ->
# export-tables (updates the Atlas page) -> Filebase S3 import=car for the CAR and tables.car -> pin + gateway check.
# Usage: run-group.sh <group-key> <input group dir> <output dir>
# Keys come from publish/.env (sourced, never printed).
set -u
G=$1 IN=$2 OUT=$3
CLI=$HOME/oracle-jobs/tools/elephant-cli-v2-94db3af/elephant-cli
ATLAS=${ATLAS:-$HOME/oracle-jobs/tx-denton/pr-work/atlas}
mkdir -p $OUT && cd $OUT || exit 2
log() { echo "$(date '+%F %I:%M %p %Z') $*" | tee -a steps.log; }
log "== $G start; input $IN"
"$CLI" --version >> steps.log 2>&1

if ! grep -q "validate rc=0" steps.log; then
  caffeinate -i "$CLI" validate $IN --output-csv $G-errors.csv > $G-validate.log 2>&1; rc=$?; tail -12 $G-validate.log
  log "validate rc=$rc"; [ $rc -eq 0 ] || { log "STOP: outputs failed validation"; exit 1; }
fi
if ! grep -q "hash rc=0" steps.log; then
  rm -rf $G-hashed $G.car
  caffeinate -i "$CLI" hash $IN --output-zip ./$G-hashed --output-csv $G-hash.csv --output-car $G.car > $G-hash.log 2>&1; rc=$?; tail -6 $G-hash.log
  log "hash rc=$rc"; [ $rc -eq 0 ] || { log "STOP: hash failed"; exit 1; }
  rm -rf $G-hashed   # the CAR holds the same blocks; frees disk
fi
if ! grep -q "car validate rc=0" steps.log; then
  caffeinate -i "$CLI" validate $G.car --output-csv $G-car-errors.csv > $G-car-validate.log 2>&1; rc=$?; tail -15 $G-car-validate.log
  log "car validate rc=$rc"; [ $rc -eq 0 ] || { log "STOP: CAR failed validation"; exit 1; }
fi
if ! grep -q "export rc=0" steps.log; then
  rm -rf $G-tables
  caffeinate -i "$CLI" export-tables $G.car --output ./$G-tables --part-size 1g --output-json $G-tables-export.json \
    --atlas-page $ATLAS/counties/TX/denton.json > $G-export.log 2>&1; rc=$?; tail -6 $G-export.log
  log "export rc=$rc"; [ $rc -eq 0 ] || { log "STOP: export-tables failed"; exit 1; }
fi

[[ -n "${NOUPLOAD:-}" ]] && { log "built; upload left to publish-tables"; exit 0; }
set -a; source $HOME/oracle-jobs/tx-denton/publish/.env; set +a
export AWS_ACCESS_KEY_ID=$FILEBASE_ACCESS_KEY AWS_SECRET_ACCESS_KEY=$FILEBASE_SECRET_KEY AWS_DEFAULT_REGION=us-east-1
S3=(--endpoint-url https://s3.filebase.com --cli-read-timeout 0 --cli-connect-timeout 60)
TOKEN=$(printf '%s' "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n')
ROOT=$(python3 -I -c 'import json,sys;d=json.load(open(sys.argv[1]));print(d.get("countyRoot") or "")' $G-tables-export.json)
TABLES=$(python3 -I -c 'import json,sys;d=json.load(open(sys.argv[1]));print(d.get("root") or "")' $G-tables-export.json)
[[ -n "$ROOT" && -n "$TABLES" ]] || { log "STOP: could not read root/tables from $G-tables-export.json"; exit 1; }
log "root $ROOT tables $TABLES"
pinned() { curl -s --max-time 120 -X POST -H "Authorization: Bearer $TOKEN" "https://rpc.filebase.io/api/v0/pin/ls?arg=$1&type=recursive" \
  | python3 -I -c 'import sys,json
try: d=json.load(sys.stdin)
except Exception: sys.exit(1)
sys.exit(0 if sys.argv[1] in (d.get("Keys") or {}) else 1)' "$1"; }
wait_pin() { local i; for i in $(seq 1 $2); do pinned $1 && { log "pinned $1"; return 0; }; sleep 60; done; log "NOT pinned after $2 min: $1"; return 1; }
put() { # file key
  local size=$(stat -f %z $1)
  log "upload $1 ($size bytes, import=car) -> $2"
  aws s3 cp $1 "s3://$FILEBASE_BUCKET/$2" "${S3[@]}" --metadata import=car --expected-size $size --only-show-errors >> upload.log 2>&1 \
    || { log "STOP: upload of $1 failed (upload.log)"; return 1; }
}
# kit: one large upload at a time
LOCK=$HOME/oracle-jobs/tx-denton/publish/.upload-lock
until mkdir $LOCK 2>/dev/null; do sleep 30; done; trap 'rmdir $LOCK 2>/dev/null' EXIT
log "upload lock taken"
pinned $ROOT && log "root already pinned" || { put $G.car "import/TX-denton-$G-$ROOT.car" && wait_pin $ROOT 120 || exit 1; }
pinned $TABLES && log "tables already pinned" || { put $G-tables/tables.car "import/TX-denton-$G-tables-$TABLES.car" && wait_pin $TABLES 90 || exit 1; }
for c in $ROOT $TABLES; do
  code=$(curl -s -o /dev/null -w '%{http_code}' -r 0-0 --max-time 180 "https://ipfs.filebase.io/ipfs/$c"); log "gateway $c -> HTTP $code"
done
log "ALL UPLOADS DONE $G"
