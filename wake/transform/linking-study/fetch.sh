#!/bin/bash
# usage: fetch.sh <url> <outdir>  -- one GET, writes file + .receipt.json
set -u
url="$1"; out="$2"; mkdir -p "$out"; name=$(basename "$url")
start=$(date -u +%Y-%m-%dT%H:%M:%SZ)
code=$(curl -sS -m 14400 -A "Mozilla/5.0 (compatible; bulk-download)" -D "$out/$name.headers.txt" -o "$out/$name" -w '%{http_code}' "$url")
end=$(date -u +%Y-%m-%dT%H:%M:%SZ)
size=$(stat -f %z "$out/$name"); sha=$(shasum -a 256 "$out/$name" | cut -d' ' -f1)
lm=$(grep -i '^last-modified:' "$out/$name.headers.txt" | tail -1 | cut -d' ' -f2- | tr -d '\r')
et=$(grep -i '^etag:' "$out/$name.headers.txt" | tail -1 | cut -d' ' -f2- | tr -d '\r')
cat > "$out/$name.receipt.json" <<J
{"request":{"method":"GET","url":"$url"},"fetched_at":"$start","completed_at":"$end","status":$code,"bytes":$size,"sha256":"$sha","last_modified":"$lm","etag":$( [ -n "$et" ] && echo "$et" | sed 's/^"\(.*\)"$/"\\"\1\\""/' || echo null),"network_note":"US egress via user VPN; one directed download of a bulk file linked from wake.gov data-files pages (approved)."}
J
cat "$out/$name.receipt.json"
