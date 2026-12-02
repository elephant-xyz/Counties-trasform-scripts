#!/bin/bash
# OCR every PDF under the given source dirs with ocr-pdf (macOS Vision); output <dir>/../ocr/<subdir>/<file>.ndjson.
# Loops until the fetchers finish (pass --watch), skipping files already done. One OCR at a time.
HERE="$(cd "$(dirname "$0")" && pwd)"
watch=0; [ "$1" = --watch ] && { watch=1; shift; }
while :; do
  did=0
  for d in "$@"; do
    out="$(dirname "$d")/ocr/$(basename "$d")"; mkdir -p "$out"
    for f in "$d"/*.pdf "$d"/*.PDF; do
      [ -f "$f" ] || continue
      o="$out/$(basename "$f").ndjson"; [ -s "$o" ] && continue; [ -e "$o.failed" ] && continue
      head -c 5 "$f" | grep -q '%PDF' || continue
      df_g=$(df -g "${GWINNETT_REPAIR_DIR:?}" | awk 'NR==2{print $4}'); [ "$df_g" -lt 80 ] && { echo "disk $df_g GB, stop"; exit 1; }
      if "$HERE/ocr-pdf" "$f" 300 > "$o.tmp" && [ -s "$o.tmp" ]; then mv "$o.tmp" "$o"; else mv "$o.tmp" "$o.failed"; fi; echo "$(date -u +%FT%TZ) $(wc -l < "$o") $f"; did=1
    done
  done
  [ $watch = 1 ] || break
  [ $did = 0 ] && { pgrep -f 'fetch-(wayback|live)-list.mjs' >/dev/null || pgrep -f cdx-domains.sh >/dev/null || break; sleep 60; }
done
echo finished
