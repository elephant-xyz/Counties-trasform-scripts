#!/usr/bin/env node
// Piney Point Village: raw captures -> rows. No network.
//   rows.ndjson                       one line per project permit number of the live inspection layer (2023-06 on).
//                                     Dates are INSPECTION dates (first_seen / last_seen), not issue dates: the source
//                                     has no application, issue or final date, so applied / issued / finaled are null.
//   rows-historical-by-address.ndjson weak, kept apart: the 2021-06 .. 2024-03 month pages list one scanned PDF per
//                                     inspection, named by trade and street address only. One line per trade + address
//                                     with the months seen. No permit number and no day: the scans need text recognition.
// Usage: node piney-point-rows.mjs [--final <docs have> <docs total>]
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { docLinks, progress } from '../../capture/permits/piney-point/piney-point-harvest.mjs';
const KEY = 'harris-piney-point-village-reports';
const DATA_DIR = process.env.DATA_DIR ?? path.resolve(import.meta.dirname, '../../../data');
const OUT = `${DATA_DIR}/artifacts/permits/harris/sources/${KEY}`; const RAW = `${OUT}/raw`;
const day = (ms) => (ms == null ? null : new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(ms)));
const LIVE_URL = 'https://www.cityofpineypoint.com/page/city.inspection_results%20-%202024';

// ---- live layer
const insp = [];
for (const f of readdirSync(`${RAW}/live`).filter((f) => f.startsWith('page-')).sort()) insp.push(...JSON.parse(readFileSync(`${RAW}/live/${f}`, 'utf8')).features.map((x) => x.attributes));
const by = new Map(); let noNumber = 0;
for (const r of insp) {
  if (!Number.isInteger(r.PermitNumber) || r.PermitNumber < 1000) { noNumber++; continue; } // 0 / test values: not a permit number
  if (!by.has(r.PermitNumber)) by.set(r.PermitNumber, []); by.get(r.PermitNumber).push(r);
}
const streetOf = (a) => (a ?? '').split(',')[0].replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
const rows = [];
for (const [num, rs] of [...by].sort((a, b) => a[0] - b[0])) {
  const cnt = new Map(); for (const r of rs) { const k = streetOf(r.surveyAddress).toUpperCase(); if (k) cnt.set(k, (cnt.get(k) ?? 0) + 1); }
  const top = [...cnt].sort((a, b) => b[1] - a[1]);
  const printed = rs.map((r) => r.surveyAddress).filter(Boolean);
  const full = printed.find((a) => /,\s*TX,\s*\d{5}/.test(a) && streetOf(a).toUpperCase() === top[0]?.[0]) ?? printed.find((a) => /,\s*TX,\s*\d{5}/.test(a));
  const one = printed.find((a) => streetOf(a).toUpperCase() === top[0]?.[0]) ?? null;
  const dates = rs.filter((r) => r.passfail !== 'cancelled').map((r) => r.inspectDate ?? r.CallTime).filter(Boolean).sort((a, b) => a - b);
  const all = rs.map((r) => r.inspectDate ?? r.CallTime).filter(Boolean).sort((a, b) => a - b);
  const types = [...new Set(rs.map((r) => r.InspectionType).filter(Boolean))].sort();
  const res = {}; for (const r of rs) res[r.passfail ?? 'none'] = (res[r.passfail ?? 'none'] ?? 0) + 1;
  const pt = rs.find((r) => r.latitude && r.longitude);
  rows.push({
    source_key: KEY, id: `PPV-${num}`, number: String(num), type: types.join(', ') || null,
    description: `${rs.length} inspection request(s): ${types.join(', ')}`, status: null, applied: null, issued: null, finaled: null,
    address: one ? streetOf(one) : null, city: full ? full.split(',')[1]?.trim() ?? null : null, zip: full?.match(/TX,\s*(\d{5})/)?.[1] ?? null, parcel: null, detail_url: LIVE_URL,
    first_seen: day((dates[0] ?? all[0])), last_seen: day((dates.at(-1) ?? all.at(-1))), date_basis: 'inspection',
    inspections: rs.length, results: res, address_printed: [...new Set(printed)], address_variants: top.length, latitude: pt?.latitude ?? null, longitude: pt?.longitude ?? null, part: 'live_layer',
  });
}
writeFileSync(`${OUT}/rows.ndjson`, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');

// ---- historical month pages (file names only)
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const TRADE = { E: 'Electrical', ELEC: 'Electrical', M: 'Mechanical', MECH: 'Mechanical', P: 'Plumbing', PLUM: 'Plumbing', PLMB: 'Plumbing', D: 'Drainage', DRAIN: 'Drainage', S: 'Structural', STRU: 'Structural', STRUC: 'Structural' };
const hist = new Map(); let docs = 0, unparsed = 0; const unp = [];
for (const f of readdirSync(`${RAW}/pages`).filter((f) => f.startsWith('ir.'))) {
  const m = f.match(/([A-Za-z]+)[ _]+(\d{4})/); const ym = m && MONTHS[m[1].slice(0, 3).toLowerCase()] ? `${m[2]}-${String(MONTHS[m[1].slice(0, 3).toLowerCase()]).padStart(2, '0')}` : null;
  for (const u of docLinks(readFileSync(`${RAW}/pages/${f}`, 'utf8'))) {
    docs++; const name = decodeURIComponent(u.split('/').pop()).replace(/\.pdf$/i, '');
    const mm = name.match(/^\s*([A-Za-z]+)\.?\s*(?:[A-Za-z]+\.? \d{4}|\d{2}\.\d{4})?\s*-\s*(\d+[A-Za-z]?\s+.+?)\s*$/);
    const trade = mm && TRADE[mm[1].toUpperCase()];
    if (!trade) { unparsed++; if (unp.length < 15) unp.push(name); continue; }
    const addr = mm[2].replace(/[.\s]+$/, '').replace(/\s+\(?\d\)?$/, '').replace(/[.\s]+$/, '').replace(/\s+/g, ' '); // trailing " 2" / " 3" = second, third inspection sheet
    const k = `${trade}|${addr.toUpperCase().replace(/[.,]/g, '')}`;
    if (!hist.has(k)) hist.set(k, { trade, addr, months: new Set(), n: 0, page: f }); const h = hist.get(k); h.n++; if (ym) h.months.add(ym);
  }
}
const hrows = [...hist.values()].map((h) => { const ms = [...h.months].sort(); return { source_key: KEY, id: `PPV-HIST-${h.trade}-${h.addr.toUpperCase().replace(/[^A-Z0-9]+/g, '-')}`, number: null, type: h.trade, description: `${h.n} scanned inspection sheet(s), ${ms[0]} to ${ms.at(-1)}`, status: null, applied: null, issued: null, finaled: null, address: h.addr, city: null, zip: null, parcel: null, detail_url: 'https://www.cityofpineypoint.com/page/city.inspection_results', first_seen_month: ms[0] ?? null, last_seen_month: ms.at(-1) ?? null, months: ms, date_basis: 'inspection_month', sheets: h.n, part: 'historical_file_names', weak: true }; });
writeFileSync(`${OUT}/rows-historical-by-address.ndjson`, hrows.map((r) => JSON.stringify(r)).join('\n') + '\n');

const fs = rows.map((r) => r.first_seen).filter(Boolean).sort(), ls = rows.map((r) => r.last_seen).filter(Boolean).sort();
const summary = { live_inspection_rows: insp.length, live_rows_without_permit_number: noNumber, permits: rows.length, permits_with_address: rows.filter((r) => r.address).length, permits_with_zip: rows.filter((r) => r.zip).length, permits_with_point: rows.filter((r) => r.latitude).length, permits_with_more_than_one_address: rows.filter((r) => r.address_variants > 1).length, first_seen_min: fs[0], last_seen_max: ls.at(-1), historical_docs_listed: docs, historical_names_unparsed: unparsed, unparsed_examples: unp, historical_trade_address_rows: hrows.length, historical_distinct_addresses: new Set(hrows.map((r) => r.address.toUpperCase())).size };
writeFileSync(`${OUT}/rows-summary.json`, JSON.stringify(summary, null, 2) + '\n'); console.log(JSON.stringify(summary, null, 1));
const fin = process.argv.indexOf('--final');
const docsNote = fin > 0 ? `All ${process.argv[fin + 1]} scanned 2021-2024 inspection PDFs captured` : 'Scanned 2021-2024 inspection PDFs still being captured';
progress(fin > 0 ? 'mined' : 'in_progress', `${rows.length} permit numbers from the live inspection layer (dates are inspection dates not issue dates). ${docsNote} - they have no text layer and need text recognition for permit numbers`, { records: rows.length, min_date: fs[0], max_date: ls.at(-1) });
