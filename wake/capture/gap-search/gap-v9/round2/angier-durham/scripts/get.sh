#!/bin/bash
# usage: get.sh <url> <outfile>   one paced GET + receipt into round2 receipts.ndjson
# pacing per host: angier.org 10 s (Crawl-delay), web.archive.org 6 s, others 2.5 s. Stops (exit 9) on 401/403/429.
D=${WAKE_WORK_DIR}/track-e/gap-v9/round2/angier-durham
url="$1"; out="$2"; mkdir -p "$(dirname "$out")"
host=$(echo "$url" | awk -F/ '{print $3}')
case "$host" in *angier.org) gap=10;; web.archive.org) gap=6;; *) gap=2.5;; esac
stamp="$D/work/.last-$host"
if [ -f "$stamp" ]; then
  last=$(cat "$stamp"); now=$(python3 -c 'import time;print(time.time())')
  w=$(python3 -c "print(max(0,$gap-($now-$last)))"); python3 -c "import time;time.sleep($w)"
fi
t=$(date -u +%Y-%m-%dT%H:%M:%SZ)
code=$(curl -sS -L --max-time 180 -A "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36" -H "Accept-Language: en-US,en;q=0.9" -o "$out" -w '%{http_code}' "$url")
python3 -c 'import time;print(time.time())' > "$stamp"
b=$(stat -f %z "$out" 2>/dev/null || echo 0); s=$(shasum -a 256 "$out" 2>/dev/null | cut -d' ' -f1)
python3 -c 'import json,sys; print(json.dumps({"url":sys.argv[1],"time":sys.argv[2],"status":int(sys.argv[3]),"bytes":int(sys.argv[4]),"sha256":sys.argv[5],"file":sys.argv[6]}))' "$url" "$t" "$code" "$b" "$s" "$out" >> "$D/receipts.ndjson"
echo "$code $b $out"
case "$code" in 401|403|429) exit 9;; esac
