#!/bin/zsh
# Denton 2026-11-30 County v0.5.2: v0.5.1b group (372,609) + 6,340 certified accounts with no situs (NOSITUS v1, no
# address record) + 8,864 public accounts created after certification (DCAD nightly roll, NIGHTLY-NEW v1).
# Only accounts still in the 11-30 nightly roll are kept (CURRENT-ROLL v1).
# Build -> County pipeline -> tables-full CAR -> Filebase import=car uploads + pins -> CAR file (Atlas `car`).
# Writes county-entry-v052.json (cid, tables, car) for the Atlas page. Keys from .env, never printed.
set -u
P=$HOME/oracle-jobs/tx-denton/publish
G=$P/county-v052/group CO=$P/county-pub-v052
log() { echo "$(date '+%F %I:%M %p %Z') $*" | tee -a $P/county-v052.log; }
until grep -q '"transformed"' $P/county-nositus/summary.json 2>/dev/null; do
  pgrep -f "county-nositus" >/dev/null || { log "STOP: no-situs transform not running and no summary"; exit 1; }; sleep 30; done
grep -q '"error"' $P/county-nositus/summary.json && { log "STOP: no-situs transform errors"; exit 1; }
rm -rf $P/county-v052; mkdir -p $G
# CURRENT-ROLL v1: keep only accounts still in DCAD's 11-30 nightly roll (county-v052-keep.txt); accounts retired
# since certification are left out so the group matches the county's current parcels.
python3 -I -c '
import os,sys
P,G=sys.argv[1],sys.argv[2]; keep=set(open(P+"/county-v052-keep.txt").read().split())
for d in ("county-v051b","county-nositus","county-nightly-new"):
    for n in os.listdir(f"{P}/{d}/group"):
        if n[:-4] in keep and not os.path.exists(f"{G}/{n}"): os.link(f"{P}/{d}/group/{n}", f"{G}/{n}")
' $P $G || { log "STOP: assemble"; exit 1; }
n=$(ls $G | wc -l | tr -d ' '); want=$(wc -l < $P/county-v052-keep.txt | tr -d ' '); want=$((want + 1))
log "group assembled: $n zips (keep list $want)"
[[ $n -eq $want ]] || { log "STOP: expected $want"; exit 1; }
export ATLAS=$P/county-v052-atlas; rm -rf $ATLAS; mkdir -p $ATLAS/counties/TX
cp $HOME/oracle-jobs/tx-denton/pr-work/atlas/counties/TX/denton.json $ATLAS/counties/TX/
rm -rf $CO; cd $P && NOUPLOAD=1 ./run-group.sh county $G $CO > $CO.out 2>&1 || { log "STOP: County pipeline (see $CO/steps.log)"; exit 1; }
log "pipeline built: $(grep -E 'validate rc|export rc' $CO/steps.log | tr '\n' ' ')"
cd $HOME/oracle-jobs/atlas && caffeinate -i node local-la-tables-car.tmp.mjs $CO/county-tables $CO/county.car $CO/county-tables-full.car >> $P/county-v052.log 2>&1 \
  || { log "STOP: tables-full"; exit 1; }
CROOT=$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["countyRoot"])' $CO/county-tables-export.json)
CTAB=$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["root"])' $CO/county-tables-export.json)
log "root $CROOT tables $CTAB"

set -a; source $P/.env; set +a
export AWS_ACCESS_KEY_ID=$FILEBASE_ACCESS_KEY AWS_SECRET_ACCESS_KEY=$FILEBASE_SECRET_KEY AWS_DEFAULT_REGION=us-east-1
S3=(--endpoint-url https://s3.filebase.com --cli-read-timeout 0 --cli-connect-timeout 60)
TOKEN=$(printf '%s' "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n')
pinned() { curl -s --max-time 120 -X POST -H "Authorization: Bearer $TOKEN" "https://rpc.filebase.io/api/v0/pin/ls?arg=$1&type=recursive" \
  | python3 -I -c 'import sys,json
try: d=json.load(sys.stdin)
except Exception: sys.exit(1)
sys.exit(0 if sys.argv[1] in (d.get("Keys") or {}) else 1)' "$1"; }
wait_pin() { local i; for i in $(seq 1 $2); do pinned $1 && { log "pinned $1"; return 0; }; sleep 30; done; log "NOT pinned: $1"; return 1; }
put() { local size=$(stat -f %z $1); log "upload $1 ($size bytes) -> $2"
  local meta=(); [[ -n "${3:-}" ]] && meta=(--metadata import=car)
  for try in 1 2 3; do
    aws s3 cp $1 "s3://$FILEBASE_BUCKET/$2" "${S3[@]}" "${meta[@]}" --expected-size $size --only-show-errors >> $P/county-v052-aws.log 2>&1 && return 0
    log "upload try $try failed"; sleep 60; done
  log "STOP: upload $1"; exit 1; }
LOCK=$P/.upload-lock; until mkdir $LOCK 2>/dev/null; do sleep 30; done; trap 'rmdir $LOCK 2>/dev/null' EXIT
put $CO/county.car import/TX-denton-county-$CROOT.car import
put $CO/county-tables-full.car import/TX-denton-county-tables-full-$CTAB.car import
wait_pin $CROOT 180 || exit 1; wait_pin $CTAB 180 || exit 1
KEY=car-files/TX-denton-county-$CROOT.car
put $CO/county.car $KEY
for i in $(seq 1 40); do
  QM=$(aws s3api head-object --bucket $FILEBASE_BUCKET --key $KEY "${S3[@]}" --query 'Metadata.cid || Metadata.Cid' --output text 2>/dev/null)
  [[ -n "$QM" && "$QM" != "None" ]] && break; sleep 30; done
[[ -n "$QM" && "$QM" != "None" ]] || { log "STOP: no CID for CAR file"; exit 1; }
CAR=$(cd $HOME/oracle-jobs/atlas && node --input-type=module -e "import {CID} from 'multiformats/cid'; console.log(CID.parse('$QM').toV1().toString())")
for c in $CROOT $CTAB $CAR; do log "gateway $c -> HTTP $(curl -s -o /dev/null -w '%{http_code}' -r 0-0 --max-time 300 https://ipfs.filebase.io/ipfs/$c)"; done
SCHEMA=$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["groups"]["county"]["schema"])' $ATLAS/counties/TX/denton.json)
echo "{\"cid\": \"$CROOT\", \"schema\": \"$SCHEMA\", \"tables\": \"$CTAB\", \"car\": \"$CAR\"}" > $P/county-entry-v052.json
log "COUNTY V052 DONE $(cat $P/county-entry-v052.json)"
