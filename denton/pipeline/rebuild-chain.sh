#!/bin/zsh
# 2026-11-30 rebuild after the lexicon republish: County v0.5.1 (new schema CIDs) -> date scan -> County pipeline
# (to export) -> permits transform (10 shards, reads the new County group) -> permits pipeline (to export) ->
# tables-full CARs. Uploads are done by publish-tables.sh afterwards.
set -u
P=$HOME/oracle-jobs/tx-denton/publish
CG=$P/county-v051b/group CO=$P/county-pub-v051b PD=$P/permits-v8 PO=$P/permits-pub-v8
SP=/tmp/scratchpad
log() { echo "$(date '+%F %I:%M %p %Z') $*" | tee -a $P/rebuild-chain.log; }
while pgrep -f "denton-dcad-transform-v050.py" >/dev/null; do sleep 15; done
grep -l Traceback $P/county-v051b-shards/log-*.txt && { log "STOP: County shard failed"; exit 1; }
mkdir -p $CG; for o in $P/county-v051b-shards/out-[0-9]; do find $o/group -name '*.zip' -exec mv -f {} $CG/ \; ; done
n=$(ls $CG | wc -l | tr -d ' '); log "County build done: $n group zips"
[[ $n -eq 372609 ]] || { log "STOP: expected 372609"; exit 1; }
(cd $SP && python3 -I scan_dates.py $CG x 2>/dev/null | head -2 | tee -a $P/rebuild-chain.log)
cd $P && NOUPLOAD=1 ./run-group.sh county $CG $CO > $CO.out 2>&1 || { log "STOP: County pipeline"; exit 1; }
log "County pipeline built"
mkdir -p $PD/shards; cp $P/permits-v7/shards/pids-*.txt $PD/shards/
cd $HOME/oracle-jobs/tx-denton/runtime/bin
for i in $(seq 0 9); do
  caffeinate -i python3 -I denton-merged-permits-transform.py $P/permits-merge-v6/merged-by-pid.jsonl $CG $PD/shards/out-$i --pids $PD/shards/pids-$i.txt > $PD/shards/log-$i.txt 2>&1 &
done
wait
grep -l Traceback $PD/shards/log-*.txt && { log "STOP: permit transform shard failed"; exit 1; }
mkdir -p $PD/group; for o in $PD/shards/out-[0-9]; do find $o/group -name '*.zip' -exec mv -f {} $PD/group/ \; ; done
log "permits transform done: $(ls $PD/group | wc -l | tr -d ' ') zips"
cd $P && NOUPLOAD=1 ./run-group.sh property_improvement $PD/group $PO > $PO.out 2>&1 || { log "STOP: permits pipeline"; exit 1; }
log "permits pipeline built"
cd $HOME/oracle-jobs/atlas
caffeinate -i node local-la-tables-car.tmp.mjs $PO/property_improvement-tables $PO/property_improvement.car $PO/property_improvement-tables-full.car >> $P/rebuild-chain.log 2>&1 || { log "STOP: permits tables-full"; exit 1; }
caffeinate -i node local-la-tables-car.tmp.mjs $CO/county-tables $CO/county.car $CO/county-tables-full.car >> $P/rebuild-chain.log 2>&1 || { log "STOP: county tables-full"; exit 1; }
log "REBUILD DONE"
