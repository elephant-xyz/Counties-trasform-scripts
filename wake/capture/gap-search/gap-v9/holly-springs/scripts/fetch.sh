#!/bin/bash
# usage: fetch.sh <url> <outfile> [min_gap_seconds]
# One request, single client per host (flock-style via mkdir lock), min gap per host enforced
# from a per-host timestamp file. Appends a receipt to ../receipts.ndjson (relative to script dir).
# Stops (exit 3) on 401/403/429.
set -u
U="$1"; F="$2"; GAP="${3:-10}"
BASE=${WAKE_WORK_DIR}/track-e/gap-v9/holly-springs
H=$(echo "$U" | awk -F/ '{print $3}')
L=$BASE/.locks; mkdir -p "$L" "$(dirname "$F")"
until mkdir "$L/$H.lock" 2>/dev/null; do sleep 1; done
trap 'rmdir "$L/$H.lock"' EXIT
LAST=$(cat "$L/$H.last" 2>/dev/null || echo 0); NOW=$(date +%s)
W=$(( LAST + GAP - NOW )); [ $W -gt 0 ] && sleep $W
T=$(date -u +%FT%TZ)
r=$(curl -sS -m 300 -A "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36" \
  -H "Accept-Language: en-US,en;q=0.9" -o "$F" -w '%{http_code}\t%{url_effective}\t%{redirect_url}\t%{content_type}' "$U" 2>&1)
date +%s > "$L/$H.last"
code=$(echo "$r" | cut -f1); eff=$(echo "$r" | cut -f2); red=$(echo "$r" | cut -f3); ct=$(echo "$r" | cut -f4)
B=$(stat -f %z "$F" 2>/dev/null || echo 0); S=$(shasum -a 256 "$F" 2>/dev/null | cut -d' ' -f1)
python3 -c 'import json,sys;print(json.dumps(dict(url=sys.argv[1],time=sys.argv[2],status=int(sys.argv[3]) if sys.argv[3].isdigit() else sys.argv[3],bytes=int(sys.argv[4]),sha256=sys.argv[5],redirect=sys.argv[6],content_type=sys.argv[7],file=sys.argv[8])))' \
  "$U" "$T" "$code" "$B" "$S" "$red" "$ct" "$F" >> $BASE/receipts.ndjson
echo "$code $B $F $red"
case "$code" in 401|403|429) echo "STOP $code $U" >> $BASE/stops.log; exit 3;; esac
exit 0
