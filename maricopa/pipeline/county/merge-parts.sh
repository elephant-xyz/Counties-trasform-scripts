#!/usr/bin/env bash
# 2026-11-27 (roll deeds, user: "add Maricopa roll deeds"): after run-parts.mjs, merge the 18 part CARs in part order
# into $DATA_DIR/artifacts/appraisal/maricopa-az/county/convert-full-packed/county.car (Oracle runtime, moved 2026-12-01), validate, export tables, check property IDs and write
# convert-full-packed.json next to it. Same steps as repair/harris-tx/merge-parts.sh.
set -euo pipefail
CLI="${ELEPHANT_CLI:?set ELEPHANT_CLI}"
H="$(cd "$(dirname "$0")" && pwd)"; DATA_DIR="${DATA_DIR:?set DATA_DIR}"; export C="$DATA_DIR/artifacts/appraisal/maricopa-az/county"
IN=$C/convert-full; W=$C/convert-full-packed
N=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$IN/parts-plan.json','utf8')).parts)")
parts=(); for k in $(seq -w 1 "$N"); do node -e "process.exit(JSON.parse(require('fs').readFileSync('$IN/part-$k.json','utf8')).ok===true?0:1)" || { echo "part $k not ok"; exit 1; }; parts+=("$IN/part-$k/county.car"); done
rm -rf "${W:?}"; mkdir -p "$W"
node $H/../shared/merge-county-cars.mjs "$W/county.car" "${parts[@]}" > "$W/merge.json"
"$CLI" --json validate "$W/county.car" --output-csv "$W/car-errors.csv" > "$W/validate-car.json"
node -e "const v=JSON.parse(require('fs').readFileSync('$W/validate-car.json','utf8'));if(v.valid!==true){console.error('CAR invalid',v.error_count);process.exit(1)}"
"$CLI" --json export-tables "$W/county.car" --output "$W/tables" --output-json "$W/tables-export.json" > "$W/export.json"
node $H/../shared/check-ids.mjs "$W/tables" > "$W/check-ids.txt"
node -e "
const fs=require('fs');const m=JSON.parse(fs.readFileSync('$W/merge.json','utf8').trim().split('\n').pop());const x=JSON.parse(fs.readFileSync('$W/export.json','utf8'));
const parts=[...Array($N)].map((_,i)=>JSON.parse(fs.readFileSync('$IN/part-'+String(i+1).padStart(2,'0')+'.json','utf8')));
const t0=parts[0].stages.transform;const props=parts.reduce((n,p)=>n+p.stages.transform.properties,0);
const tally=(k)=>{const o={};for(const p of parts)for(const [a,b] of Object.entries(p.stages.transform[k]??{}))o[a]=(o[a]??0)+b;return o};
const ids=fs.readFileSync('$W/check-ids.txt','utf8').trim();
if(m.properties!==props||!ids.startsWith(props+' property rows, '+props+' distinct')){console.error('count mismatch',m.properties,props,ids);process.exit(1)}
const size=fs.statSync('$W/county.car').size;
fs.writeFileSync(process.env.C+'/convert-full-packed.json',JSON.stringify({county:'maricopa-az',mode:'full',format:'packed',method:'run-parts.mjs ($N parts) + merge-county-cars.mjs (roll deeds 2026-11-27)',ok:true,properties:props,car_root:m.root,tables_root:x.root??null,stages:{transform:{properties:props,county_group:t0.county_group,seed_group:t0.seed_group,sales:tally('sales'),roll_deeds:tally('roll_deeds')},car:{root:m.root,file:'$ROOT/$W/county.car',bytes:size,ok:true},tables:{root:x.root??null},property_ids:{ok:true,summary:ids}},car:{file:'$ROOT/$W/county.car',bytes:size,blocks:m.blocks,validate:'passed'},finished_at:new Date().toISOString()},null,2)+'\n');
console.log('OK',props,m.root,x.root,JSON.stringify(tally('sales')));"
