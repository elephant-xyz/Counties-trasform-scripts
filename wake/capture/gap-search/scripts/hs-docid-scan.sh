#!/bin/bash
# Resumable scan of Holly Springs DocumentCenter IDs: records the 301 Location (document name) only. 1 request / 2.2 s.
OUT=${WAKE_WORK_DIR}/track-e/holly-springs-docs/raw/docid-scan.tsv
touch "$OUT"
LAST=$(tail -1 "$OUT" | cut -f1); START=${LAST:-$1}; [ -n "$LAST" ] && START=$((LAST+1))
for ((i=START;i<=$2;i++)); do
  r=$(curl -sS -m 30 -A "Mozilla/5.0" -o /dev/null -r 0-0 -w '%{http_code}\t%{redirect_url}' "https://www.hollyspringsnc.gov/DocumentCenter/View/$i" 2>&1)
  code=${r%%$'\t'*}
  printf '%s\t%s\t%s\n' "$i" "$(date -u +%FT%TZ)" "$r" >> "$OUT"
  case "$code" in 401|403|429) echo "STOP $code at $i" >> "$OUT.log"; exit 1;; esac
  sleep 2.2
done
echo done >> "$OUT.log"
