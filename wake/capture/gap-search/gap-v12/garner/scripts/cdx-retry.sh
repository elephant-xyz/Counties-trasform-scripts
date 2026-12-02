#!/bin/zsh
# Retry Wayback CDX prefix queries on 503 "Temporarily Offline", 120 s apart, at most 5 tries each.
cd ${WAKE_WORK_DIR}/track-e/gap-v12
for u in 'apps.garnernc.gov/PermitDetails' 'garnernc.gov/departments/Inspections/PermitDetails' 'garnernc.gov/Departments/Inspections/PermitDetails' 'apps.garnernc.gov/PermitLookup'; do
  o="cdx-prefix-$(echo $u | tr '/.' '__').json"
  for i in 1 2 3 4 5; do
    python3 -I fetch.py garner "https://web.archive.org/cdx/search/cdx?url=$u&matchType=prefix&output=json&limit=2000&fl=timestamp,original,statuscode,length" --out "$o" --min-gap 8 | cut -c1-80
    grep -q "Temporarily Offline\|Gateway Time" garner/raw/$o || { echo "OK $o"; break; }
    echo "retry $i $o"; sleep 120
  done
done
