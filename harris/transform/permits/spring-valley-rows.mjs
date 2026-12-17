#!/usr/bin/env node
// Spring Valley Village monthly "Permits Issued by Type" Excel reports (2025-01 on) -> rows.ndjson. No network.
// Each workbook: category line, header (Permit, Owner, Date Issued, Site Address, Project Description, Total Fees Paid,
// Contractor Name), permit rows, then "<n> Permit(s) Issued ... Totals:" - the printed count is checked against the rows read.
// Same drop rules as the published v5 reader (archive-scripts/v5/build-v5-inputs.py section 6): prefixes SIGN, TREE, RVV,
// PODS, TEST and the sign / tree removal / RV visitor / PODS / test categories; a permit number is kept once (first month).
// Owner and contractor names are NOT written to rows (a permit's contractor is never persisted from the permit).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const KEY = 'harris-spring-valley-reports';
const DATA_DIR = process.env.DATA_DIR ?? path.resolve(import.meta.dirname, '../../../data');
const OUT = `${DATA_DIR}/artifacts/permits/harris/sources/${KEY}`;
const dec = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
const part = (f, p) => execFileSync('unzip', ['-p', f, p], { maxBuffer: 1 << 28 }).toString('utf8');
const serial = (v) => { const n = Number(v); if (!Number.isFinite(n) || n < 30000 || n > 60000) return null; return new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 864e5).toISOString().slice(0, 10); };
const mdy = (v) => { const m = String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };
const SV_DROP = new Set(['SIGN', 'TREE', 'RVV', 'PODS', 'TEST']);
// improvement type / action per permit prefix, read off the published Spring Valley records (Atlas PR 242)
const PREFIX = { ACR: ['MechanicalHVAC', 'Replacement'], CADD: ['BuildingAddition', 'Addition'], DEMO: ['Demolition', 'Remove'], DISC: ['Plumbing'], DRAIN: ['SiteDevelopment'], ELEC: ['Electrical'], FALA: ['FireProtectionSystem'], FENC: ['Fencing'], FLAT: ['DrivewayPermit'], FSS: ['FireProtectionSystem'], GENE: ['Electrical'], HOME: ['ResidentialConstruction', 'New'], IRRI: ['Plumbing'], MECH: ['MechanicalHVAC'], PLUM: ['Plumbing'], POOL: ['PoolSpaInstallation'], RADD: ['BuildingAddition', 'Addition'], RMDL: ['ResidentialConstruction', 'Alteration'], ROOF: ['Roofing', 'Replacement'], SIDR: ['GeneralBuilding', 'Replacement'], SOLR: ['Solar'], TPLE: ['Electrical'], WATH: ['Plumbing'], WIND: ['GeneralBuilding', 'Replacement'] };
const unknownPrefix = {};
const rows = [], dropped = [], months = {}; const seen = new Set(); const t = { files: 0, rows: 0, duplicate: 0, dropped_not_property_work: 0, permit_number_not_parsed: 0, date_not_parsed: 0, date_outside_report_month: 0, kept: 0 };
for (const f of readdirSync(`${OUT}/reports`).filter((x) => x.endsWith('.xlsx')).sort()) {
  const ym = f.slice(0, 7); const rc = JSON.parse(readFileSync(`${OUT}/reports/${f}.receipt.json`, 'utf8'));
  if (rc.http_status !== 200) throw new Error(`no 200 receipt for ${f}`);
  const p = `${OUT}/reports/${f}`; t.files++;
  const ss = [...part(p, 'xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => dec([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((x) => x[1]).join('')));
  const sheets = [...part(p, 'xl/workbook.xml').matchAll(/<sheet /g)].length; if (sheets !== 1) throw new Error(`${f}: ${sheets} sheets`);
  const M = (months[ym] = { url: rc.url, sha256: rc.sha256, period: null, rows: 0, printed_total: 0, categories: {}, category_count_mismatch: [] });
  let cat = null, n = 0, head = false;
  for (const r of part(p, 'xl/worksheets/sheet1.xml').matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)) {
    const c = {};
    for (const m of r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) { const v = (m[3] ?? '').match(/<v>([^<]*)<\/v>/) ?? (m[3] ?? '').match(/<t[^>]*>([^<]*)<\/t>/); if (v) c[m[1]] = /t="s"/.test(m[2]) ? ss[+v[1]] : dec(v[1]); }
    const k = Object.keys(c); if (!k.length) continue;
    if (k.length === 1 && c.A) { const pm = c.A.match(/^Permits Issued (\d\d\/\d\d\/\d{4}) - (\d\d\/\d\d\/\d{4})$/); if (pm) { M.period = [mdy(pm[1]), mdy(pm[2])]; continue; } if (/^City of Spring Valley|^Permits Issued by Type$/.test(c.A)) continue; cat = c.A.trim(); n = 0; head = false; continue; }
    if (c.A === 'Permit' && c.D === 'Date Issued') { if (c.E !== 'Site Address' || c.F !== 'Project Description') throw new Error(`${f}: unexpected header ${JSON.stringify(c)}`); head = true; continue; }
    if (/^Totals:/.test(c.F ?? '') && /Permits? Issued/.test(c.D ?? '')) { const want = Number(c.A); M.printed_total += want; M.categories[cat] = want; if (want !== n) M.category_count_mismatch.push({ category: cat, printed: want, read: n }); continue; }
    if (/Grand Total|^Total/i.test(Object.values(c).join(' ')) && !c.E) { M.grand_total_line = c; continue; }
    if (!head || !cat) throw new Error(`${f}: row outside a category table ${JSON.stringify(c)}`);
    n++; M.rows++; t.rows++;
    const number = /^[A-Z]{2,6}-\d{4}-\d{3,5}$/.test(c.A ?? '') ? c.A : null; if (!number) t.permit_number_not_parsed++;
    const issued = serial(c.D) ?? mdy(c.D ?? ''); if (!issued) t.date_not_parsed++; else if (issued.slice(0, 7) !== ym) t.date_outside_report_month++;
    const key = number ?? `${ym}|${issued}|${c.E}`;
    const row = { source_key: KEY, id: `SVV:${key}`, number, type: cat, description: c.F ?? null, status: null, applied: null, issued, finaled: null, address: c.E ?? null, city: 'Spring Valley Village', zip: null, parcel: null,
      fees_paid: c.G != null && Number.isFinite(Number(c.G)) ? Number(c.G) : null, report_month: ym, detail_url: rc.url, request: { method: 'GET', url: rc.url } };
    if (seen.has(key)) { t.duplicate++; dropped.push({ ...row, dropped: 'duplicate_permit_number' }); continue; } seen.add(key);
    if (SV_DROP.has((number ?? '').split('-')[0]) || /SIGN|TREE REMOVAL|RV VISITOR|PODS|TEST PERMIT/.test((cat ?? '').toUpperCase())) { t.dropped_not_property_work++; dropped.push({ ...row, dropped: 'not_property_work' }); continue; }
    const px = PREFIX[(number ?? '').split('-')[0]]; if (px) { row.improvement_type = px[0]; if (px[1]) row.improvement_action = px[1]; } else { const k = `${(number ?? '?').split('-')[0]} | ${cat}`; unknownPrefix[k] = (unknownPrefix[k] ?? 0) + 1; }
    rows.push(row); t.kept++;
  }
  if (!M.period || M.period[0].slice(0, 7) !== ym) throw new Error(`${f}: report period ${M.period} is not ${ym}`);
}
writeFileSync(`${OUT}/rows.ndjson`, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
writeFileSync(`${OUT}/rows-dropped.ndjson`, dropped.map((r) => JSON.stringify(r)).join('\n') + (dropped.length ? '\n' : ''));
const iss = rows.map((r) => r.issued).filter(Boolean).sort();
const sum = { source_key: KEY, written_at: new Date().toISOString(), ...t, months: Object.keys(months).length, first_issued: iss[0] ?? null, last_issued: iss.at(-1) ?? null,
  printed_total_all_months: Object.values(months).reduce((a, m) => a + m.printed_total, 0), prefix_without_published_type: unknownPrefix, months_with_count_mismatch: Object.entries(months).filter(([, m]) => m.category_count_mismatch.length).map(([k]) => k), by_month: months };
writeFileSync(`${OUT}/rows-summary.json`, JSON.stringify(sum, null, 1));
console.log(JSON.stringify({ ...sum, by_month: Object.fromEntries(Object.entries(months).map(([k, m]) => [k, `${m.rows}/${m.printed_total}`])) }, null, 1));
