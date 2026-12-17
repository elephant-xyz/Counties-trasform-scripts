#!/bin/zsh
# Denton 2026-11-30 County v0.5.2: v0.5.1b group (372,609) + 6,340 certified accounts with no situs (NOSITUS v1, no
# address record) + 8,864 public accounts created after certification (DCAD nightly roll, NIGHTLY-NEW v1).
# Only accounts still in the 11-30 nightly roll are kept (CURRENT-ROLL v1).
# Build -> County pipeline -> tables-full CAR -> Filebase import=car uploads + pins -> CAR file (Atlas `car`).
# Writes county-entry-v053.json (cid, tables, car) for the Atlas page. Keys from .env, never printed.
set -u
P=$HOME/oracle-jobs/tx-denton/publish
G=$P/county-v053/group CO=$P/county-pub-v053
log() { echo "$(date '+%F %I:%M %p %Z') $*" | tee -a $P/county-v053.log; }
# v0.5.3 (2026-11-30 night): v0.5.2 group (374,154) + the 5,693 accounts with no situs, now with a Seed that points at
# the parcel (lexicon PR 217, NOSITUS v2). Built against the published lexicon manifest ahead of the site deploy (PR 218).
export DENTON_LEXICON_MANIFEST_URL=https://ipfs.filebase.io/ipfs/bafkreig72qidhdslogijl2xm6t7ffkrvbiz3j42c4rwgtavjgtgb5y43sy
export ELEPHANT_SCHEMA_MANIFEST_URL=$DENTON_LEXICON_MANIFEST_URL
GD=$HOME/oracle-jobs/tx-denton/gap-data
rm -rf $P/county-nositus2 $P/county-nightly-new2
log "transform no-situs certified ($(wc -l < $P/nositus2-cert-pids.txt))"
(cd $GD && caffeinate -i .venv/bin/python -I bin/denton-dcad-transform-v052.py dcad/raw/2026/CertifiedDataJSON/2026_CERTIFIED_DATA_-_JSON.zip tables $P/county-nositus2 --pids $P/nositus2-cert-pids.txt > $P/county-nositus2.log 2>&1) || { log "STOP: nositus2 transform"; exit 1; }
log "transform nightly-new"
(cd $GD && caffeinate -i .venv/bin/python -I bin/denton-dcad-nightly-new.py ../downloads/dcad/nightly-20261130/nightly_appraisals.csv /Volumes/DentonBuild/county-v051/results.jsonl $P/county-nightly-new2 > $P/county-nightly-new2.log 2>&1) || { log "STOP: nightly-new2 transform"; exit 1; }
rm -rf $P/county-v053; mkdir -p $G
python3 -I -c '
import os,sys
P,G=sys.argv[1],sys.argv[2]
noseed=set(open(P+"/county-v052-noseed.txt").read().split())
for n in os.listdir(P+"/county-v052/group"): os.link(f"{P}/county-v052/group/{n}", f"{G}/{n}")
miss=[]
for p in sorted(noseed):
    for d in ("county-nositus2","county-nightly-new2"):
        f=f"{P}/{d}/group/{p}.zip"
        if os.path.exists(f): os.link(f, f"{G}/{p}.zip"); break
    else: miss.append(p)
print("missing", len(miss)); sys.exit(1 if miss else 0)
' $P $G || { log "STOP: assemble (no-situs zip missing)"; exit 1; }
want=$(( $(ls $P/county-v052/group | wc -l) + $(wc -l < $P/county-v052-noseed.txt) ))
n=$(ls $G | wc -l | tr -d " ")
log "group assembled: $n zips (keep list $want)"
[[ $n -eq $want ]] || { log "STOP: expected $want"; exit 1; }
export ATLAS=$P/county-v053-atlas; rm -rf $ATLAS; mkdir -p $ATLAS/counties/TX
cp $HOME/oracle-jobs/tx-denton/pr-work/atlas/counties/TX/denton.json $ATLAS/counties/TX/
rm -rf $CO; cd $P && NOUPLOAD=1 ./run-group.sh county $G $CO > $CO.out 2>&1 || { log "STOP: County pipeline (see $CO/steps.log)"; exit 1; }
log "pipeline built: $(grep -E 'validate rc|export rc' $CO/steps.log | tr '\n' ' ')"
cd $HOME/oracle-jobs/atlas && caffeinate -i node local-la-tables-car.tmp.mjs $CO/county-tables $CO/county.car $CO/county-tables-full.car >> $P/county-v053.log 2>&1 \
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
    aws s3 cp $1 "s3://$FILEBASE_BUCKET/$2" "${S3[@]}" "${meta[@]}" --expected-size $size --only-show-errors >> $P/county-v053-aws.log 2>&1 && return 0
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
echo "{\"cid\": \"$CROOT\", \"schema\": \"$SCHEMA\", \"tables\": \"$CTAB\", \"car\": \"$CAR\"}" > $P/county-entry-v053.json
log "COUNTY V053 DONE $(cat $P/county-entry-v053.json)"
