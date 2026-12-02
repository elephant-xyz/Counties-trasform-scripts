#!/bin/bash
C="$(cd "$(dirname "$0")/.." && pwd)"; W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"
# tables-full.car (tables root block + every Parquet part as UnixFS) -> Filebase S3 import=car -> pin/ls -> readback by CID.
set -uo pipefail
W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; D="$W/work/pi-v5"; cd "$D"
S3=(--endpoint-url https://s3.filebase.io); B=$FILEBASE_BUCKET
ROOT=baguqeerabep56l3eywcjjszlylnyfhlabq5taf67f3hj7x65m5nzca5wmmqa; TROOT=baguqeeradhla6hsbgyr2agb33gip4dzddpg6fshchyruknwyhjd5r65lkhka
say() { echo "$(date -u +%FT%TZ) pi-v5 $*"; }
TOKEN() { printf '%s' "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n'; }
pinned() { curl -sS -m 90 -X POST -H "Authorization: Bearer $(TOKEN)" "https://rpc.filebase.io/api/v0/pin/ls?arg=$1&type=recursive" 2>/dev/null | grep -c "\"$1\""; }
if [ "$(pinned $TROOT)" != "1" ]; then say "tables-full import upload"
  aws s3 cp tables-full.car "s3://$B/import/NC-mecklenburg-property_improvement-tables-full-$TROOT.car" "${S3[@]}" --metadata "import=car,atlas-root=$ROOT" --cli-read-timeout 0 --only-show-errors || { say "FAILED tables-full upload"; exit 1; }; fi
P=0; for i in $(seq 1 90); do P=$(pinned $TROOT); [ "$P" = "1" ] && break; sleep 20; done; [ "$P" = "1" ] || { say "FAILED tables root not pinned"; exit 1; }; say "tables root pinned"
node --input-type=module -e "
import { createHash } from 'node:crypto'; import { digestOf, parseCar } from '$C/transform/carlib.mjs'; import { writeFileSync, readFileSync } from 'node:fs';
const get = async (c, raw) => { for (let a = 0; a < 4; a++) { const r = await fetch('https://ipfs.filebase.io/ipfs/' + c + (raw ? '?format=raw' : ''), { signal: AbortSignal.timeout(300000) }); if (r.status === 200) return Buffer.from(await r.arrayBuffer()); await new Promise((s) => setTimeout(s, 15000)); } throw new Error('no 200 for ' + c); };
const rb = await get('$TROOT', true); if (!createHash('sha256').update(rb).digest().equals(Buffer.from(digestOf('$TROOT')))) throw new Error('tables root hash mismatch');
const d = JSON.parse(rb); if (d.county_root['/'] !== '$ROOT') throw new Error('county_root mismatch');
const loc = parseCar(readFileSync('tables/tables.car')); const parts = [];
for (const [t, v] of Object.entries(d.tables)) for (const p of v.parts) { const cid = p.cid['/']; const body = await get(cid, false);
  const f = readFileSync('tables/' + (p.path ?? '')); parts.push({ table: t, cid, bytes: body.length, identical_to_local: f.length ? body.equals(f) : null }); }
const ok = parts.every((p) => p.identical_to_local !== false);
writeFileSync('upload-tables.json', JSON.stringify({ root: '$TROOT', countyRoot: '$ROOT', pinned: true, via: 'tables-full.car (root block + UnixFS parts) s3 import=car', tables: Object.keys(d.tables).length, parts: parts.length, parts_read_back: parts, read_back: 'tables root block hashed, county_root equals the archive root; every part fetched by CID', gatewayUrl: 'https://ipfs.filebase.io/ipfs/$TROOT' }, null, 1));
console.log(JSON.stringify({ ok, parts: parts.map((p) => p.table + ':' + p.bytes + ':' + p.identical_to_local) }));" || { say "FAILED tables readback"; exit 1; }
say "tables $(head -c 400 upload-tables.json | tr '\n' ' ')"; say "PI5_UPLOAD_DONE"
