#!/bin/zsh
# Mon 2026-11-30 07:00 PT: refresh unincorporated Clark links transform, then re-pack the county archive
# with the contractor-free Mesquite group. Upload stays manual (user's Filebase keys).
cd ~/oracle-runtime
LOG=data/logs/clark-publish-morning.log
until [[ $(TZ=America/Los_Angeles date +%Y%m%d%H%M) -ge 202611300700 ]]; do sleep 60; done
echo "$(TZ=America/Los_Angeles date) refresh unincorporated transform" >> $LOG
node --env-file=.env scripts/clark-clarkco-transform.mjs >> $LOG 2>&1 || { echo "transform FAILED" >> $LOG; exit 1; }
echo "$(TZ=America/Los_Angeles date) re-pack" >> $LOG
MESQUITE_DIR=$HOME/oracle-runtime/data/transforms/clark/full-20261128-permits/mesquite-nocontractor bash scripts/clark-publish-pack.sh >> $LOG 2>&1 || { echo "pack FAILED" >> $LOG; exit 1; }
python3 -I scripts/clark-pr-text.py >> $LOG 2>&1 || echo "pr-text FAILED" >> $LOG
echo "$(TZ=America/Los_Angeles date) DONE — ready for user upload" >> $LOG
