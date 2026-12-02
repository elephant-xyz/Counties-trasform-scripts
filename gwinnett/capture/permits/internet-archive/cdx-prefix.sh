#!/bin/bash
# Internet Archive CDX: every capture (no mimetype filter, no collapse beyond digest) under a URL prefix.
# Usage: cdx-prefix.sh <name> <url-prefix>   -> source/wayback-cdx/prefix-<name>.json + cdx-receipts.tsv
cd "${GWINNETT_REPAIR_DIR:?}/gwinnett-ga-permits-v3/source/wayback-cdx"
UA='county-permit-research/1.0 (public records research)'
name=$1; pre=$2; [ -s "prefix-$name.json" ] && exit 0
url="https://web.archive.org/cdx/search/cdx?url=$pre&matchType=prefix&output=json&fl=original,timestamp,mimetype,statuscode,digest,length&collapse=digest&limit=50000"
for a in 1 2 3 4 5; do code=$(curl -s -o "prefix-$name.json.tmp" -w '%{http_code}' -A "$UA" --max-time 300 "$url"); [ "$code" = 200 ] && break; sleep $((20*a)); done
mv "prefix-$name.json.tmp" "prefix-$name.json"; printf '%s\t%s\t%s\t%s\t%s\n' "$(date -u +%FT%TZ)" "prefix-$name" "$code" "$(wc -c <"prefix-$name.json")" "$url" >> cdx-receipts.tsv
echo "prefix-$name $code $(grep -c '^\[' "prefix-$name.json")"; sleep 3
