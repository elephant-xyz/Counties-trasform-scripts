#!/usr/bin/env node
// Gwinnett County weekly "Building Permits Issued" PDFs (unincorporated Gwinnett, Department of
// Planning and Development) -> one NDJSON row per permit with the raw printed fields and the PDF's
// own URL (the request that fetched it). Text comes from `pdftotext -layout`; each permit block
// starts at a "CASE NUMBER" line. Contractor name/address/phone are printed but NOT extracted
// (decision 2026-11-14: no contractor data in permits groups).
// v2 (2026-11-26): also reads the 2010-2021 reports archived from gwinnettcounty.com/static/... (older
// labels STREET ADDRESS / WORK DESC) and copies the manifest receipts (original_url, wayback_timestamp, sha256).
// Usage: node parse-pdfs.mjs <pdf-dir with manifest.json> <out.ndjson>
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const [dir, out] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8'));
const sq = (s) => (s == null ? null : s.replace(/\s+/g, ' ').trim() || null);
// value between a label and the next label on the same line (labels are column headers)
const between = (line, label, next) => {
  const i = line.indexOf(label); if (i < 0) return undefined;
  let rest = line.slice(i + label.length);
  for (const n of next) { const j = rest.indexOf(n); if (j >= 0) rest = rest.slice(0, j); }
  return sq(rest);
};
const rows = []; const stats = { pdfs: 0, blocks: 0, header_misses: 0, per_pdf_total_printed: 0, per_pdf_mismatch: [] };
for (const m of manifest) {
  if (!m.present) continue;
  stats.pdfs++;
  const text = execFileSync('pdftotext', ['-layout', `${dir}/${m.file}`, '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const lines = text.split('\n');
  // the total is reprinted on every page; one value per report
  const printed = Number(text.match(/TOTAL PERMITS ISSUED:\s+(\d+)/)?.[1] ?? 0);
  const period = text.match(/PERMITS ISSUED BETWEEN (\S+) AND (\S+)/);
  let cur = null; let n = 0; let inDesc = false;
  const flush = () => { if (cur) { delete cur.case_wrapped; cur.description = sq(cur.description); rows.push(cur); n++; } cur = null; inDesc = false; };
  for (const line of lines) {
    // a few blocks print no case number ("CASE NUMBER      PARCEL # ..."): kept with case_number null
    const h = line.match(/CASE NUMBER\s+(?:(?!PARCEL)(\S+)\s+)?PARCEL #\s*(.*?)\s+ISSUED ON\s+(\S+)\s+PROJECT:\s*(.*)$/);
    if (h) {
      flush();
      cur = { block: n + 1, case_number: h[1] ?? null, parcel: sq(h[2]), issued_on: h[3], project: sq(h[4]), census_code: null, comm_res: null, use: null, type_of_work: null,
        address_city: null, zoning: null, estimated_cost: null, heated_area: null, unheated_area: null, units: null, sewer_septic: null, description: null,
        pdf_url: m.url, pdf_original_url: m.original_url ?? m.url, pdf_file: m.file, pdf_period: period ? [period[1], period[2]] : null };
      continue;
    }
    // long case numbers wrap: "COMBLD2026-" on the header line, "01450" alone at the start of the next
    if (cur && cur.case_number?.endsWith('-') && !cur.case_wrapped) {
      cur.case_wrapped = true;
      const w = line.match(/^\s+(\d{3,6})(\s|$)/);
      if (w) { cur.case_number += w[1]; continue; }
      stats.case_wrap_missing = (stats.case_wrap_missing ?? 0) + 1;
    }
    if (/CASE NUMBER/.test(line)) { stats.header_misses++; stats.header_miss_samples = [...(stats.header_miss_samples ?? []), sq(line).slice(0, 60)].slice(0, 20); continue; }
    if (!cur) continue;
    if (/TOTAL PERMITS ISSUED|^REPORT: BUILDING PERMITS ISSUED|PRINTED ON:/.test(line)) { inDesc = false; continue; }
    if (/CONTRACTOR:/.test(line) && cur.census_code == null) {
      cur.census_code = sq(line.slice(0, line.indexOf('CONTRACTOR:')).replace(/^\s*CENSUS CODE:/, ''));
    }
    const cost = line.match(/ESTIMATED COST:\s+\$?([\d,]+(?:\.\d+)?)/); if (cost) cur.estimated_cost = Number(cost[1].replace(/,/g, ''));
    const ha = line.match(/(?<!UN)HEATED AREA:\s+(\d+)/); if (ha) cur.heated_area = Number(ha[1]);
    const ua = line.match(/UNHEATED AREA:\s+(\d+)/); if (ua) cur.unheated_area = Number(ua[1]);
    const nu = line.match(/NO\. OF UNITS:\s+(\d+)/); if (nu) cur.units = Number(nu[1]);
    const z = line.match(/ZONING DISTRICT:\s+(\S+)/); if (z) cur.zoning = z[1];
    const ss = line.match(/Sewer\/Septic:\s+(Sewer|Septic)\s*$/); if (ss) cur.sewer_septic = ss[1];
    let v;
    if ((v = between(line, 'ST ADDRESS, CITY:', ['TENANT:'])) !== undefined) cur.address_city = v;
    else if ((v = between(line, 'STREET ADDRESS:', ['TENANT:'])) !== undefined) cur.address_city = v; // 2010-2013 layout: street only, no city
    if ((v = between(line, 'COMM/RES:', ['USE:'])) !== undefined) cur.comm_res = v;
    if (/^\s*COMM\/RES:/.test(line) && (v = between(line, ' USE:', ['City Limit'])) !== undefined) cur.use = v;
    if ((v = between(line, 'TYPE OF WORK:', ['ONLY):'])) !== undefined) cur.type_of_work = v;
    const dl = line.match(/USE OF CONST\.:|WORK DESC:/); // "WORK DESC:" in the 2010-2013 layout
    if (dl) { cur.description = line.split(dl[0])[1]; inDesc = true; continue; }
    if (inDesc) { if (sq(line)) cur.description += ' ' + line; else inDesc = false; }
  }
  flush();
  stats.blocks += n; stats.per_pdf_total_printed += printed;
  if (printed && printed !== n) stats.per_pdf_mismatch.push({ file: m.file, printed, parsed: n });
}
writeFileSync(out, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
console.log(JSON.stringify(stats));
