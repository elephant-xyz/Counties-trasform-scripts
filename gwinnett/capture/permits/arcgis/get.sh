#!/bin/bash
# get.sh <source-name> <file-name> <url> [curl args...]: one polite GET, saved with a receipt (url, time, status, bytes, sha256)
# honest user agent; no retries on 403/429; sleeps 2 s after each call
set -u
name="$1"; file="$2"; url="$3"; shift 3
dir="${GWINNETT_REPAIR_DIR:?}/gwinnett-ga-permits-v4/source/$name"; mkdir -p "$dir"
out="$dir/$file"
status=$(curl -sS -L --max-time 120 -A "county-permit-research/1.0 (scripted client; curl)" -o "$out" -w '%{http_code}' "$@" "$url" 2>>"$dir/curl-errors.log") || status="curl_error"
bytes=$(stat -f %z "$out" 2>/dev/null || echo 0); sha=$(shasum -a 256 "$out" 2>/dev/null | cut -d' ' -f1)
python3 -I -c 'import json,sys; print(json.dumps({"url":sys.argv[1],"fetched_at":sys.argv[2],"status":sys.argv[3],"bytes":int(sys.argv[4]),"sha256":sys.argv[5],"file":sys.argv[6]}))' "$url" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$status" "$bytes" "$sha" "$file" >> "$dir/receipts.ndjson"
echo "$status $bytes $file"
sleep 2
