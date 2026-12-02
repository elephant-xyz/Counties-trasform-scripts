#!/bin/zsh
# Restart mgo_harvest.py (resumes from manifest) if the manifest hasn't changed for 10 minutes.
CODE=$(cd "$(dirname "$0")/.." && pwd)  # this county folder
cd ${DALLAS_WORKDIR:?set DALLAS_WORKDIR}
M=captures/permits/irving-mgo/manifest.jsonl
while pgrep -f "$CODE/capture/mgo_harvest.py" >/dev/null; do
  sleep 60
  age=$(( $(date +%s) - $(stat -f %m $M) ))
  if [ $age -gt 600 ] && ! tail -1 logs/wave3/mgo_harvest.log | grep -q "waiting: sign in"; then
    echo "$(date +%T) watchdog: manifest idle ${age}s, restarting" >> logs/wave3/mgo_harvest.log
    pkill -f "$CODE/capture/mgo_harvest.py"; sleep 5
    nohup .venv/bin/python $CODE/capture/mgo_harvest.py "Fire Prevention" "Capital Improvement" "Police" >> logs/wave3/mgo_harvest.log 2>&1 &
    sleep 120
  fi
done
echo "$(date +%T) watchdog: harvest exited" >> logs/wave3/mgo_harvest.log
