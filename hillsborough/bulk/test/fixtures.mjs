// Synthetic Hillsborough fixtures laid out like the Oracle prepare captures (collect_arcgis.py page archives, the
// allsales zip, a registered Seeds lookup). Made-up values only.
import { mkdirSync, writeFileSync, readFileSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { zipFiles } from '../zip.mjs';
import { seedCid } from '../registered-seeds.mjs';

export const LAYER = (n) => `https://services.arcgis.com/apTfC6SUmnNfnxuF/arcgis/rest/services/HCPA_Parcels_Daily/FeatureServer/${n}/query`;
export const pageRequest = (layer, start, end, fields = '*') => ({
  method: 'GET', url: LAYER(layer),
  multiValueQueryString: { f: ['json'], orderByFields: ['OBJECTID'], outFields: [fields], returnGeometry: ['false'], where: [`OBJECTID>=${start} AND OBJECTID<${end}`] },
});

/** A layer 0 row with every column the handler reads (overrides on top). */
export function parcelRow(over = {}) {
  return {
    OBJECTID: 1, FOLIO: '0000010000', PIN: 'U-23-33-15-ZZZ-000000-00020.0', DOR_C: '0100', OWNER: 'DOE JOHN Q',
    ADDR_1: '100 MAIN ST', ADDR_2: null, CITY: 'TAMPA', STATE: 'FL', ZIP: '33602-1234', COUNTRY: null,
    SUB: '001', SITE_ADDR: '123 OAK AVE', SITE_CITY: 'TAMPA', SITE_ZIP: '33602', LEGAL1: 'LOT 1', LEGAL2: 'BLOCK 2', LEGAL3: null, LEGAL4: null,
    STRAP: '153323ZZZ000000000200A', tBEDS: 3, tBATHS: 2, tSTORIES: 1, tUNITS: 1, tBLDGS: 1, JUST: 300000, LAND: 100000, BLDG: 200000,
    EXF: 50000, ACT: 1990, EFF: 2000, HEAT_AR: 1800, ASD_VAL: 250000, TAX_VAL: 200000, ACREAGE: 0.2,
    SALE1_DATE: Date.UTC(2026, 10, 2), SALE1_ORBK: null, SALE1_ORPG: null, SALE1_DOC: '2026500001', SALE1_PRC: 410000, SALE1_QUAL: 'Q', SALE1_DEED: 'WD',
    SALE2_DATE: Date.UTC(2015, 5, 1), SALE2_ORBK: '23000', SALE2_ORPG: '0100', SALE2_DOC: '2015100001', SALE2_PRC: 200000, SALE2_QUAL: 'Q', SALE2_DEED: 'WD',
    SALE3_DATE: null, SALE3_ORBK: null, SALE3_ORPG: null, SALE3_DOC: null, SALE3_PRC: null, SALE3_QUAL: null, SALE3_DEED: null,
    USE_DSC: 'SINGLE FAMILY', SUB_DSC: 'OAK PARK', ZONING: 'RS-60', ...over,
  };
}
/** An allsales.dbf record as the split yields it (fields trimmed). */
export const saleRecord = (over = {}) => ({ PIN: 'U-23-33-15-ZZZ-000000-00020.0', FOLIO: '0000010000', DOR_CODE: '0100', NBHC: '1', S_DATE: '20150601', VI: 'I', QU: 'Q', REA_CD: '01', S_AMT: '200000.00', SUB: '001', STR: '233315', S_TYPE: 'WD', OR_BK: '23000', OR_PG: '0100', GRANTOR: 'A', GRANTEE: 'B', DOC_NUM: '2015100001', ...over });

// ---------- capture folders ----------
const sha = (b) => createHash('sha256').update(b).digest('hex');
function receipt(dir, source, files, url, request = { method: 'GET', url }) {
  const described = files.map(([name, bytes]) => ({ name, bytes: bytes.length, sha256: sha(bytes), contentType: 'application/octet-stream' }));
  const lines = described.slice().sort((a, b) => (Buffer.from(a.name) < Buffer.from(b.name) ? -1 : 1)).map((f) => `${f.sha256}  ${f.name}\n`).join('');
  const captureId = sha(Buffer.from(lines));
  const capDir = path.join(dir, captureId);
  for (const [name, bytes] of files) { mkdirSync(path.dirname(path.join(capDir, name)), { recursive: true }); writeFileSync(path.join(capDir, name), bytes); }
  writeFileSync(path.join(capDir, 'receipt.json'), JSON.stringify({
    schema: 'oracle.prepare-receipt.v1', state: 'fl', county: 'hillsborough', source, kind: 'bulk', captureId,
    capturedAt: '2026-12-11T00:00:00.000Z', tool: 'test', request, files: described,
  }));
  return capDir;
}

/** A collect_arcgis.py archive: pages = [[start, end, [attributes]]]. */
export function arcgisCapture(dir, source, layer, pages, { fields = '*' } = {}) {
  const files = []; const man = [];
  for (const [start, end, rows] of pages) {
    const body = Buffer.from(JSON.stringify({ objectIdFieldName: 'OBJECTID', features: rows.map((attributes) => ({ attributes })) }));
    const name = `oid_${String(start).padStart(7, '0')}_${String(end).padStart(7, '0')}.json.gz`;
    files.push([`pages/${name}`, gzipSync(body)]);
    man.push(JSON.stringify({ oid_start: start, oid_end_exclusive: end, url: LAYER(layer), source_http_request: pageRequest(layer, start, end, fields), http_status: 200, row_count: rows.length, sha256: sha(body), bytes: body.length, ok: true, file: `raw/x/pages/${name}`, fetched_at: '2026-12-11T00:00:00Z' }));
  }
  files.push(['manifest.jsonl', Buffer.from(`${man.join('\n')}\n`)]);
  return receipt(dir, source, files, LAYER(layer));
}

/** A dBASE III file of the allsales.dbf layout, zipped as allsales_09_18_2026.zip. */
const DBF_FIELDS = [['PIN', 29], ['FOLIO', 10], ['DOR_CODE', 4], ['NBHC', 16], ['S_DATE', 8], ['VI', 1], ['QU', 1], ['REA_CD', 3], ['S_AMT', 16], ['SUB', 3], ['STR', 6], ['S_TYPE', 3], ['OR_BK', 8], ['OR_PG', 8], ['GRANTOR', 75], ['GRANTEE', 75], ['DOC_NUM', 10]];
export function dbf(records, { deleted = [], fields = DBF_FIELDS } = {}) {
  const DBF = fields;
  const recLen = 1 + DBF.reduce((s, [, l]) => s + l, 0); const headLen = 32 + 32 * DBF.length + 1;
  const all = [...records.map((r) => [r, false]), ...deleted.map((r) => [r, true])];
  const b = Buffer.alloc(headLen + recLen * all.length + 1, 0x20);
  b.fill(0, 0, headLen); b[0] = 3; b.writeUInt32LE(all.length, 4); b.writeUInt16LE(headLen, 8); b.writeUInt16LE(recLen, 10);
  DBF.forEach(([n, l], i) => { b.write(n, 32 + 32 * i, 'latin1'); b[32 + 32 * i + 11] = 67; b[32 + 32 * i + 16] = l; });
  b[headLen - 1] = 0x0d;
  all.forEach(([r, del], i) => {
    let p = headLen + recLen * i; b[p++] = del ? 0x2a : 0x20;
    for (const [n, l] of DBF) { b.write(String(r[n] ?? '').padEnd(l).slice(0, l), p, 'latin1'); p += l; }
  });
  b[b.length - 1] = 0x1a;
  return b;
}
export function salesCapture(dir, records, opts) {
  return receipt(dir, 'hcpa-sales', [['allsales_09_18_2026.zip', zipFiles([['allsales.dbf', dbf(records, opts)], ['allsales.doc', 'doc']])]], 'https://downloads.hcpafl.org/');
}

/** An HCPA October parcel archive (<year>_10_parcels.zip, its .dbf with the value columns the handler reads). */
const ROLL_FIELDS = [['FOLIO', 10], ['STRAP', 22], ['JUST', 19], ['LAND', 19], ['BLDG', 19], ['EXF', 19], ['ASD_VAL', 19], ['TAX_VAL', 19]];
// the download postback as the receipt records it, and as the capture (lexicon source_http_request) carries it
export const rollReceiptRequest = (ctl) => ({ method: 'POST', url: 'https://downloads.hcpafl.org/?subfolder=_shapefile_archives', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `__EVENTTARGET=grdFiles%24ctl00%24ctl${ctl}%24ctl00&__EVENTARGUMENT=` });
export const rollRequest = (ctl) => ({ method: 'POST', url: 'https://downloads.hcpafl.org', multiValueQueryString: { subfolder: ['_shapefile_archives'] }, headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `__EVENTTARGET=grdFiles%24ctl00%24ctl${ctl}%24ctl00&__EVENTARGUMENT=` });
export const rollRecord = (over = {}) => ({ FOLIO: '0000010000', STRAP: '153323ZZZ000000000200A', JUST: '290000.00000', LAND: '95000.00000', BLDG: '190000.00000', EXF: '5000.00000', ASD_VAL: '240000.00000', TAX_VAL: '190000.00000', ...over });
// the early archives (2004-2009): <YYYY>_10_parcel_4_public.dbf with MARKET_VAL and TAX_VALUE only (dBASE floats)
export const EARLY_ROLL_FIELDS = [['FOLIO', 10], ['STRAP', 22], ['MARKET_VAL', 19], ['TAX_VALUE', 19], ['A_YR_BUILT', 4]];
export const earlyRollRecord = (over = {}) => ({ FOLIO: '0000010000', STRAP: '153323ZZZ000000000200A', MARKET_VAL: '2.47069000000e+005', TAX_VALUE: '2.22069000000e+005', A_YR_BUILT: '1996', ...over });
export function rollCapture(dir, year, records, { request = rollReceiptRequest('46'), fields = ROLL_FIELDS, member = `${year}_10_parcel.dbf` } = {}) {
  return receipt(dir, `hcpa-roll-${year}`, [[`${year}_10_parcels.zip`, zipFiles([[member, dbf(records, { fields })], [`${year}_10_historic.dbf`, dbf([], { fields })], [`${year}_10_parcel.prj`, 'prj']])]], request.url, request);
}

/** An hcpa-roll-history capture: each year's roll capture in its own hcpa-roll-<YYYY>/ folder, plus a receipt listing them. */
export function rollHistoryCapture(dir, years, { extraFolder = null } = {}) {
  const root = path.join(dir, 'history'); mkdirSync(root, { recursive: true });
  const files = [];
  for (const [year, records, opts = {}] of years) {
    const capDir = rollCapture(path.join(dir, `tmp-${year}`), year, records, opts);
    renameSync(capDir, path.join(root, `hcpa-roll-${year}`));
    const r = readFileSync(path.join(root, `hcpa-roll-${year}`, 'receipt.json'));
    files.push({ name: `hcpa-roll-${year}/receipt.json`, bytes: r.length, sha256: sha(r), contentType: 'application/json' });
  }
  if (extraFolder) mkdirSync(path.join(root, extraFolder));
  writeFileSync(path.join(root, 'receipt.json'), JSON.stringify({ schema: 'oracle.prepare-receipt.v1', state: 'fl', county: 'hillsborough', source: 'hcpa-roll-history', kind: 'bulk', captureId: 'h'.repeat(64), capturedAt: '2026-12-22T00:00:00.000Z', tool: 'test', request: null, files }));
  return root;
}

/** A registered Seeds lookup (as _shared/registered-seeds/build.py --geometry --requests writes it). */
export function lookup(dir, entries, { county = 'hillsborough-fl', cid = 'baguqeeragroup', geometry = true, requests = true } = {}) {
  mkdirSync(dir, { recursive: true });
  const lines = entries.map((e) => ({ request_identifier: null, property_cid: seedCid(e.parcel, e.address), ...e }));
  const gz = gzipSync(Buffer.from(lines.map((l) => `${JSON.stringify(l)}\n`).join('')));
  writeFileSync(path.join(dir, 'registered-seeds.ndjson.gz'), gz);
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({
    kind: 'registered-seeds', county, source: { cid }, properties: lines.length, with_geometry: geometry ? lines.filter((l) => l.geometry).length : null,
    ...(requests ? { with_requests: { parcel: 0, address: 0, geometry: 0 } } : {}), files: [{ name: 'registered-seeds.ndjson.gz', sha256: sha(gz), bytes: gz.length }],
  }));
  return { dir, lines };
}
