#!/bin/bash
# Fetch DCAD data-product ZIPs with receipts. Usage: fetch_dcad.sh "<dir>" <file>...
set -u
out=${DALLAS_WORKDIR:?set DALLAS_WORKDIR}/captures/dcad
dir="$1"; shift
for f in "$@"; do
  url="https://www.dallascad.org/ViewPDFs.aspx?type=3&id=%5C%5CDCAD.ORG%5CWEB%5CWEBDATA%5CWEBFORMS%5C${dir// /%20}%5C$f"
  t=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  code=$(curl -sS -m 1800 -A 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36' -o "$out/$f" -w '%{http_code}' "$url")
  b=$(stat -f %z "$out/$f"); s=$(shasum -a 256 "$out/$f" | cut -d' ' -f1)
  printf '{"url":"%s","method":"GET","params":{"type":"3","id":"\\\\\\\\DCAD.ORG\\\\WEB\\\\WEBDATA\\\\WEBFORMS\\\\%s\\\\%s"},"fetched_at":"%s","http_status":%s,"bytes":%s,"sha256":"%s"}\n' "$url" "$dir" "$f" "$t" "$code" "$b" "$s" >> "$out/receipts.jsonl"
  echo "$f $code $b"
done
