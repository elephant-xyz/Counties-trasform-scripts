#!/bin/bash
# Waits for a free full-conversion slot (shared by parallel agents), runs the full conversion, frees the slot.
S="${SLOT_DIR:-${TMPDIR:-/tmp}}"   # folder shared by parallel conversions; was a fixed scratch path
cd "${REPAIR_JOB_ROOT:-.}" || exit 1
while true; do
  for n in 1 2; do
    if mkdir "$S/convert-slot-$n" 2>/dev/null; then SLOT="$S/convert-slot-$n"; break 2; fi
  done
  sleep 120
done
echo "tarrant-tx $(date -u +%FT%TZ)" > "$SLOT.owner-tarrant"
echo "slot $SLOT taken $(date -u +%FT%TZ)"
start=$(date +%s)
node convert.mjs tarrant-tx --full; rc=$?
rmdir "$SLOT"; rm -f "$SLOT.owner-tarrant"
echo "slot freed $(date -u +%FT%TZ) rc=$rc wall=$(( $(date +%s) - start ))s"
exit $rc
