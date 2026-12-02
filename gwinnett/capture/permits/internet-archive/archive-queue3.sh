#!/bin/bash
# Serial web.archive.org queue (resumed after the disk pause): waits for the CDX listings, then fetches the
# remaining Snellville captures (each fetch skips files already in its manifest).
HERE="$(cd "$(dirname "$0")" && pwd)"; SNV="$HERE/../snellville"
cd "${GWINNETT_REPAIR_DIR:?}/gwinnett-ga-permits-v3"
while pgrep -f 'cdx-domains.sh|cdx-prefix.sh' >/dev/null; do sleep 15; done
for l in "$SNV/snellville-list.tsv" "$SNV/snellville-gov-list.tsv" "$SNV/snellville-vertical-list.tsv"; do
  g=$(df -g "$GWINNETT_REPAIR_DIR" | awk 'NR==2{print $4}'); [ "$g" -lt 80 ] && { echo "disk ${g}G, stop"; exit 1; }
  node "$SNV/fetch-wayback-list.mjs" "$l" source/snellville/wayback
done
echo queue3 done
