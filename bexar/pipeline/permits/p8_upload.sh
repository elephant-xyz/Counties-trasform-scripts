#!/bin/bash
# Part 8 upload (as part 7 upload11*.sh + use-oracle car-publication step 6): complete tables CAR built locally (part-cars.mjs +
# full-tables-car.mjs), then in parallel: archive import=car, tables-full import=car, the archive CAR as one file via Kubo RPC add.
set -u
set -a; . $FILEBASE_ENV_FILE; set +a
export AWS_ACCESS_KEY_ID="$FILEBASE_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$FILEBASE_SECRET_KEY"
O=$BEXAR_DATA_DIR/converted12/publish/pi-pr8; B=$(cd "$(dirname "$0")" && pwd); S=$O/upload-status.txt
export ATLAS=$BEXAR_DATA_DIR/atlas-git/pr8
A="aws --endpoint-url https://s3.filebase.com --region us-east-1 --cli-read-timeout 3600"
R=$(jq -r .steps.hash.root $O/READY.json); T=$(jq -r .steps.export_tables.root $O/READY.json)
K=atlas/TX/bexar/property_improvement; CAR=$O/bexar-property_improvement.car; FULL=$O/tables-full.import.car
TOKEN=$(printf %s "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n')
if [ ! -f $O/upload.started ]; then
  touch $O/upload.started; : > $S
  ( $A s3 cp $CAR "s3://$FILEBASE_BUCKET/$K/$R.import.car" --metadata import=car --only-show-errors > $O/importcar.log 2>&1; echo "archive import exit $?" >> $S ) &
  ( curl -sfS -X POST -H "Authorization: Bearer $TOKEN" -F file=@$CAR \
      "https://rpc.filebase.io/api/v0/add?pin=true&cid-version=1&raw-leaves=true&chunker=size-262144" > $O/caradd.json 2> $O/caradd.err
    echo "car add exit $? $(tail -n1 $O/caradd.json | jq -r .Hash 2>/dev/null)" >> $S ) &
  ( cd /tmp && node $B/part-cars.mjs $O/tables $O/part-cars > $O/part-cars.log 2>&1 && \
    node $B/full-tables-car.mjs $T $O/tables $CAR $O/part-cars $FULL > $O/fulltables.log 2>&1; echo "full tables car exit $?" >> $S
    $A s3 cp $FULL "s3://$FILEBASE_BUCKET/$K/$T.tables-full.import.car" --metadata import=car --only-show-errors > $O/importtablesfull.log 2>&1
    echo "tables full import exit $?" >> $S ) &
  wait; echo "done $(date -u +%T)" >> $S
fi
