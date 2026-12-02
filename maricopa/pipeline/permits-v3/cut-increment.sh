#!/bin/zsh
# Cut a v3 increment in one command (full conversion only; publishes nothing, opens no PR):
#   zsh repair/maricopa-az-permits-v3/scripts/cut-increment.sh [--parts 6]
# 1. freezes the source: repair/maricopa-az-permits-v3/source-cut/ = symlinks to the v2 sources + a COPY of the Chandler
#    and Peoria Accela windows that have a receipt (the harvesters keep running and never touch source-cut/), and
#    points permits-config.json source.file at it, so every part of the conversion reads the same rows;
# 2. re-links county-tables/parcel to all 18 Maricopa county parts (repair/maricopa-az/convert-full/part-NN/tables/parcel)
#    and stops if any is missing (the roll-deeds reconversion must have finished);
# 3. checks free disk (run-parts needs FLOOR_GB 70 + PART_GB 16 = 86 GB free before each part);
# 4. runs scripts/run-parts.mjs (v2's parts runner, slug v3): writes convert-full/ and convert-full.json shaped like v2's.
set -e
# DRY=1 does steps 1-3 and stops before converting.
H=${0:A:h}; ROOT=${COUNTY_REPAIR_JOB_DIR:?set COUNTY_REPAIR_JOB_DIR}
D=$ROOT/repair/maricopa-az-permits-v3
PARTS_ARG=(--parts 6); [[ "$1" == "--parts" ]] && PARTS_ARG=(--parts $2)
cd $ROOT

# 1. frozen source
rm -rf $D/source-cut; mkdir -p $D/source-cut
for c in county gilbert phoenix peoria tempe; do ln -s ../../maricopa-az-permits-v2/source/$c $D/source-cut/$c; done
ln -s ../../maricopa-az-permits/source/mesa $D/source-cut/mesa
ln -s ../../maricopa-az-permits/source/scottsdale $D/source-cut/scottsdale
# static archived / derived sources (2026-11-27): Internet Archive report copies and the spatial-join lookup
for c in glendale-wayback avondale-wayback tempe-wayback surprise-wayback county-wayback spatial-join; do if [[ -d $D/source/$c ]]; then ln -s ../source/$c $D/source-cut/$c; fi; done
for c in chandler peoria-aca goodyear queen-creek avondale paradise-valley; do
  mkdir -p $D/source-cut/$c/grid
  for r in $D/source/$c/grid/*.receipt.json(N); do
    f=${r%.receipt.json}.ndjson.gz
    [[ -f $f ]] && cp -p $r $f $D/source-cut/$c/grid/
  done
  echo "$c: $(ls $D/source-cut/$c/grid/*.receipt.json(N) | wc -l | tr -d ' ') windows frozen"
done
# Buckeye (EnerGov keyword harvest): freeze the receipts written so far and the pages they name
if [[ -f $D/source/buckeye/kw-receipts.ndjson ]]; then
  mkdir -p $D/source-cut/buckeye/kw
  cp -p $D/source/buckeye/kw-receipts.ndjson $D/source-cut/buckeye/
  node -e 'const fs=require("fs");for(const l of fs.readFileSync(process.argv[1],"utf8").split("\n"))if(l)console.log(JSON.parse(l).file)' $D/source-cut/buckeye/kw-receipts.ndjson | sort -u | while read f; do cp -p $D/source/buckeye/kw/$f $D/source-cut/buckeye/kw/; done
  echo "buckeye: $(wc -l < $D/source-cut/buckeye/kw-receipts.ndjson | tr -d ' ') requests frozen"
fi
node -e '
const fs=require("fs"); const p=process.argv[1]; const c=JSON.parse(fs.readFileSync(p,"utf8"));
c.source.file="source-cut"; c.source.cut_at=new Date().toISOString();
fs.writeFileSync(p, JSON.stringify(c,null,2)+"\n");' $D/permits-config.json

[[ -n "$DRY" ]] && { echo 'DRY: source frozen; checking parts and disk only'; }

# 2. all 18 county parts, or the merged packed county tables (the parts were deleted 2026-11-27 after the merge;
#    convert-full-packed is the county group live in Atlas and Persist, 1,762,180 properties)
missing=0
PACKED=$ROOT/repair/maricopa-az/convert-full-packed/tables/parcel
if [[ ! -d $ROOT/repair/maricopa-az/convert-full && -d $PACKED ]]; then
  rm -rf $D/county-tables/parcel; ln -s ../../maricopa-az/convert-full-packed/tables/parcel $D/county-tables/parcel
  echo "county tables: convert-full-packed ($(ls $PACKED | wc -l | tr -d ' ') parquet files)"
else
for n in $(seq -w 1 18); do
  t=$ROOT/repair/maricopa-az/convert-full/part-$n/tables/parcel
  if [[ -d $t ]]; then ln -sfn ../../../maricopa-az/convert-full/part-$n/tables/parcel $D/county-tables/parcel/part-$n
  else echo "county part-$n has no tables/parcel yet"; missing=1; fi
done
fi
[[ $missing == 0 ]] || { echo "STOP: wait for the Maricopa roll-deeds reconversion to finish all 18 parts"; exit 2; }

# 3. disk
free=$(df -g $ROOT | awk 'NR==2{print $4}')
echo "free disk: ${free} GB"
(( free >= 86 )) || { echo "STOP: run-parts needs >= 86 GB free before each part (FLOOR_GB 70 + PART_GB 16); have ${free} GB"; exit 3; }

[[ -n "$DRY" ]] && { echo 'DRY: not converting'; exit 0; }

# 4. full conversion (resumable: parts with a passing parts/part-<i>.json are not redone; delete parts/ for a fresh cut)
node $H/../permits-v4/run-parts.mjs $PARTS_ARG 2>&1 | tee $D/convert-full.log
