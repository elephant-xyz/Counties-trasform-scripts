#!/bin/bash
# fetch-layer.sh <source-name> <layer url> <outFields> <total> [page size]: page through a public ArcGIS layer (attributes only), one request at a time via get.sh
name="$1"; url="$2"; fields="$3"; total="$4"; ps="${5:-2000}"
for ((o=0; o<total; o+=ps)); do
  f=$(printf 'page-%07d.json' "$o"); [ -s "${GWINNETT_REPAIR_DIR:?}/gwinnett-ga-permits-v4/source/$name/$f" ] && continue
  "$(dirname "$0")/get.sh" "$name" "$f" "$url/query?where=1%3D1&outFields=$fields&returnGeometry=false&orderByFields=OBJECTID&resultOffset=$o&resultRecordCount=$ps&f=json" || break
done
