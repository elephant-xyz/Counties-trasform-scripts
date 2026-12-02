#!/bin/bash
# Permits v5: single-file upload -> full import (root pin) -> readback -> tables parts (CLI) -> tables import -> readback.
# Run through "$C/pipeline/with-filebase.py" --s3. Resumable by receipts in work/county-v4. One large upload at a time. No deletes.
set -uo pipefail
C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; V2="${ELEPHANT_CLI:-elephant-cli}"; D="$W/work/pi-v5"; J="${COUNTY_REPAIR_JOB_DIR:?set COUNTY_REPAIR_JOB_DIR}"; cd "$D"
S3=(--endpoint-url https://s3.filebase.io); B=$FILEBASE_BUCKET; CAR=mecklenburg-property_improvement.car
say() { echo "$(date -u +%FT%TZ) pi-v5 $*"; }
TOKEN() { printf '%s' "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n'; }
pinned() { curl -sS -m 90 -X POST -H "Authorization: Bearer $(TOKEN)" "https://rpc.filebase.io/api/v0/pin/ls?arg=$1&type=recursive" 2>/dev/null | grep -c "\"$1\""; }
ROOT=$(sed -E 's/.*root ([a-z0-9]+)\).*/\1/' car-written.txt); TROOT=$(python3 -c "import json;print(json.load(open('tables-export.json'))['root'])"); SIZE=$(stat -f %z $CAR); KEY="NC-mecklenburg-property_improvement-$ROOT.car"
say "root $ROOT tables $TROOT size $SIZE"
if [ ! -f upload-carfile.json ]; then say "single-file car upload"
  aws s3 cp "$CAR" "s3://$B/$KEY" "${S3[@]}" --metadata "atlas-root=$ROOT" --cli-read-timeout 0 --only-show-errors || { say "FAILED single-file upload"; exit 1; }
  CID=""; for i in $(seq 1 60); do CID=$(aws s3api head-object --bucket "$B" --key "$KEY" "${S3[@]}" --query 'Metadata.[Cid,cid]' --output text 2>/dev/null | tr '\t' '\n' | grep -v None | head -1); [ -n "$CID" ] && break; CID=""; sleep 10; done; [ -n "$CID" ] || { say "FAILED no cid metadata"; exit 1; }
  HS=$(aws s3api head-object --bucket "$B" --key "$KEY" "${S3[@]}" --query ContentLength --output text); [ "$HS" = "$SIZE" ] || { say "FAILED car file size $HS != $SIZE"; exit 1; }
  case "$CID" in Qm*) CID=$(node -e "
const A='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';let n=0n;for(const c of process.argv[1])n=n*58n+BigInt(A.indexOf(c));let h=n.toString(16);if(h.length%2)h='0'+h;
const b=Buffer.concat([Buffer.from([1,0x70]),Buffer.from(h,'hex')]);const B='abcdefghijklmnopqrstuvwxyz234567';let o='b',bits=0,v=0;for(const x of b){v=(v<<8)|x;bits+=8;while(bits>=5){bits-=5;o+=B[(v>>bits)&31];}v&=(1<<bits)-1;}if(bits)o+=B[(v<<(5-bits))&31];console.log(o);" "$CID");; esac
  RB=$(curl -sS --http1.1 -m 180 -r 0-1048575 -o /dev/null -w '%{http_code} %{size_download}' "https://ipfs.filebase.io/ipfs/$CID" || echo fail)
  echo "{\"cid\":\"$CID\",\"root\":\"$ROOT\",\"bytes\":$SIZE,\"head_object_bytes\":$HS,\"via\":\"s3-multipart\",\"gateway\":\"https://ipfs.filebase.io/ipfs/$CID\",\"first_megabyte_read_back\":\"$RB\"}" > upload-carfile.json; fi
say "car file $(cat upload-carfile.json)"
if [ ! -f upload-car.json ]; then
  if [ "$(pinned $ROOT)" != "1" ]; then say "full import upload"; aws s3 cp "$CAR" "s3://$B/import/NC-mecklenburg-property_improvement-$ROOT.car" "${S3[@]}" --metadata "import=car,atlas-root=$ROOT" --cli-read-timeout 0 --only-show-errors || { say "FAILED import upload"; exit 1; }; fi
  P=0; for i in $(seq 1 120); do P=$(pinned $ROOT); [ "$P" = "1" ] && break; sleep 20; done; [ "$P" = "1" ] || { say "FAILED root not pinned"; exit 1; }
  RB=$(awk 'NR==1{print $2}' changed.txt); RBDG=$(grep "^$RB,bafkreicyzy" changed-hash.csv | cut -d, -f3 | head -1)
  for a in 1 2 3 4 5 6; do node --input-type=module -e "
import { createHash } from 'node:crypto'; import { digestOf } from '$C/transform/carlib.mjs';
const get = async (c) => { const r = await fetch('https://ipfs.filebase.io/ipfs/' + c + '?format=raw'); const b = Buffer.from(await r.arrayBuffer()); if (r.status !== 200 || !createHash('sha256').update(b).digest().equals(Buffer.from(digestOf(c)))) throw new Error('readback mismatch ' + c + ' HTTP ' + r.status); return b; };
const root = JSON.parse(await get('$ROOT')); const s0 = JSON.parse(await get(root.shards[0]['/'])); await get(s0.properties[0].property_cid['/']); await get(Object.values(s0.properties[0].data_groups)[0]['/']);
const sl = JSON.parse(await get(root.shards[root.shards.length - 1]['/'])); await get(sl.properties[sl.properties.length - 1].property_cid['/']);
await get('$RB'); const blk = JSON.parse(await get('$RBDG'));
console.log(JSON.stringify({ root: '$ROOT', properties: root.properties, shards: root.shards.length, pinned: true, via: 's3 import=car (full archive), pin/ls verified', read_back: ['root', 'shard 0', 'first property seed root and data group', 'last shard', 'last property seed root', 'rebuilt property $RB: seed root and packed permits block $RBDG (' + Object.keys(blk.entities).length + ' entities)'], gateway: 'https://ipfs.filebase.io/ipfs/$ROOT' }));" > upload-car.json.tmp 2>readback.err && break; sleep 30; done
  [ -s upload-car.json.tmp ] || { say "FAILED root readback: $(tail -1 readback.err | cut -c1-200)"; exit 1; }; mv upload-car.json.tmp upload-car.json; fi
say "archive $(cat upload-car.json)"
partsServed() { node --input-type=module -e "
import {parseCar} from '$C/transform/carlib.mjs'; import {readFileSync} from 'node:fs';
const c=parseCar(readFileSync('tables/tables.car')); const d=JSON.parse(c.get('$TROOT')); let ok=0,n=0; const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
for (const v of Object.values(d.tables)) for (const p of v.parts) { n++; for (let a=0;a<3;a++){ try { const r=await fetch('https://ipfs.filebase.io/ipfs/'+p.cid['/']+'?format=raw',{signal:AbortSignal.timeout(40000)}); if(r.status===200){ok++;break;} if(r.status!==429) break; } catch(e){} await sleep(8000);} await sleep(800); }
console.log(ok+'/'+n);" 2>/dev/null; }
if [ ! -f upload-tables.json ]; then
  if [ "$(pinned $TROOT)" != "1" ]; then
    if [ ! -f .done-parts ]; then say "tables: elephant-cli upload (adds the parts; stopped once all are served)"
      "$V2" upload tables --api https://rpc.filebase.io --gateway https://ipfs.filebase.io --output-json upload-tables-cli.json > upload-tables-cli.log 2>&1 & CP=$!
      S=""; for i in $(seq 1 45); do sleep 90; S=$(partsServed); say "parts served $S"; [ "$S" = "7/7" ] && break; kill -0 $CP 2>/dev/null || { S=$(partsServed); say "CLI ended; parts served $S"; break; }; done
      kill $CP 2>/dev/null; [ "$S" = "7/7" ] || { say "FAILED parts not all served ($S)"; exit 1; }; touch .done-parts; fi
    say "tables import"; IMPORT_COUNTY=NC/mecklenburg IMPORT_GROUP=property_improvement IMPORT_COUNTY_CAR="$D/$CAR" ATLAS_PROGRESS_DIR="$D/upload-progress" node "$J/import-tables.mjs" "$D/tables" "$ROOT" "$D/upload-tables-import.json" > import-tables.log 2>&1 || { say "FAILED tables import: $(tail -2 import-tables.log | cut -c1-300)"; exit 1; }
  fi
  P=0; for i in $(seq 1 90); do P=$(pinned $TROOT); [ "$P" = "1" ] && break; sleep 20; done; [ "$P" = "1" ] || { say "FAILED tables root not pinned"; exit 1; }
  node --input-type=module -e "
import { createHash } from 'node:crypto'; import { digestOf } from '$C/transform/carlib.mjs'; import { writeFileSync } from 'node:fs';
const r = await fetch('https://ipfs.filebase.io/ipfs/$TROOT?format=raw'); const b = Buffer.from(await r.arrayBuffer()); if (r.status !== 200 || !createHash('sha256').update(b).digest().equals(Buffer.from(digestOf('$TROOT')))) throw new Error('tables root readback mismatch'); const d = JSON.parse(b); if (d.county_root['/'] !== '$ROOT') throw new Error('county_root mismatch');
writeFileSync('upload-tables.json', JSON.stringify({ root: '$TROOT', countyRoot: '$ROOT', pinned: true, via: 'elephant-cli upload (parts) + import-tables.mjs (s3 import=car)', tables: Object.keys(d.tables).length, parts: Object.values(d.tables).reduce((s, t) => s + t.parts.length, 0), parts_served_by_cid: '7/7', read_back: 'tables root block hashed, county_root equals the archive root', gatewayUrl: 'https://ipfs.filebase.io/ipfs/$TROOT' }));" || { say "FAILED tables root readback"; exit 1; }; fi
say "tables $(cat upload-tables.json)"; say "PI5_UPLOAD_DONE"
