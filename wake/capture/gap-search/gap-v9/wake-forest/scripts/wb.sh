#!/bin/bash
# wb.sh <outdir> <url> <name>: polite Wayback fetch via pfetch.py (12 s gap); on 503/network error wait 90/180/360 s, then give up.
D=$(cd "$(dirname "$0")" && pwd)
for w in 90 180 360 0; do
  out=$(PFETCH_TIMEOUT=300 python3 -I "$D/pfetch.py" "$1" "$2" "$3"); rc=$?; echo "$out"
  if [ $rc -eq 4 ]; then exit 4; fi
  case "$out" in 503*|5[0-9][0-9]\ *|NETERR*|429*) [ $w -eq 0 ] && exit 5; sleep $w;; *) exit 0;; esac
done
