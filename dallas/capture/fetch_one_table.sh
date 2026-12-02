#!/bin/bash
cd ${DALLAS_WORKDIR:?set DALLAS_WORKDIR}
g=$1; t=$2; i=$3; c=$4; b=$5
f=published/tables/$g/$t.part$i.parquet
[ -f "$f" ] && [ "$(stat -f %z "$f")" = "$b" ] && exit 0
curl -sS --retry 5 -m 3600 -o "$f.tmp" "https://ipfs.filebase.io/ipfs/$c" -w "$g $t %{http_code} %{size_download} %{time_total}\n" && [ "$(stat -f %z "$f.tmp")" = "$b" ] && mv "$f.tmp" "$f"
