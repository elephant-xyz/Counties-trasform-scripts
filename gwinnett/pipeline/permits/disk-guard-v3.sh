#!/bin/bash
# Pause (SIGSTOP) this job's fetchers / OCR while free space on the disk of GWINNETT_REPAIR_DIR is under 80 GB; resume (SIGCONT) at >= 82 GB.
# Exits when none of the job's background processes remain.
PAT='gwinnett-ga-permits-v3|fetch-wayback-list.mjs .*snellville|cdx-(domains|prefix)\.sh|ocr-pdf'
state=run
while :; do
  g=$(df -g "${GWINNETT_REPAIR_DIR:?}" | awk 'NR==2{print $4}')
  pids=$(pgrep -f 'fetch-wayback-list.mjs|fetch-live-list.mjs|cdx-domains.sh|cdx-prefix.sh|ocr/ocr-pdf' | while read p; do ps -o command= -p $p | grep -qE 'snellville|wayback-cdx|cdx-|ocr-pdf|gwinnett' && echo $p; done)
  if [ $g -lt 80 ] && [ $state = run ]; then [ -n "$pids" ] && kill -STOP $pids; state=paused; echo "$(date -u +%FT%TZ) free ${g}G pause $pids"; fi
  if [ $g -ge 82 ] && [ $state = paused ]; then [ -n "$pids" ] && kill -CONT $pids; state=run; echo "$(date -u +%FT%TZ) free ${g}G resume $pids"; fi
  pgrep -f 'archive-queue3|fetch-wayback-list.mjs .*snellville|ocr-batch' >/dev/null || { echo done; exit; }
  sleep 30
done
