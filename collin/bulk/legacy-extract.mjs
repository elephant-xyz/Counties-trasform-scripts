// Run once per legacy-export capture (needs the npm package mdb-reader; not used by split.mjs or handler.js):
//   node legacy-extract.mjs AD_Public.mdb ad_public.ndjson.gz
// AD_Public.mdb (CCAD legacy export) -> one JSON line per account with the columns the County handler reads, verbatim
// values exactly as mdb-reader returns them (Access text padding kept), ordered by prop_id; deterministic gzip.
import MDBReader from 'mdb-reader';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
export const COLUMNS = ['prop_id', 'geo_id', 'prop_type_cd', 'state_cd', 'class_cd', 'property_use_cd', 'living_area', 'yr_blt', 'eff_yr_blt', 'beds', 'baths', 'stories', 'units', 'pool', 'percent_complete', 'cert_val_yr', 'curr_val_yr'];
const t = new MDBReader(readFileSync(process.argv[2])).getTable('AD_Public');
const rows = t.getData({ columns: COLUMNS }).sort((a, b) => Number(a.prop_id) - Number(b.prop_id));
const text = rows.map((r) => JSON.stringify(Object.fromEntries(COLUMNS.map((c) => [c, r[c] === undefined ? null : r[c]])))).join('\n') + '\n';
writeFileSync(process.argv[3], gzipSync(Buffer.from(text), { level: 9 }));
console.log(rows.length);
