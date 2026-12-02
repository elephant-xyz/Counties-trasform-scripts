#!/usr/bin/env bash
# Cobb full-20261126 permit-pass tick (run by cobb-permits-enqueue.timer).
# 1. Is appraisal drained? (no non-completed Parcel invocations in Restate)
# 2. Enqueue PermitHarvest for every newly ready parcel (scope `permits`;
#    already-harvested parcels are skipped, sends are idempotency-keyed).
# 3. If appraisal was drained BEFORE this pass and the pass succeeded, it was
#    the final pass: write a marker and disable the timer.
set -uo pipefail
RUNTIME=${ORACLE_RUNTIME_DIR:?set ORACLE_RUNTIME_DIR}
NODE=${NODE:-$(command -v node)}
ADMIN=${RESTATE_ADMIN_URL:-http://127.0.0.1:19070}
JOB=${COBB_JOB:-full-20261126}
cd "$RUNTIME" || exit 1
STATE=data/runs/cobb/$JOB
mkdir -p "$STATE"

pending=$(curl -sf "$ADMIN/query" --json \
  "{\"query\":\"select count(*) as n from sys_invocation where target_service_name = 'Parcel' and status != 'completed'\"}" \
  | jq -r '.rows[0].n // empty')
if [[ -z "$pending" ]]; then
  echo "$(date -Is) restate query failed; skipping tick" >&2
  exit 1
fi
min_age=90
[[ "$pending" -eq 0 ]] && min_age=0
echo "$(date -Is) parcel_pending=$pending min_age=$min_age"

"$NODE" --env-file-if-exists=.env bin/enqueue-permits.ts \
  --county cobb --job "$JOB" --seed seeds/cobb.csv --scope permits --parallel 16 --min-age "$min_age"
rc=$?

if [[ "$pending" -eq 0 && $rc -eq 0 ]]; then
  echo "$(date -Is) appraisal drained and final permit enqueue pass done; disabling timer" | tee -a "$STATE/permits-enqueue-final.txt"
  systemctl --user disable --now cobb-permits-enqueue.timer
fi
exit $rc
