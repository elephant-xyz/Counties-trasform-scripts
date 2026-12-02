#!/bin/bash
# Upload one group's archive and tables to the team Filebase bucket with readback. Run through
# "$C/pipeline/with-filebase.py" --s3 so credentials exist only in this process environment.
# usage: upload-group.sh <work dir> <car file name> <group key (county|property_improvement)>
# Steps (each leaves a receipt; re-run resumes): single-file car by S3 -> file CID + size readback;
# root pinned by server-side copy with import=car -> pin/ls; root + first shard read back and hashed;
# tables by `elephant-cli upload` (CID-matching readback inside the CLI).
set -uo pipefail
D=$1; CAR=$2; GROUP=$3; C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; CLI="${ELEPHANT_CLI:-elephant-cli}"; cd "$D"
S3=(--endpoint-url https://s3.filebase.io); B=$FILEBASE_BUCKET
ROOT=$(sed -E 's/.*root ([a-z0-9]+)\).*/\1/' car-written.txt); SIZE=$(stat -f %z "$CAR"); KEY="NC-mecklenburg-$GROUP.car"; IKEY="import/NC-mecklenburg-$GROUP-$ROOT.car"
say() { echo "$(date -u +%FT%TZ) upload $GROUP $*"; }
TOKEN() { printf '%s' "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n'; }
if [ ! -f upload-carfile.json ]; then say "s3 single-file car ($SIZE bytes)"
  HAVE=$(aws s3api head-object --bucket "$B" --key "$KEY" "${S3[@]}" --query '[ContentLength,Metadata."Atlas-Root",Metadata."atlas-root"]' --output text 2>/dev/null | tr '\t' ' ')
  case "$HAVE" in "$SIZE $ROOT"*|"$SIZE None $ROOT"*) say "single-file car already in the bucket for this root";; *)
  aws s3 cp "$CAR" "s3://$B/$KEY" "${S3[@]}" --metadata "atlas-root=$ROOT" --cli-read-timeout 0 --only-show-errors || { say "FAILED s3 cp"; exit 1; };; esac
  CID=""; for i in $(seq 1 60); do CID=$(aws s3api head-object --bucket "$B" --key "$KEY" "${S3[@]}" --query 'Metadata.[Cid,cid]' --output text 2>/dev/null | tr '\t' '\n' | grep -v None | head -1); [ -n "$CID" ] && break; CID=""; sleep 10; done
  [ -n "$CID" ] || { say "FAILED no cid metadata"; exit 1; }
  # Atlas needs CIDv1 base32; Filebase reports the file as CIDv0 (same multihash, dag-pb)
  case "$CID" in Qm*) CID=$(node -e "
const A='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';let n=0n;for(const c of process.argv[1])n=n*58n+BigInt(A.indexOf(c));let h=n.toString(16);if(h.length%2)h='0'+h;
const b=Buffer.concat([Buffer.from([1,0x70]),Buffer.from(h,'hex')]);const B='abcdefghijklmnopqrstuvwxyz234567';let o='b',bits=0,v=0;for(const x of b){v=(v<<8)|x;bits+=8;while(bits>=5){bits-=5;o+=B[(v>>bits)&31];}v&=(1<<bits)-1;}if(bits)o+=B[(v<<(5-bits))&31];console.log(o);" "$CID");; esac
  GOT=0; for i in 1 2 3 4; do GOT=$(curl -sS --http1.1 -m 7200 -o /dev/null -w '%{size_download}' "https://ipfs.filebase.io/ipfs/$CID" || echo 0); [ "$GOT" = "$SIZE" ] && break; sleep 60; done
  [ "$GOT" = "$SIZE" ] || { say "FAILED car readback $GOT != $SIZE"; exit 1; }
  echo "{\"cid\":\"$CID\",\"root\":\"$ROOT\",\"bytes\":$SIZE,\"read_back\":$GOT,\"via\":\"s3-multipart\",\"gateway\":\"https://ipfs.filebase.io/ipfs/$CID\"}" > upload-carfile.json; fi
say "car file $(cat upload-carfile.json)"
if [ ! -f upload-car.json ]; then say "pin root by import=car"
  # A server-side copy keeps the object a plain file on this account (observed 2026-11-26: Cid metadata stays the
  # file CID, root never pinned), so the CAR is uploaded once more with import=car, which imports and pins the DAG.
  IMP=$(aws s3api head-object --bucket "$B" --key "$IKEY" "${S3[@]}" --query '[ContentLength,Metadata.Cid]' --output text 2>/dev/null | tr '\t' ' ')
  if [ "$IMP" != "$SIZE $ROOT" ]; then aws s3 cp "$CAR" "s3://$B/$IKEY" "${S3[@]}" --metadata "import=car,atlas-root=$ROOT" --cli-read-timeout 0 --only-show-errors || { say "FAILED import upload"; exit 1; }; fi
  PIN=""; for i in $(seq 1 180); do PIN=$(curl -sS -m 60 -X POST -H "Authorization: Bearer $(TOKEN)" "https://rpc.filebase.io/api/v0/pin/ls?arg=$ROOT&type=recursive" 2>/dev/null | grep -c "$ROOT"); [ "$PIN" = "1" ] && break; sleep 20; done
  [ "$PIN" = "1" ] || { say "FAILED root not pinned after wait"; exit 1; }
  node --input-type=module -e "
import { createHash } from 'node:crypto'; import { digestOf } from '$C/transform/carlib.mjs';
const get = async (c) => { const r = await fetch('https://ipfs.filebase.io/ipfs/' + c + '?format=raw'); const b = Buffer.from(await r.arrayBuffer()); if (r.status !== 200 || !createHash('sha256').update(b).digest().equals(Buffer.from(digestOf(c)))) throw new Error('readback mismatch ' + c + ' HTTP ' + r.status); return b; };
const root = JSON.parse(await get('$ROOT')); const s0 = JSON.parse(await get(root.shards[0]['/'])); await get(s0.properties[0].property_cid['/']);
console.log(JSON.stringify({ root: '$ROOT', properties: root.properties, shards: root.shards.length, pinned: true, via: 's3 import=car (direct upload of the CAR with import=car), pin/ls verified', read_back: ['root', 'shard 0', 'first property'], gateway: 'https://ipfs.filebase.io/ipfs/$ROOT' }));" > upload-car.json.tmp || { say "FAILED root readback"; exit 1; }
  mv upload-car.json.tmp upload-car.json; fi
say "archive $(cat upload-car.json)"
if [ ! -f upload-tables.json ]; then say "tables upload"
  "$CLI" upload tables --api https://rpc.filebase.io --gateway https://ipfs.filebase.io --timeout 1800 --output-json upload-tables.json > upload-tables.log 2>&1 \
    || "$CLI" upload tables --api https://rpc.filebase.io --gateway https://ipfs.filebase.io --timeout 1800 --output-json upload-tables.json >> upload-tables.log 2>&1 || { say "FAILED tables upload"; tail -5 upload-tables.log; exit 1; }; fi
say "tables $(python3 -c "import json;d=json.load(open('upload-tables.json'));print({k:d[k] for k in d if k in ('root','tablesRoot','countyRoot','parts','gatewayUrl','gateway')})")"
say "UPLOAD_DONE"
