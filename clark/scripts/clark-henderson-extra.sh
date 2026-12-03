#!/bin/zsh
# Henderson: waits for detail-bt to finish (all 2785 checkpoints + both lanes' workflows done/idle),
# then detail-retry and detail-lo, never more than 3 concurrent tasks (the current detail-bt total).
cd ~/oracle-runtime
export DATA_DIR=$HOME/oracle-runtime/data
CP=$DATA_DIR/artifacts/permits/clark/full-20261128-permits/henderson/checkpoints/detail-bt
K=clark-full-20261128-permits-henderson-detail-bt
while true; do
  N=$(ls $CP | grep -c '\.json$')
  F=$(curl -s -X POST localhost:18080/PermitBulkHarvest/$K/status | grep -o '"phase":"[a-z]*"')
  if (( N >= 2785 )); then echo "$(date) detail-bt checkpoints $N/2785 (forward lane $F); starting"; break; fi
  echo "$(date) waiting: detail-bt $N/2785"; sleep 300
done
sleep 120  # let any in-flight lane finish its last task
node scripts/clark-permit-extra-phase.mjs plan henderson detail-retry
node scripts/clark-permit-extra-phase.mjs plan henderson detail-lo
node scripts/clark-permit-extra-phase.mjs run henderson detail-retry --start 1 --max 2 --ramp-min 15
node scripts/clark-permit-extra-phase.mjs run henderson detail-lo --start 1 --max 3 --ramp-min 15
echo "$(date) henderson extra phases finished"
