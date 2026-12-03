#!/bin/sh
# wait for the Roanoke MyGov harvest, then build + relink the snapshot
cd "$(dirname "$0")"
while kill -0 80353 2>/dev/null; do sleep 60; done
python3 -I build_snapshot.py roanoke_tx > build.log 2>&1 && python3 -I relink_snapshot.py >> build.log 2>&1
echo "done $(date)" >> build.log
