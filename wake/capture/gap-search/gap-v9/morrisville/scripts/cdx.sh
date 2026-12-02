#!/bin/bash
# usage: cdx.sh <outfile> <cdx query string (after ?)>   one client, >=6 s between requests, retry on 5xx/offline (max 4)
out=$1; q=$2
for i in 1 2 3 4; do
  sleep $((6 + (i-1)*30))
  code=$(curl -sS -m 240 -A "Mozilla/5.0" -o "$out" -w '%{http_code}' "https://web.archive.org/cdx/search/cdx?$q")
  if [ "$code" = 200 ] && ! grep -q "Temporarily Offline\|Gateway Time-out" "$out"; then echo "$out ok $(wc -l < $out)"; exit 0; fi
  echo "$out try $i -> $code"
  [ "$code" = 429 ] && { echo "429 stop"; exit 2; }
done; exit 1
