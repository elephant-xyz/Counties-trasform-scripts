#!/bin/bash
# Pack the date-fill results into a cumulative handoff snapshot and push it.
# Usage: bash snapshot.sh            (progress snapshot)
#        bash snapshot.sh --final    (last snapshot; also writes wake-dates/FINAL)
set -euo pipefail
REPO="${MINING_HANDOFF_DIR}"; RES="${RESULTS:-${WAKE_WORK_DIR}/results/dates-fill}"
OUT="$REPO/wake-dates/snapshots"; TS=$(date -u +%Y%m%d-%H%M); NAME="snapshot-$TS"
python3 -I "$REPO/tasks/wake-dates-fill/coverage.py" --results "$RES" > /dev/null
for f in dates.csv sources.csv notes.md coverage.csv; do [ -f "$RES/$f" ] || { echo "missing $RES/$f"; exit 1; }; done
# Rule: no undated permits. Every dates.csv row needs at least one ISO date; abort otherwise.
python3 -I - "$RES/dates.csv" <<'PY2' || exit 1
import csv, re, sys
D = ('application_date', 'issue_date', 'completion_date', 'final_inspection_date', 'close_date')
iso = re.compile(r'^\d{4}-\d{2}-\d{2}$'); bad = []
for i, r in enumerate(csv.DictReader(open(sys.argv[1], newline='', encoding='utf-8')), 2):
    if not any(iso.match((r.get(d) or '').strip()) for d in D): bad.append(i)
if bad:
    print(f"refusing snapshot: {len(bad)} undated row(s) in dates.csv (lines {bad[:10]}...). Remove them; undated permits are never added.")
    sys.exit(1)
PY2
mkdir -p "$OUT"; STAGE=$(mktemp -d); mkdir "$STAGE/$NAME"
cp "$RES"/dates.csv "$RES"/sources.csv "$RES"/notes.md "$RES"/coverage.csv "$STAGE/$NAME/"
[ -d "$RES/raw-manifest" ] && cp -R "$RES/raw-manifest" "$STAGE/$NAME/"
(cd "$STAGE/$NAME" && shasum -a 256 $(find . -type f ! -name SHA256SUMS | sort) > SHA256SUMS)
tar -czf "$OUT/$NAME.tgz" -C "$STAGE" "$NAME"; rm -rf "$STAGE"
SZ=$(stat -f %z "$OUT/$NAME.tgz"); [ "$SZ" -lt 90000000 ] || { echo "snapshot $SZ bytes is over 90 MB; stop and tell the owner"; rm "$OUT/$NAME.tgz"; exit 1; }
(cd "$OUT" && shasum -a 256 "$NAME.tgz" > "$NAME.tgz.sha256")
echo "$NAME" > "$REPO/wake-dates/LATEST.txt"
[ "${1:-}" = "--final" ] && date -u +%Y-%m-%dT%H:%M:%SZ > "$REPO/wake-dates/FINAL"
cd "$REPO" && git add wake-dates tasks/wake-dates-fill && git commit -q -m "Wake dates fill: $NAME${1:+ (final)}" && git pull -q --rebase && git push -q origin main && echo "pushed $NAME"
