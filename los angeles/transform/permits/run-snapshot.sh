#!/bin/zsh
# Full LA snapshot, linkRules from the plan given. kit 0.217.0 7ad3f90 + local streaming patch (kit-0217-streaming.diff).
set -u
W=$HOME/oracle-jobs/ca-los-angeles/runtime/data/artifacts/permits/los-angeles-kit0217
PLAN=$1; OUT=$2
export NODE_OPTIONS=--max-old-space-size=32768
cd $W/kit-0217-streaming
echo "$(date '+%F %T %Z') start plan=$PLAN out=$OUT" >> $W/logs/steps.log
/usr/bin/time -l node bin/permit-bulk.mjs snapshot --plan $PLAN --out $OUT > $W/logs/$(basename $OUT).log 2>&1
echo "$(date '+%F %T %Z') exit=$? out=$OUT" >> $W/logs/steps.log
