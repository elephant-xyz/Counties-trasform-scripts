#!/bin/bash
# Upload one packed group with readback. Run through "$C/pipeline/with-filebase.py" --s3 (credentials only in env).
# usage: upload-packed.sh <work dir> <car file> <group key>
# 1 archive: S3 upload with import=car (imports + pins the DAG) -> pin/ls -> root, shard 0, first property hashed
# 2 tables:  elephant-cli upload (kit route) once; if its pinned import fails, the repair job's import-tables.mjs -> pin/ls -> every part byte-compared
# 3 single-file car for the page's `car`: plain S3 object -> file CID (CIDv1)
set -uo pipefail
D=$1; CAR=$2; GROUP=$3; C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; CLI="${ELEPHANT_CLI:-elephant-cli}"; J="${COUNTY_REPAIR_JOB_DIR:?set COUNTY_REPAIR_JOB_DIR}"; cd "$D"
S3=(--endpoint-url https://s3.filebase.io); B=$FILEBASE_BUCKET
ROOT=$(sed -E 's/.*root ([a-z0-9]+)\).*/\1/' car-written.txt); TROOT=$(python3 -c "import json;print(json.load(open('tables-export.json'))['root'])"); SIZE=$(stat -f %z "$CAR"); KEY="NC-mecklenburg-$GROUP-packed.car"; IKEY="import/NC-mecklenburg-$GROUP-$ROOT.car"
say() { echo "$(date -u +%FT%TZ) upload $GROUP $*"; }
TOKEN() { printf '%s' "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n'; }
pinned() { curl -sS -m 90 -X POST -H "Authorization: Bearer $(TOKEN)" "https://rpc.filebase.io/api/v0/pin/ls?arg=$1&type=recursive" 2>/dev/null | grep -c "\"$1\""; }
if [ ! -f upload-car.json ]; then say "archive import upload ($SIZE bytes)"
  [ "$(pinned $ROOT)" = "1" ] || aws s3 cp "$CAR" "s3://$B/$IKEY" "${S3[@]}" --metadata "import=car,atlas-root=$ROOT" --cli-read-timeout 0 --only-show-errors || { say "FAILED import upload"; exit 1; }
  P=0; for i in $(seq 1 120); do P=$(pinned $ROOT); [ "$P" = "1" ] && break; sleep 20; done; [ "$P" = "1" ] || { say "FAILED root not pinned"; exit 1; }
  for a in 1 2 3 4 5 6; do node --input-type=module -e "
import { createHash } from 'node:crypto'; import { digestOf } from '$C/transform/carlib.mjs';
const get = async (c) => { const r = await fetch('https://ipfs.filebase.io/ipfs/' + c + '?format=raw'); const b = Buffer.from(await r.arrayBuffer()); if (r.status !== 200 || !createHash('sha256').update(b).digest().equals(Buffer.from(digestOf(c)))) throw new Error('readback mismatch ' + c + ' HTTP ' + r.status); return b; };
const root = JSON.parse(await get('$ROOT')); const s0 = JSON.parse(await get(root.shards[0]['/'])); await get(s0.properties[0].property_cid['/']); await get(Object.values(s0.properties[0].data_groups)[0]['/']);
console.log(JSON.stringify({ root: '$ROOT', properties: root.properties, shards: root.shards.length, pinned: true, via: 's3 import=car, pin/ls verified', read_back: ['root', 'shard 0', 'first property seed root', 'first property data group'], gateway: 'https://ipfs.filebase.io/ipfs/$ROOT' }));" > upload-car.json.tmp 2>readback.err && break; sleep 20; done
  [ -s upload-car.json.tmp ] || { say "FAILED root readback: $(tail -1 readback.err | cut -c1-200)"; exit 1; }; mv upload-car.json.tmp upload-car.json; fi
say "archive $(cat upload-car.json)"
if [ ! -f upload-tables.json ]; then
  if [ "$(pinned $TROOT)" != "1" ]; then say "tables: elephant-cli upload"
    "$CLI" upload tables --api https://rpc.filebase.io --gateway https://ipfs.filebase.io --timeout 900 --output-json upload-tables-cli.json > upload-tables.log 2>&1 || { say "tables: CLI upload failed ($(grep -i -m1 'fail\|error' upload-tables.log | cut -c1-120)); pinning with import-tables.mjs"
      IMPORT_COUNTY=NC/mecklenburg IMPORT_GROUP=$GROUP IMPORT_COUNTY_CAR="$D/$CAR" ATLAS_PROGRESS_DIR="$D/upload-progress" node "$J/import-tables.mjs" "$D/tables" "$ROOT" "$D/upload-tables-import.json" > import-tables.log 2>&1 || { say "FAILED tables import"; tail -3 import-tables.log | cut -c1-300; exit 1; }; }
  fi
  P=0; for i in $(seq 1 90); do P=$(pinned $TROOT); [ "$P" = "1" ] && break; sleep 20; done; [ "$P" = "1" ] || { say "FAILED tables root not pinned"; exit 1; }
  node "$C/pipeline/readback-tables.mjs" "$D" "$TROOT" "$ROOT" > readback-tables.log 2>&1 || { say "FAILED tables readback"; tail -2 readback-tables.log | cut -c1-300; exit 1; }
  python3 -c "
import json;d=json.load(open('upload-tables-readback.json'));d['pinned']=True;d['via']='import-tables.mjs (s3 import=car)' if __import__('os').path.exists('upload-tables-import.json') else 'elephant-cli upload';json.dump(d,open('upload-tables.json','w'),indent=1)"; fi
say "tables $(python3 -c "import json;d=json.load(open('upload-tables.json'));print({'root':d['root'],'parts':len(d['parts']),'pinned':d['pinned'],'via':d['via']})")"
if [ ! -f upload-carfile.json ]; then say "single-file car"
  aws s3 cp "$CAR" "s3://$B/$KEY" "${S3[@]}" --metadata "atlas-root=$ROOT" --cli-read-timeout 0 --only-show-errors || { say "FAILED s3 cp car file"; exit 1; }
  CID=""; for i in $(seq 1 60); do CID=$(aws s3api head-object --bucket "$B" --key "$KEY" "${S3[@]}" --query 'Metadata.[Cid,cid]' --output text 2>/dev/null | tr '\t' '\n' | grep -v None | head -1); [ -n "$CID" ] && break; CID=""; sleep 10; done
  [ -n "$CID" ] || { say "FAILED no cid metadata"; exit 1; }
  case "$CID" in Qm*) CID=$(node -e "
const A='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';let n=0n;for(const c of process.argv[1])n=n*58n+BigInt(A.indexOf(c));let h=n.toString(16);if(h.length%2)h='0'+h;
const b=Buffer.concat([Buffer.from([1,0x70]),Buffer.from(h,'hex')]);const B='abcdefghijklmnopqrstuvwxyz234567';let o='b',bits=0,v=0;for(const x of b){v=(v<<8)|x;bits+=8;while(bits>=5){bits-=5;o+=B[(v>>bits)&31];}v&=(1<<bits)-1;}if(bits)o+=B[(v<<(5-bits))&31];console.log(o);" "$CID");; esac
  echo "{\"cid\":\"$CID\",\"root\":\"$ROOT\",\"bytes\":$SIZE,\"via\":\"s3-multipart\",\"gateway\":\"https://ipfs.filebase.io/ipfs/$CID\",\"read_back\":\"by Atlas verify (downloads the file and validates every block)\"}" > upload-carfile.json; fi
say "car file $(cat upload-carfile.json)"; say "UPLOAD_DONE"
