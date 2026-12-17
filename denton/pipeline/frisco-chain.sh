#!/bin/zsh
# Denton 2026-12-01: after the Frisco detail harvest ends -> addr-links -> merge -> permit transform (10 shards)
# -> property_improvement pipeline -> tables-full CAR -> Filebase uploads + pins -> Atlas PR.
# REHEARSAL=1: no wait, no upload, no git; Atlas page written to a scratch copy.
# Usage: frisco-chain.sh <version tag, e.g. v9>
set -u
V=$1
J=$HOME/oracle-jobs/tx-denton
P=$J/publish H=$J/permit-portals/etrakit/harvest M=$J/permit-portals/merge
MO=$P/permits-merge-$V PD=$P/permits-$V PO=$P/permits-pub-$V CG=$P/county-v052/group CE=$P/county-entry-v052.json
ATLASREPO=$J/pr-work/atlas BR=publish/tx-denton-county-permits-20261201
log() { echo "$(date '+%F %I:%M %p %Z') $*" | tee -a $P/frisco-chain-$V.log; }
if [[ -z "${REHEARSAL:-}" ]]; then
  log "waiting for the Frisco harvest"
  until [[ -f $H/frisco/RUN_COMPLETE.json ]]; do
    [[ -f $H/frisco/STOPPED.txt ]] && { log "STOP: harvest stopped (STOPPED.txt)"; exit 1; }; sleep 60; done
  while pgrep -f "harvest.py frisco" >/dev/null; do sleep 15; done
  log "harvest complete"
fi
if [[ -z "${REHEARSAL:-}" ]]; then
  until [[ -f $CE ]]; do grep -q STOP $P/county-v052.log 2>/dev/null && { log "STOP: County v0.5.2 chain stopped"; exit 1; }; sleep 60; done
  log "County v0.5.2 ready: $(cat $CE)"
fi
cd $M && python3 -I build_addr_links.py ../etrakit/harvest/snapshot/frisco C32 work/addr-links-etrakit-frisco.jsonl >> $P/frisco-chain-$V.log 2>&1 \
  || { log "STOP: addr links"; exit 1; }
log "addr links: $(wc -l < work/addr-links-etrakit-frisco.jsonl | tr -d ' ')"
rm -rf $MO; caffeinate -i python3 -I merge.py --out $MO --group $CG > $MO.log 2>&1 || { log "STOP: merge (see $MO.log)"; exit 1; }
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
cd $J/../atlas && caffeinate -i node local-la-tables-car.tmp.mjs $PO/property_improvement-tables $PO/property_improvement.car $PO/property_improvement-tables-full.car >> $P/frisco-chain-$V.log 2>&1 \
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
  aws s3 cp $1 "s3://$FILEBASE_BUCKET/$2" "${S3[@]}" --metadata import=car --expected-size $size --only-show-errors >> $P/frisco-chain-aws.log 2>&1 || { log "STOP: upload $1"; exit 1; }; }
put $PO/property_improvement.car import/TX-denton-property_improvement-$PROOT.car
put $PO/property_improvement-tables-full.car import/TX-denton-property_improvement-tables-full-$PTAB.car
wait_pin $PROOT 120 || exit 1; wait_pin $PTAB 120 || exit 1
for c in $PROOT $PTAB; do log "gateway $c -> HTTP $(curl -s -o /dev/null -w '%{http_code}' -r 0-0 --max-time 300 https://ipfs.filebase.io/ipfs/$c)"; done

cd $ATLASREPO
python3 -I -c 'import json,sys
p="counties/TX/denton.json"; d=json.load(open(p)); e=json.load(open(sys.argv[1]))
d["groups"]["county"]={k:e[k] for k in ("cid","schema","tables","car")}
open(p,"w").write(json.dumps(d,indent=2)+"\n")' $CE || { log "STOP: county entry"; exit 1; }
git diff --quiet counties/TX/denton.json && { log "STOP: Atlas page unchanged"; exit 1; }
git add counties/TX/denton.json && git commit -q -m "Republish TX/denton: County gap accounts and Frisco permit details

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git push -q -u origin $BR || { log "STOP: git push"; exit 1; }
TOT=$(python3 -I -c 'import json,sys;t=json.load(open(sys.argv[1])).get("totals",{});print(json.dumps(t)[:600])' $MO/merge-summary.json)
cat > $P/frisco-pr-body.md <<BODY
Republishes both Denton County, TX (48121) groups.

## County
New \`cid\` \`$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["cid"])' $CE)\`. 374,154 properties (#239 had 372,609), matching DCAD's current roll (11-30 nightly):
- **8,841** public accounts created after the 2026 certification, from the DCAD nightly roll (11-30). Rule NIGHTLY-NEW v1: property, parcel, situs, lot, latest deed, owner; no tax (the roll carries 2027 preliminary values).
- **CURRENT-ROLL v1:** accounts DCAD retired after certification are left out, so the group matches the county's current parcels.
- Left out: 1,794 confidential accounts (Texas Tax Code 25.025; DCAD omits them from its certified export), 963 builder reference-plan accounts, and 5,693 accounts with no situs address. The lexicon derives the property ID from the Seed address, so those cannot be published without inventing an address (lexicon gap, reported).

## Property Improvement
- **New:** Frisco eTRAKiT permit details for permits that were list-only in #239 (anonymous public portal, 4 workers).
- New \`cid\` \`$PROOT\`, \`tables\` \`$PTAB\`.
- **Build:** Elephant CLI 2 build 94db3af, the same build the gate pins. Built against the current lexicon.
- **Checks:** $(grep -E 'validate rc|car validate rc' $PO/steps.log | sed 's/^.*PST //' | tr '\n' ' ')
- **Merge totals:** \`$TOT\`
- Both roots are pinned on Filebase bucket \`elephant-oracle-county-repair\`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
BODY
URL=$(gh pr create --repo elephant-xyz/atlas --base main --head $BR --title "Publish TX/denton: County gap accounts + Frisco permit details" --body-file $P/frisco-pr-body.md --reviewer movsiienko,samandun) \
  || { log "STOP: gh pr create"; exit 1; }
log "PR OPENED $URL"
