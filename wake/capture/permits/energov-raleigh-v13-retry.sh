#!/bin/bash
# D41 retry (user 2026-11-29): the Raleigh portal answered HTTP 403 at 21:17 UTC. Wait 3 h, then run the v13 pull (its first request
# is the single test). If it stops on 403 again, wait 3 h and try again; at most 4 tries (~12 h). Never parallel, no workarounds.
cd ${WAKE_WORK_DIR}/track-b; L=logs/energov-full-raleigh-v13.log
for i in 1 2 3 4; do
  echo "== retry $i: waiting 3 h from $(date -u +%T)" >> $L; sleep 10800
  echo "== retry $i: start $(date -u +%T)" >> $L
  caffeinate -i python3 -I scripts/energov-full-raleigh-v13.py legacy --seeds 1000-9999 >> $L 2>&1
  if tail -3 $L | grep -q "STOP HTTP 40[13]\|STOP HTTP 429\|STOP CAPTCHA"; then echo "== retry $i: still blocked $(date -u +%T)" >> $L; continue; fi
  echo "== finished or stopped for another reason $(date -u +%T)" >> $L; exit 0
done
echo "== GAVE UP after 4 tries $(date -u +%T)" >> $L; exit 3
