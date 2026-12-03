#!/bin/zsh
# Third Henderson detail-bt lane: runs segments FROM..TO under the parent's child keys
# (clark-...-detail-bt-sN), so the forward/reverse lanes reuse the result instead of refetching.
# Safety: stops if throttles/5xx/network errors rise by more than LIMIT since start.
cd ~/oracle-runtime
export DATA_DIR=$HOME/oracle-runtime/data
FROM=${1:-76}; TO=${2:-126}; LIMIT=${3:-15}
PLAN=$DATA_DIR/artifacts/permits/clark/full-20261128-permits/henderson/plan/detail-bt.json
KEY=clark-full-20261128-permits-henderson-detail-bt
errs() { node -e 'import("./src/counties/clark/permit-bulk.mjs").then(async m=>{const s=await m.summarize({dataDir:process.env.DATA_DIR,jobId:"full-20261128-permits",jurisdiction:"henderson",phase:"detail-bt"});console.log((s.throttled202||0)+(s.http5xx||0)+(s.http429||0)+(s.networkErrors||0))})'; }
BASE=$(errs); echo "$(date) start FROM=$FROM TO=$TO base_errs=$BASE"
for i in $(seq $FROM $TO); do
  START=$((i*20)); END=$(( (i+1)*20 > 2785 ? 2785 : (i+1)*20 ))
  ST=$(curl -s -X POST localhost:18080/PermitBulkHarvest/$KEY-s$i/status 2>/dev/null)
  if [[ "$ST" == *"\"done\":"[0-9]* ]]; then echo "$(date) s$i already started by another lane; stopping (lanes met)"; exit 0; fi
  echo "$(date) s$i tasks $START-$END"
  curl -s --max-time 0 -X POST localhost:18080/PermitBulkHarvest/$KEY-s$i/run -H 'content-type: application/json' \
    -d "{\"county\":\"clark\",\"jobId\":\"full-20261128-permits\",\"jurisdiction\":\"henderson\",\"phase\":\"detail-bt\",\"segment\":{\"index\":$i,\"start\":$START,\"end\":$END,\"planFile\":\"$PLAN\"}}"; echo
  NOW=$(errs); D=$((NOW-BASE)); echo "$(date) s$i done; new errors since start: $D"
  if (( D > LIMIT )); then echo "$(date) STOP: error rise $D > $LIMIT"; exit 1; fi
done
echo "$(date) mid lane finished"
