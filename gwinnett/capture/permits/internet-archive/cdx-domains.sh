#!/bin/bash
# Internet Archive CDX listing of document captures (pdf, xls/xlsx, csv) on each Gwinnett city's own domain.
# One request at a time, >= 3 s apart, honest UA; output source/wayback-cdx/<domain>.json + cdx-receipts.tsv
cd "${GWINNETT_REPAIR_DIR:?}/gwinnett-ga-permits-v3/source/wayback-cdx"
UA='county-permit-research/1.0 (public records research; contact via repo owner)'
for d in "$@"; do
  [ -s "$d.json" ] && continue
  url="https://web.archive.org/cdx/search/cdx?url=$d&matchType=domain&limit=150000&output=json&fl=original,timestamp,mimetype,statuscode,digest,length&collapse=urlkey&filter=mimetype:(application/pdf|application/vnd.*|text/csv|application/octet-stream|application/msword)"
  for a in 1 2 3 4 5 6; do
    code=$(curl -s -o "$d.json.tmp" -w '%{http_code}' -A "$UA" --max-time 300 "$url")
    [ "$code" = 200 ] && break; sleep $((20*a))
  done
  mv "$d.json.tmp" "$d.json"; printf '%s\t%s\t%s\t%s\t%s\n' "$(date -u +%FT%TZ)" "$d" "$code" "$(wc -c <"$d.json")" "$url" >> cdx-receipts.tsv
  echo "$d $code $(grep -c '^\[' "$d.json")"
  sleep 3
done
