#!/bin/bash
# Single-stream import of one CAR into Filebase through its Kubo RPC (dag/import, pin-roots=true).
# Completion is judged by pin/ls, not by the HTTP reply, which Filebase may hold for a long time.
# Usage: rpcimport.sh <name> <car-file> <root-cid>. Token = base64(ACCESS:SECRET:BUCKET), never printed.
set -uo pipefail
NAME=$1; CAR=$2; ROOT=$3
OUT=${WAKE_WORK_DIR}/upload; mkdir -p "$OUT"
set -a; . "${FILEBASE_ENV_FILE}"; set +a
TOKEN=$(printf '%s:%s:%s' "$FILEBASE_ACCESS_KEY" "$FILEBASE_SECRET_KEY" "$FILEBASE_BUCKET" | base64 | tr -d '\n')
HDR=$(mktemp); chmod 600 "$HDR"; printf 'Authorization: Bearer %s\n' "$TOKEN" > "$HDR"; trap 'rm -f "$HDR"' EXIT
caffeinate -dims -w $$ &
echo "== $NAME rpc start $(date -u +%FT%TZ) root=$ROOT size=$(stat -f%z "$CAR")"
curl -sS -X POST -H @"$HDR" -F "file=@$CAR;type=application/vnd.ipld.car" \
  "https://rpc.filebase.io/api/v0/dag/import?pin-roots=true&stats=true" > "$OUT/$NAME.rpc.json" 2> "$OUT/$NAME.rpc.err" &
CURL=$!
while kill -0 $CURL 2>/dev/null; do
  sleep 60
  if curl -s -m 60 -X POST -H @"$HDR" "https://rpc.filebase.io/api/v0/pin/ls?arg=$ROOT&type=recursive" | grep -q "\"$ROOT\""; then
    echo "== $NAME PINNED (pin/ls recursive) $(date -u +%FT%TZ)"; kill $CURL 2>/dev/null; exit 0
  fi
done
wait $CURL; rc=$?
echo "== $NAME curl exit $rc $(date -u +%FT%TZ); reply: $(head -c 300 "$OUT/$NAME.rpc.json")"
if curl -s -m 60 -X POST -H @"$HDR" "https://rpc.filebase.io/api/v0/pin/ls?arg=$ROOT&type=recursive" | grep -q "\"$ROOT\""; then
  echo "== $NAME PINNED (pin/ls recursive) $(date -u +%FT%TZ)"; exit 0
fi
echo "== $NAME NOT PINNED $(date -u +%FT%TZ)"; exit 1
