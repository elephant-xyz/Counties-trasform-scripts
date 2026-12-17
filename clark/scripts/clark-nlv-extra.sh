#!/bin/zsh
# North Las Vegas: detail-lo (list-only types) then detail-retry (detail-bt failures), outside the services process.
cd ~/oracle-runtime
export DATA_DIR=$HOME/oracle-runtime/data
node scripts/clark-permit-extra-phase.mjs run north-las-vegas detail-lo --start 4 --max 8 --ramp-min 5
node scripts/clark-permit-extra-phase.mjs run north-las-vegas detail-retry --start 2 --max 2
echo "$(date) nlv extra phases finished"
