import { readFileSync, readdirSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import { link } from './measure-linking.mjs';
const REPAIR = process.env.GWINNETT_REPAIR_DIR, V3 = `${REPAIR}/gwinnett-ga-permits-v3/source`;
const lines = readFileSync(`${REPAIR}/gwinnett-ga/source/xlsx/2026 Property Ownership.tsv`, 'utf8').split('\n'); const H = lines[0].split('\t'); const iPin = H.indexOf('PIN'), iZ = H.indexOf('PROPERTYZip'), iS = H.indexOf('PROPERTYSTREET'), iC = H.indexOf('PROPERTYCity');
const R = new Map(lines.slice(1).map((l) => { const f = l.split('\t'); return [f[iPin]?.trim(), [f[iS], f[iC], (f[iZ] ?? '').trim().slice(0, 5)]]; }));
const out = { agree: [], dis: [] }; const zp = {}; let n = 0;
for (const y of ['2003', '2006']) for (const f of readdirSync(`${V3}/aca/grid/${y}`).filter((x) => x.endsWith('.ndjson.gz'))) for (const l of gunzipSync(readFileSync(`${V3}/aca/grid/${y}/${f}`)).toString('utf8').split('\n')) { if (!l) continue; const r = JSON.parse(l); const zip = String(r.address ?? '').match(/\b(3\d{4})\b\s*$/)?.[1]; if (!zip) continue; const [pin, how] = link(r.address); if (how !== 'loose') continue; const rr = R.get(pin); n++;
  if (rr[2] !== zip) { const k = `${zip}->${rr[2]}`; zp[k] = (zp[k] ?? 0) + 1; if (n % 97 === 0) out.dis.push(`${r.address}  =>  ${rr.join(', ')}`); } else if (n % 2000 === 0) out.agree.push(`${r.address}  =>  ${rr.join(', ')}`); }
console.log(Object.entries(zp).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${k}:${v}`).join('  ')); console.log(out.dis.slice(0, 30).join('\n')); console.log('--agree'); console.log(out.agree.slice(0, 6).join('\n'));
