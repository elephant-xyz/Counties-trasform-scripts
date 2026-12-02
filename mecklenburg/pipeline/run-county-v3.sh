#!/bin/bash
# County follow-up (455 new parcels, 14 withdrawn): merge -> [validate | export-tables | single-file upload] ->
# identity check -> small import for the root pin -> pin/ls + root readback -> tables import -> pin/ls.
# Run through "$C/pipeline/with-filebase.py" --s3. Resumable by .done-* markers in work/county-v3. One large upload at a time.
set -uo pipefail
C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; V2="${ELEPHANT_CLI:-elephant-cli}"; D="$W/work/county-v3"; J="${COUNTY_REPAIR_JOB_DIR:?set COUNTY_REPAIR_JOB_DIR}"; cd "$D"
S3=(--endpoint-url https://s3.filebase.io); B=$FILEBASE_BUCKET; CAR=mecklenburg-county.car
say() { echo "$(date -u +%FT%TZ) v3 $*"; }
TOKEN() { printf '%s' "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n'; }
pinned() { curl -sS -m 90 -X POST -H "Authorization: Bearer $(TOKEN)" "https://rpc.filebase.io/api/v0/pin/ls?arg=$1&type=recursive" 2>/dev/null | grep -c "\"$1\""; }
OLD=baguqeeraqdcymvgfwy6rbiljjt4wtb6gduw7rwznj534nerqmezy3t663hmq; NEW=$(python3 -c "import json;print(json.load(open('new-hash.json'))['car']['root'])")
if [ ! -f .done-merge ]; then say merge
  node --max-old-space-size=16000 "$C/transform/merge-cars.mjs" --out $CAR --order order.tsv --drop drop.txt --partial partial.car --partial-from new.car published.car:$OLD new.car:$NEW > merge.log 2>&1 || { say "FAILED merge"; tail -3 merge.log; exit 1; }
  head -1 merge.log > car-written.txt; cat merge.log; touch .done-merge; fi
ROOT=$(sed -E 's/.*root ([a-z0-9]+)\).*/\1/' car-written.txt); SIZE=$(stat -f %z $CAR); KEY="NC-mecklenburg-county-$ROOT.car"; say "merged root $ROOT size $SIZE"
# parallel: validate, export, single-file upload
if [ ! -f .done-validate ]; then ( "$V2" validate $CAR --output-csv car-errors.csv > validate-car.log 2>&1 && touch .done-validate ) & VP=$!; else VP=; fi
if [ ! -f .done-export ]; then ( rm -rf tables; "$V2" export-tables $CAR --output tables --output-json tables-export.json --atlas-page "$W/atlas-county/counties/NC/mecklenburg.json" --county mecklenburg --state NC --fips 37119 > export.log 2>&1 && touch .done-export ) & EP=$!; else EP=; fi
if [ ! -f upload-carfile.json ]; then say "single-file car upload started"; ( aws s3 cp "$CAR" "s3://$B/$KEY" "${S3[@]}" --metadata "atlas-root=$ROOT" --cli-read-timeout 0 --only-show-errors && touch .done-carfile-put ) & UP=$!; else UP=; fi
[ -n "$VP" ] && { wait $VP; [ -f .done-validate ] || { say "FAILED validate"; tail -12 validate-car.log; [ -n "$UP" ] && kill $UP 2>/dev/null; exit 1; }; }
say "validate: $(grep -E 'Blocks|Properties|errors|passed' validate-car.log | tr -s ' ' | tr '\n' ';')"
if [ ! -f .done-ids ]; then node --max-old-space-size=16000 "$C/pipeline/check-v3.mjs" $CAR "$ROOT" "$D" > check-ids.json || { say "FAILED identity check $(cat check-ids.json)"; [ -n "$UP" ] && kill $UP 2>/dev/null; exit 1; }; touch .done-ids; fi; say "ids $(cat check-ids.json)"
[ -n "$EP" ] && { wait $EP; [ -f .done-export ] || { say "FAILED export"; tail -5 export.log; exit 1; }; }; TROOT=$(python3 -c "import json;print(json.load(open('tables-export.json'))['root'])"); say "tables root $TROOT $(grep 'Tables written' export.log | sed -E 's/.*\((.*)\)/\1/')"
# small import: root + index + new blocks; pins the DAG if the node already holds the other blocks
if [ ! -f upload-car.json ]; then
  if [ "$(pinned $ROOT)" != "1" ]; then say "small import ($(stat -f %z partial.car) bytes)"; aws s3 cp partial.car "s3://$B/import/NC-mecklenburg-county-$ROOT-partial.car" "${S3[@]}" --metadata "import=car,atlas-root=$ROOT" --only-show-errors || say "small import upload failed"
    P=0; for i in $(seq 1 30); do P=$(pinned $ROOT); [ "$P" = "1" ] && break; sleep 20; done
    if [ "$P" != "1" ]; then say "small import did not pin the root (Pinning-Status: $(aws s3api head-object --bucket "$B" --key "import/NC-mecklenburg-county-$ROOT-partial.car" "${S3[@]}" --query 'Metadata."Pinning-Status"' --output text 2>/dev/null)); full import after the car-file upload"
      [ -n "$UP" ] && wait $UP; aws s3 cp "$CAR" "s3://$B/import/NC-mecklenburg-county-$ROOT.car" "${S3[@]}" --metadata "import=car,atlas-root=$ROOT" --cli-read-timeout 0 --only-show-errors || { say "FAILED full import upload"; exit 1; }
      for i in $(seq 1 90); do P=$(pinned $ROOT); [ "$P" = "1" ] && break; sleep 20; done; [ "$P" = "1" ] || { say "FAILED root not pinned"; exit 1; }; VIA="s3 import=car (full archive)"; else VIA="s3 import=car (root, index and new blocks; other blocks already pinned in the bucket)"; fi
  else VIA="already pinned"; fi
  for a in 1 2 3 4 5 6; do node --input-type=module -e "
import { createHash } from 'node:crypto'; import { digestOf } from '$C/transform/carlib.mjs';
const get = async (c) => { const r = await fetch('https://ipfs.filebase.io/ipfs/' + c + '?format=raw'); const b = Buffer.from(await r.arrayBuffer()); if (r.status !== 200 || !createHash('sha256').update(b).digest().equals(Buffer.from(digestOf(c)))) throw new Error('readback mismatch ' + c + ' HTTP ' + r.status); return b; };
const root = JSON.parse(await get('$ROOT')); const s0 = JSON.parse(await get(root.shards[0]['/'])); await get(s0.properties[0].property_cid['/']); await get(Object.values(s0.properties[0].data_groups)[0]['/']);
const sl = JSON.parse(await get(root.shards[root.shards.length - 1]['/'])); const pl = sl.properties[sl.properties.length - 1]; await get(pl.property_cid['/']);
console.log(JSON.stringify({ root: '$ROOT', properties: root.properties, shards: root.shards.length, pinned: true, via: '$VIA', read_back: ['root', 'shard 0', 'first property seed root and data group', 'last shard', 'last property seed root'], gateway: 'https://ipfs.filebase.io/ipfs/$ROOT' }));" > upload-car.json.tmp 2>readback.err && break; sleep 20; done
  [ -s upload-car.json.tmp ] || { say "FAILED root readback: $(tail -1 readback.err | cut -c1-200)"; exit 1; }; mv upload-car.json.tmp upload-car.json; fi
say "archive $(cat upload-car.json)"
[ -n "$UP" ] && wait $UP
if [ ! -f upload-carfile.json ]; then [ -f .done-carfile-put ] || { say "FAILED single-file upload"; exit 1; }
  CID=""; for i in $(seq 1 60); do CID=$(aws s3api head-object --bucket "$B" --key "$KEY" "${S3[@]}" --query 'Metadata.[Cid,cid]' --output text 2>/dev/null | tr '\t' '\n' | grep -v None | head -1); [ -n "$CID" ] && break; CID=""; sleep 10; done; [ -n "$CID" ] || { say "FAILED no cid metadata"; exit 1; }
  HS=$(aws s3api head-object --bucket "$B" --key "$KEY" "${S3[@]}" --query ContentLength --output text); [ "$HS" = "$SIZE" ] || { say "FAILED car file size $HS != $SIZE"; exit 1; }
  case "$CID" in Qm*) CID=$(node -e "
const A='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';let n=0n;for(const c of process.argv[1])n=n*58n+BigInt(A.indexOf(c));let h=n.toString(16);if(h.length%2)h='0'+h;
const b=Buffer.concat([Buffer.from([1,0x70]),Buffer.from(h,'hex')]);const B='abcdefghijklmnopqrstuvwxyz234567';let o='b',bits=0,v=0;for(const x of b){v=(v<<8)|x;bits+=8;while(bits>=5){bits-=5;o+=B[(v>>bits)&31];}v&=(1<<bits)-1;}if(bits)o+=B[(v<<(5-bits))&31];console.log(o);" "$CID");; esac
  RB=$(curl -sS --http1.1 -m 120 -r 0-1048575 -o /dev/null -w '%{http_code} %{size_download}' "https://ipfs.filebase.io/ipfs/$CID" || echo fail)
  echo "{\"cid\":\"$CID\",\"root\":\"$ROOT\",\"bytes\":$SIZE,\"head_object_bytes\":$HS,\"via\":\"s3-multipart\",\"gateway\":\"https://ipfs.filebase.io/ipfs/$CID\",\"first_megabyte_read_back\":\"$RB\"}" > upload-carfile.json; fi
say "car file $(cat upload-carfile.json)"
if [ ! -f upload-tables.json ]; then say "tables import"
  [ "$(pinned $TROOT)" = "1" ] || IMPORT_COUNTY=NC/mecklenburg IMPORT_GROUP=county IMPORT_COUNTY_CAR="$D/$CAR" ATLAS_PROGRESS_DIR="$D/upload-progress" node "$J/import-tables.mjs" "$D/tables" "$ROOT" "$D/upload-tables-import.json" > import-tables.log 2>&1 || { say "FAILED tables import: $(tail -2 import-tables.log | cut -c1-300)"; exit 1; }
  P=0; for i in $(seq 1 90); do P=$(pinned $TROOT); [ "$P" = "1" ] && break; sleep 20; done; [ "$P" = "1" ] || { say "FAILED tables root not pinned"; exit 1; }
  node --input-type=module -e "
import { createHash } from 'node:crypto'; import { digestOf } from '$C/transform/carlib.mjs'; import { writeFileSync } from 'node:fs';
const r = await fetch('https://ipfs.filebase.io/ipfs/$TROOT?format=raw'); const b = Buffer.from(await r.arrayBuffer()); if (r.status !== 200 || !createHash('sha256').update(b).digest().equals(Buffer.from(digestOf('$TROOT')))) throw new Error('tables root readback mismatch'); const d = JSON.parse(b); if (d.county_root['/'] !== '$ROOT') throw new Error('county_root mismatch');
writeFileSync('upload-tables.json', JSON.stringify({ root: '$TROOT', countyRoot: '$ROOT', pinned: true, via: 'import-tables.mjs (s3 import=car)', tables: Object.keys(d.tables).length, parts: Object.values(d.tables).reduce((s, t) => s + t.parts.length, 0), read_back: 'tables root block hashed, county_root equals the archive root', gatewayUrl: 'https://ipfs.filebase.io/ipfs/$TROOT' }));" || { say "FAILED tables root readback"; exit 1; }; fi
say "tables $(cat upload-tables.json)"; say "V3_UPLOAD_DONE"
