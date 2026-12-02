#!/bin/bash
# One big upload at a time: the permits single-file car waits for the county upload to finish.
C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; cd "$W"
# stop the permits script as soon as it reaches its single-file upload (tables are small and may finish)
until grep -q "single-file car\|FAILED\|UPLOAD_DONE" logs/upload-pi-packed.log; do sleep 2; done
if grep -q "single-file car" logs/upload-pi-packed.log && ! grep -q "UPLOAD_DONE" logs/upload-pi-packed.log; then pkill -f "upload-packed.sh $W/work/pi-packed"; pkill -f "aws s3 cp mecklenburg-property_improvement.car"; echo "$(date -u +%FT%TZ) permits single-file upload deferred until the county upload is done" >> logs/upload-pi-packed.log; fi
until grep -q "UPLOAD_DONE\|FAILED" logs/upload-county-packed.log; do sleep 30; done
grep -q "FAILED" logs/upload-pi-packed.log && { echo "$(date -u +%FT%TZ) permits upload had FAILED earlier; not resumed automatically" >> logs/upload-pi-packed.log; exit 1; }
grep -q "UPLOAD_DONE" logs/upload-pi-packed.log || "$C/pipeline/with-filebase.py" --s3 "$C/pipeline/upload-packed.sh" "$W/work/pi-packed" mecklenburg-property_improvement.car property_improvement >> logs/upload-pi-packed.log 2>&1
