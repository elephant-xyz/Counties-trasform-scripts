#!/bin/bash
cd ${WAKE_WORK_DIR}/track-e/gap-v9/cary
for ts in 20241204051904 20241215195340 20250201014549 20261106115014; do
  f=wayback-inspections/raw/pi-$ts.csv.raw
  grep -q "\"file\": \"raw/pi-$ts.csv.raw\"" wayback-inspections/receipts.ndjson 2>/dev/null && grep "raw/pi-$ts" wayback-inspections/receipts.ndjson | grep -q '"status": 200' && continue
  PFETCH_TIMEOUT=1200 python3 scripts/pfetch.py wayback-inspections "https://web.archive.org/web/${ts}id_/https://data.townofcary.org/api/v2/catalog/datasets/permit-inspections/exports/csv" pi-$ts.csv.raw --gap 8
done
ls -la wayback-inspections/raw
