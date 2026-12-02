#!/bin/bash
# User 2026-11-30: retry the Tyler-hosted portals that answered 403 (Raleigh D41, Wake County D44) from THIS machine only.
# One loop per portal (different hosts, one client each). Each round: run the pull (its first request is the test); if it stops on
# 401/403/429/CAPTCHA or a connection timeout, wait 3 h and try again; at most 8 rounds (~24 h). Never parallel per host, no workarounds.
# Usage: retry-tyler.sh raleigh|county
cd ${WAKE_WORK_DIR}/track-b
case "$1" in
  raleigh) L=logs/energov-full-raleigh-v13.log; run() { caffeinate -i python3 -I scripts/energov-full-raleigh-v13.py legacy --seeds 1000-9999 >> $L 2>&1; } ;;
  county)  L=logs/energov-d44.log; run() {  # batches of 300 searches at 1 req / 6 s, 20-min rests, until done or refused
             while true; do caffeinate -i python3 -I scripts/energov-d44.py --batch 300 >> $L 2>&1; rc=$?
               tail -1 $L | grep -q '"remaining": 0' && return 0; [ $rc -ne 0 ] && return $rc; echo "== batch ok; resting 20 min $(date -u +%T)" >> $L; sleep 1200; done; } ;;
  *) echo "usage: $0 raleigh|county"; exit 1 ;;
esac
blocked() { tail -15 $L | grep -q 'STOP HTTP 40[13]\|STOP HTTP 429\|STOP CAPTCHA\|"stop_reason": "HTTP 40[13]\|"stop_reason": "HTTP 429\|"stop_reason": "CAPTCHA\|Operation timed out\|timed out'; }
for i in 1 2 3 4 5 6 7 8; do
  echo "== round $i: start $(date -u +%T)" >> $L
  run
  if blocked; then echo "== round $i: still blocked $(date -u +%T); waiting 3 h" >> $L; [ $i -lt 8 ] && sleep 10800; continue; fi
  echo "== finished or stopped for another reason $(date -u +%T)" >> $L; exit 0
done
echo "== GAVE UP after 8 rounds $(date -u +%T)" >> $L; exit 3
