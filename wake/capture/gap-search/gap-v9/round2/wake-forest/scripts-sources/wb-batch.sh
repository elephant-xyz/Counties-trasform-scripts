#!/bin/bash
# wb-batch.sh <listfile: name<TAB>url>: Wayback CDX/pages, one client, 8 s gap, retry 90/180/360 s on 5xx/neterr, skip done
cd "$(dirname "$0")/../sources"
while IFS=$'\t' read -r name url; do
  [ -z "$name" ] && continue
  if [ -s wayback/raw/$name ] && false; then continue; fi
  for w in 90 180 360 0; do
    out=$(PFETCH_TIMEOUT=300 python3 -I ../scripts-sources/pfetch.py wayback "$url" "$name" --gap 8); rc=$?; echo "$name $out"
    [ $rc -eq 4 ] && { echo STOPPING; exit 4; }
    case "$out" in 5[0-9][0-9]\ *|NETERR*) [ $w -eq 0 ] && break; sleep $w;; *) break;; esac
  done
done < "$1"
