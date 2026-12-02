#!/bin/bash
# usage: fetch.sh <url> <outfile> <receipts.ndjson>  -- one request, saves body + receipt; caller paces (>=2s/host)
url="$1"; out="$2"; rec="$3"
t=$(date -u +%Y-%m-%dT%H:%M:%SZ)
code=$(curl -sS -L --max-time 120 -A "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36" -H "Accept-Language: en-US,en;q=0.9" -o "$out" -w '%{http_code}' "$url")
b=$(stat -f %z "$out" 2>/dev/null || echo 0); s=$(shasum -a 256 "$out" | cut -d' ' -f1)
python3 -c 'import json,sys; print(json.dumps({"url":sys.argv[1],"time":sys.argv[2],"status":int(sys.argv[3]),"bytes":int(sys.argv[4]),"sha256":sys.argv[5],"file":sys.argv[6]}))' "$url" "$t" "$code" "$b" "$s" "$out" >> "$rec"
echo "$code $b $out"
