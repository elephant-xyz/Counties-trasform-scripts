#!/bin/bash
HERE=$(cd "$(dirname "$0")" && pwd)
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
  BEXAR_CONVERT_OUT=$O $PY -I $HERE/drive.py $tr --prepared $W/$t-8/prepared --workers 14 --batch 20 > $O/convert-$tr.log 2>&1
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
