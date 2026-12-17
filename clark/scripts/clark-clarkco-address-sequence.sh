#!/bin/zsh
# CLARKCO address binding, run once after the window harvest (one-shot background job, not cron).
# Sequential on one IP at the module limiter (30 s spacing): nothing else CLARKCO runs meanwhile.
#  1. wait until all 443 window checkpoints exist
#  2. plan the addresses phase; run the first 15 tasks directly (pilot)
#  3. resolve the pilot; spot-check 20 random address links against Accela detail pages
#  4. start the Restate addresses workflow (reuses the pilot checkpoints)
#  5. write a resolved links snapshot each time another year completes (newest first)
set -u
cd ~/oracle-runtime
J=data/artifacts/permits/clark/full-20261128-permits/clark-unincorporated
LOG=data/logs/clarkco-address-sequence.log
log() { print -r -- "$(date '+%Y-%m-%d %H:%M:%S %Z') $*" >> $LOG; }
log "waiting for windows"
until [ $(ls $J/checkpoints/windows 2>/dev/null | wc -l) -ge 443 ]; do sleep 60; done
log "windows complete; planning addresses"
node --env-file=.env -e "import('./src/counties/clark/permit-bulk.mjs').then(async m=>{const {plan}=await m.ensurePlan({dataDir:process.env.DATA_DIR,jobId:'full-20261128-permits',jurisdiction:'clark-unincorporated',phase:'addresses'});const {tasks,...meta}=plan;console.log(JSON.stringify({...meta,tasks:tasks.length}))})" >> $LOG 2>&1
for i in $(seq 0 14); do
  id=$(printf "a%06d" $i)
  node --env-file=.env scripts/clark-permit-run-task.mjs clark-unincorporated addresses $id 2>&1 | cut -c1-400 >> $LOG
done
log "pilot done; resolving"
node --env-file=.env scripts/clark-clarkco-resolve.mjs >> $LOG 2>&1
RUN=$(ls -d $J/address-links/clark-situs-exact-v2/*/ | sort | tail -1)
log "spot check on $RUN"
node --env-file=.env scripts/clark-clarkco-spotcheck.mjs $RUN 20 >> $LOG 2>&1
log "starting Restate addresses workflow"
curl -s localhost:18080/PermitBulkHarvest/clark-full-20261128-permits-clark-unincorporated-addresses/run/send --json '{"county":"clark","jobId":"full-20261128-permits","jurisdiction":"clark-unincorporated","phase":"addresses","workers":1,"segmentSize":50}' >> $LOG 2>&1
log "starting per-year snapshot watcher"
node --env-file=.env scripts/clark-clarkco-year-snapshots.mjs >> $LOG 2>&1
log "sequence done"
