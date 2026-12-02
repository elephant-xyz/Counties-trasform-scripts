// independent check of the loose / edit1 rules: does the ZIP printed by ACA equal the linked roll parcel's ZIP?
import { readFileSync, readdirSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import { link } from './measure-linking.mjs';
const REPAIR = process.env.GWINNETT_REPAIR_DIR, V3 = `${REPAIR}/gwinnett-ga-permits-v3/source`;
const lines = readFileSync(`${REPAIR}/gwinnett-ga/source/xlsx/2026 Property Ownership.tsv`, 'utf8').split('\n'); const H = lines[0].split('\t'); const iPin = H.indexOf('PIN'), iZ = H.indexOf('PROPERTYZip');
const zipOf = new Map(lines.slice(1).map((l) => { const f = l.split('\t'); return [f[iPin]?.trim(), (f[iZ] ?? '').trim().slice(0, 5)]; }));
const t = {}; const seen = new Set();
for (const y of readdirSync(`${V3}/aca/grid`).filter((x) => /^\d{4}$/.test(x))) for (const f of readdirSync(`${V3}/aca/grid/${y}`).filter((x) => x.endsWith('.ndjson.gz'))) { let txt; try { txt = gunzipSync(readFileSync(`${V3}/aca/grid/${y}/${f}`)).toString('utf8'); } catch { continue; }
  for (const l of txt.split('\n')) { if (!l) continue; let r; try { r = JSON.parse(l); } catch { continue; } if (seen.has(r.case_number)) continue; seen.add(r.case_number);
    const zip = String(r.address ?? '').match(/\b(3\d{4})\b\s*$/)?.[1]; if (!zip) continue; const [pin, how] = link(r.address); if (!pin || how === 'zip') continue;
    const era = y < '2010' ? 'pre2010' : '2010+'; const k = `${how}|${era}`; t[k] ??= { n: 0, zip_agrees: 0 }; t[k].n++; if (zipOf.get(pin) === zip) t[k].zip_agrees++; } }
for (const [k, v] of Object.entries(t).sort()) console.log(k.padEnd(18), v.n, v.zip_agrees, (100 * v.zip_agrees / v.n).toFixed(2) + '%');
