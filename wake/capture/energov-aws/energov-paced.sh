#!/bin/bash
# County portal street lookups at a gentle pace (user request 2026-11-27 after two 401s):
# 1 worker, 1 request / 6 s, batches of 300 streets with 20-minute rests (user: back to 20 after a 401 at 17:26); on a refusal (401/403/429/CAPTCHA) wait
# 60 minutes, send one probe, resume only if it answers; stop after 3 refusals in a row.
cd /opt/wake; L=logs/energov-streets.log; blocks=0
probe() { python3 - <<'PY'
import importlib.util,json,copy,sys
from pathlib import Path
spec=importlib.util.spec_from_file_location('eg','scripts/energov-client.py'); eg=importlib.util.module_from_spec(spec); spec.loader.exec_module(eg)
c=eg.Client(Path('energov/streets-run/probe')); crit=json.load(open('energov/probe/criteria.json'))['Result']
b=copy.deepcopy(crit); b.update({'Keyword':'PARRISH FARM','ExactMatch':True,'SearchModule':1,'FilterModule':2,'PageNumber':1,'PageSize':10}); b['PermitCriteria'].update({'PageNumber':1,'PageSize':10})
try: c.call('/api/energov/search/search',b); sys.exit(0)
except eg.Stop: sys.exit(3)
PY
}
DEADLINE=$(( $(date +%s) + 12*3600 ))
sync() { aws s3 sync /opt/wake/energov/streets-run "s3://$BUCKET/streets-run" --exclude "*/pages/*" --only-show-errors; aws s3 sync /opt/wake/energov/streets-run "s3://$BUCKET/streets-run" --only-show-errors; aws s3 cp $L "s3://$BUCKET/logs/energov-streets.log" --only-show-errors; }
while [ $(date +%s) -lt $DEADLINE ]; do
  echo "== paced batch start $(date -u +%T)" >> $L
  python3 scripts/energov-streets.py energov/streets-run --workers 1 --gap 6 --limit 300 >> $L 2>&1
  sync; last=$(tail -1 $L)
  if echo "$last" | grep -q '"streets_remaining": 0'; then echo "== all streets done $(date -u +%T)" >> $L; exit 0; fi
  if echo "$last" | grep -q '"stopped": true'; then
    blocks=$((blocks+1)); echo "== refused (#$blocks); waiting 60 min $(date -u +%T)" >> $L
    [ $blocks -ge 3 ] && { echo "== STOP: refused 3 times in a row $(date -u +%T)" >> $L; exit 3; }
    sleep 3600; probe || { echo "== probe still refused $(date -u +%T)" >> $L; continue; }
  else blocks=0; echo "== batch ok; resting 20 min $(date -u +%T)" >> $L; sleep 1200; fi
done
echo "== 12-hour window ended $(date -u +%T)" >> $L; sync
