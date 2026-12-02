#!/bin/bash
# Permits part 8 (Atlas 263) shell steps, one subcommand each (were p8_rekey.sh, p8_final.sh, p8_upload.sh):
#   p8.sh rekey    re-key the published #257 group onto the live lexicon 820c2a10
#   p8.sh final    convert (build.py drive) the SA relink and staged gap sources, then finalize on the re-keyed group
#   p8.sh upload   build the complete tables CAR (car.mjs) and upload archive and tables to Filebase
HERE=$(cd "$(dirname "$0")" && pwd)

# ---- rekey: was p8_rekey.sh
rekey() {
  # Part 8: re-key the #257 group (converted11 pi-pr7/group, built on schema-cache-6e5202cf) onto the live manifest 820c2a10
  # (only change: new Seed schema bafkreigquj…, adds optional property_has_parcel).
  # Proof root (old-key hash) must equal the #257 root baguqeeraw7zyl6lfzvsf6ndan3wdyd3rbhwnblujio4w725raraavoyhcxfq.
  W=$BEXAR_DATA_DIR/converted12/_work; P=$BEXAR_CONVERT_DIR/publish
  mkdir -p $W/publish; rm -rf $W/publish/published-pi257
  s=$(date +%s)
  cd /tmp && BEXAR_SCHEMA_CACHE=$BEXAR_DATA_DIR/converted/_work/schema-cache-820c2a10 $BEXAR_DATA_DIR/venv/bin/python -I $P/published_from_group.py \
    --rekey-from $BEXAR_DATA_DIR/converted/_work/schema-cache-6e5202cf $BEXAR_DATA_DIR/converted11/publish/pi-pr7/group $W/publish/published-pi257 > $W/rekey8.log 2>&1
  echo "exit $? seconds $(( $(date +%s) - s ))" > $W/rekey8.exit
}

# ---- final: was p8_final.sh
final() {
  # Part 8 FINAL on the live lexicon 820c2a10 (Seed bafkreigquj…, PI bafkreicyzlp…): SA legal relink (final links) + staged gap
  # sources (staged-sources-8.json, already built by hand into _work/staged-8 and _work/sa-8), convert, then finalize on the
  # re-keyed #257 group with the Oracle drops (campus 1,662 + published_remove 10 + BH 3704 replaced).
  O=$BEXAR_DATA_DIR/converted12; W=$O/_work; A=$BEXAR_DATA_DIR/atlas/county8; PY=$BEXAR_DATA_DIR/venv/bin/python3
  PUB=$W/publish/published-pi257; S=$O/final.status
  export BEXAR_ATLAS_DIR=$A BEXAR_SEEDS=$A/published-seeds.jsonl BEXAR_SITUS_TSV=$A/situs.tsv BEXAR_PUBLISHED_PI_DIR=$BEXAR_DATA_DIR/atlas/pi257
  export BEXAR_SCHEMA_CACHE=$BEXAR_DATA_DIR/converted/_work/schema-cache-820c2a10 BEXAR_SEED_CID=bafkreigquj5dtculoggaejynrbqfoz7hwt4gzf3fkpxzdpipeutgqtxcju
  if [ ! -f $O/final.exit ]; then
  cd /tmp; : > $S; s=$(date +%s)
  for t in sa staged; do
    case $t in sa) tr=sa-permits;; staged) tr=staged-sources;; esac
    rm -rf $O/$tr
    BEXAR_CONVERT_OUT=$O $PY -I $HERE/build.py drive $tr --prepared $W/$t-8/prepared --workers 14 --batch 20 > $O/convert-$tr.log 2>&1
    echo "convert $t $? $(tail -1 $O/convert-$tr.log)" >> $S
  done
  while [ ! -f $W/rekey8.exit ]; do sleep 20; done
  echo "rekey $(cat $W/rekey8.exit)" >> $S
  $PY -I $BEXAR_CONVERT_DIR/publish/finalize_pi.py --out $O/publish/pi-pr8 --published $PUB \
    --atlas-page-from $BEXAR_DATA_DIR/atlas-git/main/counties/TX/bexar.json \
    --drop-published-permits $W/drop-published-permits.tsv \
    staged-sources=$O/staged-sources/props sa-permits=$O/sa-permits/props > $O/finalize.log 2>&1
  echo "finalize $?" >> $S
  echo "seconds $(( $(date +%s)-s ))" > $O/final.exit
  fi
}

# ---- upload: was p8_upload.sh
upload() {
  # Part 8 upload (as part 7 upload11*.sh + use-oracle car-publication step 6): complete tables CAR built locally (car.mjs part-cars +
  # full-tables), then in parallel: archive import=car, tables-full import=car, the archive CAR as one file via Kubo RPC add.
  set -u
  set -a; . $FILEBASE_ENV_FILE; set +a
  export AWS_ACCESS_KEY_ID="$FILEBASE_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$FILEBASE_SECRET_KEY"
  O=$BEXAR_DATA_DIR/converted12/publish/pi-pr8; B=$HERE; S=$O/upload-status.txt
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
    ( cd /tmp && node $B/car.mjs part-cars $O/tables $O/part-cars > $O/part-cars.log 2>&1 && \
      node $B/car.mjs full-tables $T $O/tables $CAR $O/part-cars $FULL > $O/fulltables.log 2>&1; echo "full tables car exit $?" >> $S
      $A s3 cp $FULL "s3://$FILEBASE_BUCKET/$K/$T.tables-full.import.car" --metadata import=car --only-show-errors > $O/importtablesfull.log 2>&1
      echo "tables full import exit $?" >> $S ) &
    wait; echo "done $(date -u +%T)" >> $S
  fi
}

case "${1:-}" in
  rekey|final|upload) "$1" ;;
  *) sed -n '2,5p' "$0" >&2; exit 2 ;;
esac
