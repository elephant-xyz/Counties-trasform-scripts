// County GWS permitted wells -> PI_EXTRA lines {parcel, layer, method, record}. Issued permits only (Permit_Issued = Y),
// parcel printed on the record; a file number on more than one parcel is skipped.
import { readFileSync, writeFileSync } from 'node:fs'; import { gunzipSync, gzipSync } from 'node:zlib';
const { sourceRequest } = await import(`${process.env.COUNTY_REPAIR_JOB_DIR}/transforms/mecklenburg-nc/transform.mjs`);
const W = `${process.env.MECKLENBURG_WORK_DIR}/`; const ACTION = { New: 'New', Repair: 'Repair', Abandonment: 'Remove' };
const G = new Set(readFileSync(W + 'base/parcels.tsv', 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ')[0]));
const by = new Map(); const st = { rows: 0, not_issued: 0, no_file_number: 0, bad_parcel: 0, several_parcels: 0, written: 0, parcel_not_in_county_group: 0 };
for (const l of readFileSync(W + 'capture/Wells_Permitted/manifest.ndjson', 'utf8').split('\n')) { if (!l) continue; const m = JSON.parse(l);
  for (const { attributes: a } of JSON.parse(gunzipSync(readFileSync(`${W}capture/Wells_Permitted/pages/${m.page}.json.gz`))).features) { st.rows++;
    if (a.Permit_Issued !== 'Y') { st.not_issued++; continue; } const fn = String(a.File_Number ?? '').trim(); if (!fn) { st.no_file_number++; continue; }
    const p = String(a.Well_Parcel ?? '').trim(); if (!/^[0-9A-Z]{8}$/.test(p)) { st.bad_parcel++; continue; }
    (by.get(fn) ?? by.set(fn, []).get(fn)).push({ p, a, url: m.url }); } }
const out = [];
for (const [fn, rs] of by) { const ps = new Set(rs.map((r) => r.p)); if (ps.size > 1) { st.several_parcels++; continue; } const { p, a, url } = rs[0];
  if (!G.has(p)) { st.parcel_not_in_county_group++; continue; }
  const action = ACTION[a.Application_Type];
  out.push(JSON.stringify({ parcel: p, layer: 'Wells_Permitted', method: 'printed_parcel', record: { source_http_request: sourceRequest(url, 'GET'), request_identifier: fn, permit_number: fn, improvement_type: 'WellPermit', improvement_status: 'Permitted', ...(action ? { improvement_action: action } : {}), completion_date: null, contractor_type: null, permit_required: true } })); st.written++; }
writeFileSync(W + 'work/sweep/a1/wells-recovered.ndjson.gz', gzipSync(out.join('\n') + '\n')); console.log(JSON.stringify(st));
