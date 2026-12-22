// Baseline for HOUSTON-NOTES: accounts already holding a permit (v3 tables) + HCAD roll summary of the rest.
import { DuckDBInstance } from '@duckdb/node-api'; import { createReadStream, writeFileSync } from 'node:fs'; import { createInterface } from 'node:readline';
const R = process.env.HARRIS_REPAIR_DIR; if (!R) throw new Error('set HARRIS_REPAIR_DIR'); const W = `${R}/repair/harris-tx-permits-v4/work-houston`;
const c = await (await DuckDBInstance.create(':memory:')).connect();
const have = new Set((await c.runAndReadAll(`select distinct parcel_identifier p from read_parquet('${R}/repair/harris-tx-permits-v3/convert-full/tables/parcel/*.parquet')`)).getRowObjectsJS().map((r) => String(r.p).trim()));
writeFileSync(`${W}/have.txt`, [...have].join('\n') + '\n');
const rl = createInterface({ input: createReadStream(`${R}/repair/harris-tx/source/full/Real_acct_owner/real_acct.txt`, 'latin1'), crlfDelay: Infinity }); let H = null; const lines = []; for await (const l of rl) { if (!H) { H = l.split('\t'); continue; } lines.push(l); }
const ix = (k) => H.indexOf(k); const I = Object.fromEntries(['acct','str_num','str_pfx','str','str_sfx','str_sfx_dir','str_unit','site_addr_1','site_addr_2','site_addr_3','state_class','jurs','bld_val','yr_impr'].map(k=>[k,ix(k)]));
const out = ['acct\thave\tcity\tzip\tnum\tpfx\tstr\tsfx\tdir\tunit\tsite1\tclass\tjurs\tbld_val\tyr_impr'];
const byClass = {}; let n=0;
for (const l of lines) { const f = l.split('\t'); const a = f[I.acct]?.trim(); if (!a) continue; n++;
  const h = have.has(a) ? 1 : 0; const city = (f[I.site_addr_2] ?? '').trim();
  out.push([a,h,city,(f[I.site_addr_3]??'').trim(),f[I.str_num].trim(),f[I.str_pfx].trim(),f[I.str].trim(),f[I.str_sfx].trim(),f[I.str_sfx_dir].trim(),f[I.str_unit].trim(),f[I.site_addr_1].trim(),f[I.state_class].trim(),(f[I.jurs]??'').trim(),f[I.bld_val].trim(),f[I.yr_impr].trim()].join('\t'));
  if (city === 'HOUSTON') { const k = f[I.state_class].trim(); byClass[k] ??= [0,0]; byClass[k][0]++; byClass[k][1]+=h; }
}
writeFileSync(`${W}/roll.tsv`, out.join('\n') + '\n');
console.log('accounts', n, 'have', have.size);
for (const [k,[t,w]] of Object.entries(byClass).sort((a,b)=>(b[1][0]-b[1][1])-(a[1][0]-a[1][1])).slice(0,20)) console.log(k.padEnd(5), t, w, t-w);
