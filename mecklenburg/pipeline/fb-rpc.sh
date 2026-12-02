#!/bin/bash
# usage (inside with-filebase.py): fb-rpc.sh <rpc path with query> [curl args...]; token composed in-process, never printed
TOKEN=$(printf '%s' "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n')
p=$1; shift
exec curl -sS -X POST -H "Authorization: Bearer $TOKEN" "https://rpc.filebase.io/api/v0/$p" "$@"
