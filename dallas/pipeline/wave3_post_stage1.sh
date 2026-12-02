#!/bin/bash
# After stage1: require exit=0 everywhere, build the complete tables CAR, copy both CARs to the transfer bucket.
CODE=$(cd "$(dirname "$0")/.." && pwd)  # this county folder
set -u
WD=${DALLAS_WORKDIR:?set DALLAS_WORKDIR}; cd $WD
until grep -q " end property_improvement" logs/wave3/stage1.log; do sleep 30; done
cat logs/wave3/stage1.log
if grep -E "exit=[1-9]" logs/wave3/stage1.log; then echo "STAGE1_FAILED"; exit 1; fi
cd out/wave3
$WD/.venv/bin/python $CODE/pipeline/unixfs_car.py car dallas-property_improvement-tables dallas-property_improvement-tables-full.car > tables-full-car.json || { echo TABLES_CAR_FAILED; exit 1; }
cat tables-full-car.json
export AWS_PROFILE=${AWS_PROFILE:?} AWS_REGION=us-east-1; B=s3://${TRANSFER_BUCKET:?}/wave3
aws s3 cp dallas-property_improvement-tables-full.car $B/dallas-property_improvement-tables-full.car --only-show-errors && echo TABLES_OK $(date -u +%T)
aws s3 cp dallas-property_improvement.car $B/dallas-property_improvement.car --only-show-errors && echo ARCHIVE_OK $(date -u +%T)
echo POST_DONE
