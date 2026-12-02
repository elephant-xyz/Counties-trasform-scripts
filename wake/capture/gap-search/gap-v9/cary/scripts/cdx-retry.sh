#!/bin/bash
# Retries Wayback CDX queries (IA reported "Temporarily Offline"). One request at a time, >=8 s apart (pfetch gap), 10-min wait between rounds, max 12 rounds.
cd ${WAKE_WORK_DIR}/track-e/gap-v9/cary
Q=(
"cdx-odata-pa.txt|url=data.townofcary.org/api/&matchType=prefix&fl=timestamp,original,statuscode,mimetype,length&filter=original:.*permit.*&filter=statuscode:200&limit=5000"
"cdx-odata-explore.txt|url=data.townofcary.org/explore/dataset/&matchType=prefix&fl=timestamp,original,statuscode,mimetype,length&filter=original:.*(permit|inspect|build|certif|resident).*&filter=statuscode:200&limit=5000"
"cdx-c2gbp.txt|url=cary-egov.aspgov.com/Click2GovBP/&matchType=prefix&fl=timestamp,original,statuscode,mimetype,length&collapse=urlkey&limit=5000"
"cdx-odata-all-ids.txt|url=data.townofcary.org/explore/dataset/&matchType=prefix&fl=original&collapse=urlkey&limit=20000&to=2020"
"cdx-carync-permit-docs.txt|url=carync.gov&matchType=domain&fl=timestamp,original,statuscode,mimetype,length&collapse=urlkey&filter=original:.*(permit|Permit|PERMIT).*&filter=mimetype:(application/pdf|application/vnd.*|text/csv)&limit=5000"
"cdx-townofcary-permit-docs.txt|url=townofcary.org&matchType=domain&fl=timestamp,original,statuscode,mimetype,length&collapse=urlkey&filter=original:.*(permit|Permit|PERMIT).*&filter=mimetype:(application/pdf|application/vnd.*|text/csv)&limit=5000"
)
for round in $(seq 1 12); do
  left=0
  for q in "${Q[@]}"; do
    f=${q%%|*}; p=${q#*|}
    [ -e wayback-cdx/raw/$f ] && ! grep -q "Temporarily Offline" wayback-cdx/raw/$f && continue
    python3 scripts/pfetch.py wayback-cdx "https://web.archive.org/cdx/search/cdx?$p" $f >/dev/null 2>&1
    if grep -q "Temporarily Offline" wayback-cdx/raw/$f 2>/dev/null || [ ! -e wayback-cdx/raw/$f ]; then left=$((left+1)); echo "$(date -u +%T) round $round $f still offline"; break; else echo "$(date -u +%T) $f ok $(wc -l < wayback-cdx/raw/$f)"; fi
  done
  [ $left -eq 0 ] && { echo ALLDONE; exit 0; }
  sleep 600
done
echo GAVEUP
