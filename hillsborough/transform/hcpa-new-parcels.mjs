// Run the team's fl-statewide transformRows on HCPA_Parcels_Daily layer-0 rows for parcels that are
// missing from the published County group (created after the DOR roll). HCPA fields are renamed to
// the statewide (DOR NAL) names the transform reads; nothing else is changed.
// Usage: node hcpa-new-parcels.mjs <manifest.jsonl> <out.ndjson>
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { transformRows } from './transform.mjs';

const [manifest, out] = process.argv.slice(2);
const GROUPS = { seed: 'bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu', county: 'bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq' };
const COUNTY = { name: 'Hillsborough' };
const STYLE = { comma: false, order: 'LAST FIRST' };
const s = (v) => (v == null ? null : String(v).trim() || null);

function toDor(a) {
  const strap = s(a.STRAP);
  const dc = s(a.DOR_C);
  const legal = [a.LEGAL1, a.LEGAL2, a.LEGAL3, a.LEGAL4].map(s).filter(Boolean).join(' ') || null;
  return {
    OBJECTID: a.OBJECTID, CO_NO: 39, PARCEL_ID: strap, ASMNT_YR: 2026,
    DOR_UC: dc && /^\d{4}$/.test(dc) ? `0${dc.slice(0, 2)}` : dc,
    ACT_YR_BLT: a.ACT, EFF_YR_BLT: a.EFF, TOT_LVG_AR: a.HEAT_AR, NO_RES_UNT: a.tUNITS, NO_BULDNG: a.tBLDGS,
    S_LEGAL: legal,
    PHY_ADDR1: a.SITE_ADDR, PHY_ADDR2: null, PHY_CITY: a.SITE_CITY, PHY_ZIPCD: a.SITE_ZIP,
    TWN: strap ? `${Number(strap.slice(2, 4))}S` : null,
    RNG: strap ? `${Number(strap.slice(0, 2))}E` : null,
    SEC: strap ? String(Number(strap.slice(4, 6))) : null,
    LND_SQFOOT: a.ACREAGE != null ? a.ACREAGE * 43560 : null,
    JV: a.JUST, AV_NSD: a.ASD_VAL, TV_NSD: a.TAX_VAL, LND_VAL: a.LAND,
    OWN_NAME: a.OWNER, OWN_ADDR1: a.ADDR_1, OWN_ADDR2: a.ADDR_2, OWN_CITY: a.CITY, OWN_STATE_: a.STATE, OWN_STATE: a.STATE, OWN_ZIPCD: a.ZIP,
    // sales come from the HCPA allsales file (full history), not the layer's last three
  };
}

const lines = [];
const stats = { rows: 0, owner: {}, situs: {}, unmapped_usage: {}, bad_dor: {}, masked: 0 };
for (const line of readFileSync(manifest, 'utf8').split('\n').filter(Boolean)) {
  const m = JSON.parse(line);
  const body = JSON.parse(gunzipSync(readFileSync(m.file)).toString('utf8'));
  for (const f of body.features) {
    const a = toDor(f.attributes);
    const row = { attributes: a, geometry: f.geometry, request_url: m.url, request_method: 'GET' };
    const r = transformRows([row], a.PARCEL_ID, GROUPS, COUNTY, STYLE);
    stats.rows++;
    stats.owner[r.stats.owner] = (stats.owner[r.stats.owner] ?? 0) + 1;
    stats.situs[r.stats.situs] = (stats.situs[r.stats.situs] ?? 0) + 1;
    if (r.stats.unmapped_usage) stats.unmapped_usage[r.stats.unmapped_usage] = (stats.unmapped_usage[r.stats.unmapped_usage] ?? 0) + 1;
    if (r.stats.bad_dor) stats.bad_dor[r.stats.bad_dor] = (stats.bad_dor[r.stats.bad_dor] ?? 0) + 1;
    if (r.stats.masked) stats.masked++;
    lines.push(JSON.stringify({ strap: a.PARCEL_ID, files: r.files }));
  }
}
writeFileSync(out, lines.join('\n') + '\n');
console.log(JSON.stringify(stats));
