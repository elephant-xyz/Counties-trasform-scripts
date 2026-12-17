// Repair one county's site addresses.
//   node lib/address/scripts/repair-county.mjs <input.json> <outDir>
// input.json: [{ id, propertyId, parcelId|null, parcelIds?: [], text, propertyType?, ownershipEstateType? }]
//   id = address cid, propertyId = property cid, parcelId = parcel cid from address_has_parcel.
//   parcelIds (optional): every parcel linked to the address; more than one -> MULTIPLE_PARCEL_MATCH.
// Writes <outDir>/repaired.jsonl, <outDir>/reasons.csv, <outDir>/report.json.
// Output is a pure function of the input: rows are sorted by id, no timestamps, no paths.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { repairCounty, unitRequired, REASONS } from '../address.mjs';

const FIELDS = ['street_number', 'street_pre_directional_text', 'street_name', 'street_suffix_type', 'street_post_directional_text',
  'unit_identifier', 'city_name', 'state_code', 'postal_code', 'plus_four_postal_code'];

export function repairInput(input) {
  const rows = [...input].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const multi = new Set(rows.filter((r) => (r.parcelIds?.length ?? 0) > 1).map((r) => r.id));
  const out = repairCounty(rows.map((r) => ({
    id: r.id, parcelId: multi.has(r.id) ? null : r.parcelId ?? null, text: r.text,
    propertyType: r.propertyType ?? null, ownershipEstateType: r.ownershipEstateType ?? null,
  })));
  return rows.map((r, i) => {
    const o = out[i];
    if (o.id !== r.id) throw new Error(`order broken at ${i}`);
    if (multi.has(r.id)) return { row: r, status: 'reason', reason: 'MULTIPLE_PARCEL_MATCH' };
    return { row: r, ...o };
  });
}

const csv = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

export function render(results) {
  const repaired = [], reasons = ['address_cid,property_cid,reason'];
  const counts = { site_rows: results.length, repaired: 0, reason: 0 };
  const byReason = Object.fromEntries(REASONS.map((r) => [r, 0]));
  const unitSources = {}, examples = Object.fromEntries(REASONS.map((r) => [r, new Map()]));
  const propertyTypes = {}, ownershipEstateTypes = {};
  const condoLike = { rows: 0 };
  for (const x of results) {
    const r = x.row;
    const pt = r.propertyType ?? '(null)', et = r.ownershipEstateType ?? '(null)';
    propertyTypes[pt] ??= { repaired: 0, reason: 0 }; propertyTypes[pt][x.status]++;
    ownershipEstateTypes[et] ??= { repaired: 0, reason: 0 }; ownershipEstateTypes[et][x.status]++;
    if (unitRequired({ propertyType: r.propertyType, ownershipEstateType: r.ownershipEstateType })) condoLike.rows++;
    if (x.status === 'repaired') {
      counts.repaired++;
      const k = x.fields.unit_identifier ? x.unitSource ?? 'unknown' : 'none';
      unitSources[k] = (unitSources[k] ?? 0) + 1;
      const rec = { address_cid: r.id, property_cid: r.propertyId };
      for (const f of FIELDS) rec[f] = x.fields[f] ?? null;
      repaired.push(JSON.stringify(rec));
    } else {
      counts.reason++;
      if (!(x.reason in byReason)) throw new Error(`unknown reason ${x.reason}`);
      byReason[x.reason]++;
      reasons.push([r.id, r.propertyId, x.reason].map(csv).join(','));
      const m = examples[x.reason], t = r.text ?? '';
      m.set(t, (m.get(t) ?? 0) + 1);
    }
  }
  // Shared street addresses: clusters of parcels that resolve to the same street address with no unit.
  const clusters = new Map();
  for (const x of results) if (x.reason === 'UNIT_REQUIRED_NOT_FOUND') {
    const k = (x.row.text ?? '').trim().toUpperCase(); clusters.set(k, (clusters.get(k) ?? 0) + 1);
  }
  const sizes = {};
  for (const n of clusters.values()) sizes[n] = (sizes[n] ?? 0) + 1;
  const top = (m) => [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 20).map(([text, n]) => ({ text, n }));
  const report = {
    counts, reasons: byReason,
    unit_sources: Object.fromEntries(Object.entries(unitSources).sort()),
    condo_like_rows: condoLike.rows,
    unit_required_not_found_clusters: { distinct_texts: clusters.size, size_histogram: sizes },
    property_type: Object.fromEntries(Object.entries(propertyTypes).sort()),
    ownership_estate_type: Object.fromEntries(Object.entries(ownershipEstateTypes).sort()),
    examples: Object.fromEntries(REASONS.map((r) => [r, top(examples[r])])),
  };
  return {
    'repaired.jsonl': repaired.join('\n') + (repaired.length ? '\n' : ''),
    'reasons.csv': reasons.join('\n') + '\n',
    'report.json': JSON.stringify(report, null, 2) + '\n',
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, outDir] = process.argv.slice(2);
  if (!input || !outDir) { console.error('usage: node lib/address/scripts/repair-county.mjs <input.json> <outDir>'); process.exit(2); }
  const files = render(repairInput(JSON.parse(readFileSync(input, 'utf8'))));
  mkdirSync(outDir, { recursive: true });
  for (const [name, body] of Object.entries(files)) writeFileSync(`${outDir}/${name}`, body);
  const rep = JSON.parse(files['report.json']);
  console.log(JSON.stringify({ ...rep.counts, ...rep.reasons, unit_sources: rep.unit_sources }));
}
