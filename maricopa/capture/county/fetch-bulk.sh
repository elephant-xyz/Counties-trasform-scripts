#!/bin/bash
# Maricopa County Assessor free bulk files (ArcGIS Hub items owned by MaricopaAssessorGIS, access public).
# No form, login or fee. One file at a time, resumable (curl -C -), receipt per file.
# Usage: fetch-bulk.sh <source-dir>
set -u
OUT=${1:?source dir}; mkdir -p "$OUT"
ITEMS="936bbba512bf4c368618cc6e79e64668:Secured_Master.zip e22983d41d91490d90965544b718a120:Residential_Master.zip f3484c72a938497286adc4e5de7e9963:Sales_Affidavits.zip c937f17330f64e64abd41976fc8bb17f:Parcels.zip 12ce08cf4d264f9d97bb7ef4d6eb9944:Commercial_Master.zip 0b5770a1b73f4637b8f92f088465890b:Apartment_Master.zip"
for it in $ITEMS; do
  id=${it%%:*}; f=${it#*:}
  url="https://www.arcgis.com/sharing/rest/content/items/$id/data"
  curl -sS "https://www.arcgis.com/sharing/rest/content/items/$id?f=json" -o "$OUT/$f.item.json"
  want=$(python3 -I -c "import json,sys;print(json.load(open(sys.argv[1]))['size'])" "$OUT/$f.item.json")
  have=$(stat -f %z "$OUT/$f" 2>/dev/null || echo 0)
  if [ "$have" = "$want" ]; then echo "$(date -u +%FT%TZ) $f complete ($have)"; continue; fi
  for try in 1 2 3 4 5 6; do
    code=$(curl -sS -L -C - --retry 3 --retry-delay 10 -A "county-data-research/1.0" -o "$OUT/$f" -w "%{http_code}" "$url")
    have=$(stat -f %z "$OUT/$f" 2>/dev/null || echo 0)
    echo "$(date -u +%FT%TZ) $f try $try http $code bytes $have/$want"
    [ "$have" = "$want" ] && break; sleep $((try*15))
  done
  if head -c 2 "$OUT/$f" | grep -q PK; then :; else echo "NOT A ZIP: $f (challenge page?)"; exit 2; fi
  sha=$(shasum -a 256 "$OUT/$f" | cut -d' ' -f1)
  printf '{"url":"%s","item":"%s","file":"%s","bytes":%s,"sha256":"%s","fetched_at":"%s"}\n' "$url" "$id" "$f" "$have" "$sha" "$(date -u +%FT%TZ)" > "$OUT/$f.receipt.json"
  sleep 5
done
echo DONE
