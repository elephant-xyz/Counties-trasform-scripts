#!/bin/zsh
# Denton 2026-12-02 batch 4 (Pilot Point MGO, Celina MGO, Trophy Club EnerGov, Plano eTRAKiT pre-2014 partial) -> merge -> permit transform (10 shards)
# -> property_improvement pipeline -> tables-full CAR -> Filebase uploads + pins -> Atlas PR.
# REHEARSAL=1: no wait, no upload, no git; Atlas page written to a scratch copy.
# Usage: frisco-chain.sh <version tag, e.g. v9>
set -u
V=$1
J=$HOME/oracle-jobs/tx-denton
P=$J/publish H=$J/permit-portals/etrakit/harvest M=$J/permit-portals/merge
MO=$P/permits-merge-$V PD=$P/permits-$V PO=$P/permits-pub-$V CG=$P/county-v053/group
ATLASREPO=$J/pr-work/atlas BR=publish/tx-denton-permits-batch4-20261202
log() { echo "$(date '+%F %I:%M %p %Z') $*" | tee -a $P/batch4-chain-$V.log; }
cd $M && rm -rf $MO; caffeinate -i python3 -I merge.py --out $MO --group $CG > $MO.log 2>&1 || { log "STOP: merge (see $MO.log)"; exit 1; }
log "merge done: $(python3 -I -c 'import json,sys;print(json.dumps(json.load(open(sys.argv[1])).get("totals"))[:400])' $MO/merge-summary.json)"
rm -rf $PD; mkdir -p $PD/shards
python3 -I -c '
import json,sys
out=[open("%s/pids-%d.txt"%(sys.argv[2],i),"w") for i in range(10)]
for n,l in enumerate(open(sys.argv[1])):
    out[n%10].write(json.loads(l)["pID"]+"\n")
' $MO/merged-by-pid.jsonl $PD/shards || { log "STOP: pid shards"; exit 1; }
cd $J/runtime/bin
for i in $(seq 0 9); do
  caffeinate -i python3 -I denton-merged-permits-transform.py $MO/merged-by-pid.jsonl $CG $PD/shards/out-$i --pids $PD/shards/pids-$i.txt > $PD/shards/log-$i.txt 2>&1 &
done
wait
grep -l Traceback $PD/shards/log-*.txt && { log "STOP: permit transform shard failed"; exit 1; }
mkdir -p $PD/group; for o in $PD/shards/out-[0-9]; do find $o/group -name '*.zip' -exec mv -f {} $PD/group/ \; ; done
log "transform done: $(ls $PD/group | wc -l | tr -d ' ') zips (pids $(cat $PD/shards/pids-*.txt | wc -l | tr -d ' '))"
if [[ -n "${REHEARSAL:-}" ]]; then
  export ATLAS=$P/rehearsal-atlas-$V; mkdir -p $ATLAS/counties/TX; cp $ATLASREPO/counties/TX/denton.json $ATLAS/counties/TX/
else
  export ATLAS=$ATLASREPO
  (cd $ATLAS && git fetch -q origin && git checkout -q -B $BR origin/main) || { log "STOP: atlas branch"; exit 1; }
fi
rm -rf $PO; cd $P && NOUPLOAD=1 ./run-group.sh property_improvement $PD/group $PO > $PO.out 2>&1 || { log "STOP: pipeline (see $PO/steps.log)"; exit 1; }
log "pipeline built: $(grep -E 'validate rc|export rc' $PO/steps.log | tr '\n' ' ')"
cd $J/../atlas && caffeinate -i node local-la-tables-car.tmp.mjs $PO/property_improvement-tables $PO/property_improvement.car $PO/property_improvement-tables-full.car >> $P/batch4-chain-$V.log 2>&1 \
  || { log "STOP: tables-full"; exit 1; }
PROOT=$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["countyRoot"])' $PO/property_improvement-tables-export.json)
PTAB=$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["root"])' $PO/property_improvement-tables-export.json)
log "root $PROOT tables $PTAB"
[[ -n "${REHEARSAL:-}" ]] && { log "REHEARSAL DONE"; exit 0; }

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
  aws s3 cp $1 "s3://$FILEBASE_BUCKET/$2" "${S3[@]}" --metadata import=car --expected-size $size --only-show-errors >> $P/batch4-chain-aws.log 2>&1 || { log "STOP: upload $1"; exit 1; }; }
put $PO/property_improvement.car import/TX-denton-property_improvement-$PROOT.car
put $PO/property_improvement-tables-full.car import/TX-denton-property_improvement-tables-full-$PTAB.car
wait_pin $PROOT 120 || exit 1; wait_pin $PTAB 120 || exit 1
warm() { local i r; for i in $(seq 1 10); do r=$(curl -s -o /dev/null -w '%{http_code} %{size_download} %{time_total}' --max-time 3600 "https://ipfs.filebase.io/ipfs/$1?format=car"); log "warm $1 try $i -> $r"; [[ $r == 200* ]] && return 0; sleep 60; done; log "STOP: gateway warm failed $1"; exit 1; }
warm $PROOT; warm $PTAB
for c in $PROOT $PTAB; do log "gateway $c -> HTTP $(curl -s -o /dev/null -w '%{http_code}' -r 0-0 --max-time 300 https://ipfs.filebase.io/ipfs/$c)"; done

cd $ATLASREPO
git diff --quiet counties/TX/denton.json && { log "STOP: Atlas page unchanged"; exit 1; }
git add counties/TX/denton.json && git commit -q -m "Publish TX/denton permits: Pilot Point, Celina MGO, Trophy Club, Plano pre-2014 (partial)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git push -q -u origin $BR || { log "STOP: git push"; exit 1; }
log "PUSHED $BR root $PROOT tables $PTAB"
