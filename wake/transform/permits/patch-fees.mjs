// Apply the transform's cent rounding to already-written permit files listed in the validate error CSV (same result as a rerun).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const [csv, dir] = process.argv.slice(2); const props = new Set(readFileSync(csv, 'utf8').split('\n').slice(1).filter(Boolean).map((l) => l.split(',')[0]));
let n = 0;
for (const p of props) for (const f of readdirSync(`${dir}/${p}`)) if (/^property_improvement_\d+\.json$/.test(f)) {
  const path = `${dir}/${p}/${f}`; const r = JSON.parse(readFileSync(path, 'utf8'));
  if (typeof r.fee === 'number' && Math.round(r.fee * 100) / 100 !== r.fee) {
    if (r.source_http_request.url.includes('townofcary') || r.source_http_request.url.includes('/Building_Permits/')) throw new Error(`published record ${path}`);
    r.fee = Math.round(r.fee * 100) / 100; writeFileSync(path, JSON.stringify(r) + '\n'); n++;
  }
}
console.log({ properties: props.size, records_patched: n });
