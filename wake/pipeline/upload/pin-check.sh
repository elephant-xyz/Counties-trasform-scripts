#!/bin/bash
# Ask Filebase (Kubo RPC pin/ls, recursive) whether each root is pinned. Token = base64(ACCESS:SECRET:BUCKET), never printed.
set -uo pipefail
set -a; . "${FILEBASE_ENV_FILE}"; set +a
TOKEN=$(printf '%s:%s:%s' "$FILEBASE_ACCESS_KEY" "$FILEBASE_SECRET_KEY" "$FILEBASE_BUCKET" | base64 | tr -d '\n')
HDR=$(mktemp); chmod 600 "$HDR"; printf 'Authorization: Bearer %s\n' "$TOKEN" > "$HDR"; trap 'rm -f "$HDR"' EXIT
for cid in "$@"; do
  res=$(curl -s -m 60 -X POST -H @"$HDR" "https://rpc.filebase.io/api/v0/pin/ls?arg=$cid&type=recursive")
  if echo "$res" | grep -q "\"$cid\""; then echo "PINNED  $cid"; else echo "NOT PINNED  $cid  ($(echo "$res" | head -c 160))"; fi
done
