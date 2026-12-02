#!/bin/bash
# usage: wayback-get.sh <outdir> <timestamp> <original_url> <filename>   (one request, receipt appended)
D=$1; ts=$2; O=$3; f=$4; mkdir -p $D/raw; cd $D/raw; [ -s "$f" ] && exit 0
U="https://web.archive.org/web/${ts}id_/$O"; T=$(date -u +%FT%TZ)
code=$(curl -sS -m 900 -L -A "Mozilla/5.0" -o "$f" -w '%{http_code}' "$U"); B=$(stat -f %z "$f"); S=$(shasum -a 256 "$f" | cut -d' ' -f1)
echo "{\"url\":\"$U\",\"time\":\"$T\",\"status\":$code,\"bytes\":$B,\"sha256\":\"$S\",\"original\":\"$O\",\"wayback_timestamp\":\"$ts\"}" >> ../receipts.ndjson
echo "$f $code $B"; sleep 5
