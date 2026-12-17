#!/bin/bash
# Pause (SIGSTOP) every process of the gwinnett-ga-permits-v2 full conversion while free disk is below
# MIN_GB (default 72) and resume (SIGCONT) at MIN_GB+2. Exits when run-convert has ended. Logs each change.
MIN=${MIN_GB:-72}; RES=$((MIN+2)); paused=0
pids() { ps -axo pid=,command= | grep "gwinnett-ga-permits-v2" | grep -v -e disk-guard -e grep | awk '{print $1}'; }
while pgrep -f "run-convert.mjs gwinnett-ga-permits-v2" >/dev/null; do
  free=$(df -g "${GWINNETT_REPAIR_DIR:?}" | awk 'NR==2{print $4}')
  if [ "$free" -lt "$MIN" ] && [ $paused -eq 0 ]; then for p in $(pids); do kill -STOP $p 2>/dev/null; done; paused=1; echo "$(date -u +%FT%TZ) PAUSED free=${free}G"; fi
  if [ "$free" -ge "$RES" ] && [ $paused -eq 1 ]; then for p in $(pids); do kill -CONT $p 2>/dev/null; done; paused=0; echo "$(date -u +%FT%TZ) RESUMED free=${free}G"; fi
  sleep 30
done
echo "$(date -u +%FT%TZ) run-convert ended; guard exits"
