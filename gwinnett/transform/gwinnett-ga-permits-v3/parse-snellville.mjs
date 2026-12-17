#!/usr/bin/env node
// City of Snellville monthly "building permits issued" reports (scanned "PROJECT MASTER REPORT" print-outs from
// the city's permit system, 2015-2026). The PDFs are images; repair/gwinnett-ga-permits-v3/scripts/ocr/ocr-pdf
// (macOS Vision, built in) writes one NDJSON line per recognised text box. This groups the boxes into lines,
// cuts the page at each "PROJECT:" line and reads the labelled fields of each block.
// Usage: node parse-snellville.mjs <snellville source dir> <out.ndjson>
//   source dir holds live/ (snellville.gov, manifest.json), wayback/ (Internet Archive id_ captures, manifest.json)
//   and ocr/<live|wayback>/<file>.ndjson
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
const [src, outPath] = process.argv.slice(2);
const fixDate = (s) => { const m = s?.match(/(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})/); if (!m || m[3] === '0000') return null; return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; };
const out = []; const stats = {};
for (const sub of ['live', 'wayback']) {
  const mPath = `${src}/${sub}/manifest.json`; if (!existsSync(mPath)) continue;
  const manifest = JSON.parse(readFileSync(mPath, 'utf8')).filter((m) => m.present);
  for (const m of manifest) {
    // a capture the crawler cut at 1 MiB: read the pages salvaged from it (scripts/salvage-truncated-pdf.py: complete
    // page images copied unchanged into a new PDF), marked salvaged_from_truncated_capture
    const salv = sub === 'wayback' && m.bytes === 1048576 && existsSync(`${src}/ocr/salvage/${m.file}.ndjson`);
    const o = salv ? `${src}/ocr/salvage/${m.file}.ndjson` : `${src}/ocr/${sub}/${m.file}.ndjson`; if (!existsSync(o)) { stats.no_ocr = (stats.no_ocr ?? 0) + 1; continue; }
    if (!/issued-building-permits|building-and-development-permitting\/bp-|on-line%20permits|On-Line%20Permits|\/uploads\/(BP_|\d{1,2}\.\d{4}\.pdf)/i.test(m.original_url ?? m.url) || /issued-land-development|development-permits|Dev\.Permits|dev%20plans|site%20development|summary|business/i.test(m.original_url ?? m.url)) continue; // building permit lists only (land development lists and summaries skipped)
    const boxes = readFileSync(o, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    let n = 0;
    // report period from the header ("ISSUED DATES: 9/01/2026 THRU 9/30/2026"): fills a stamped-over issue year
    const hdr = boxes.map((b) => b.text).join(' | ').match(/ISSUED DATES\s*:?\s*\|?\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*THRU\s*\|?\s*(\d{1,2}\/\d{1,2}\/\d{4})/);
    const period = hdr && fixDate(hdr[1]) && fixDate(hdr[2]) ? [fixDate(hdr[1]), fixDate(hdr[2])] : null;
    const issuedOf = (raw) => {
      const d = fixDate(raw); if (d) return !period || (d >= period[0] && d <= period[1]) ? d : null; // an OCR misread falls outside the month
      const m = raw?.match(/(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{0,3})/); if (!m || !period) return null;
      for (const y of new Set([period[0].slice(0, 4), period[1].slice(0, 4)])) { const c = `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; if (c >= period[0] && c <= period[1] && y.startsWith(m[3])) return c; }
      return null;
    };
    const pages = [...new Set(boxes.map((b) => b.page))].sort((a, b) => a - b);
    for (const p of pages) {
      const pb = boxes.filter((b) => b.page === p).sort((a, b) => (a.y + a.h / 2) - (b.y + b.h / 2));
      const lines = [];
      for (const b of pb) { const c = b.y + b.h / 2; const L = lines[lines.length - 1]; if (L && Math.abs(L.c - c) < 0.006) L.b.push(b); else lines.push({ c, b: [b] }); }
      for (const L of lines) L.t = L.b.sort((a, b) => a.x - b.x).map((b) => b.text).join(' | ');
      // 2003-2006: one printed permit card per block ("Permit ID: 05-00322 | Issue Date:12/05/2005", Real Estate ID = PIN)
      const cards = lines.map((L, i) => (/Permit\s*ID\s*:/i.test(L.t) ? i : -1)).filter((i) => i >= 0);
      for (let s = 0; s < cards.length; s++) {
        const block = lines.slice(cards[s], s + 1 < cards.length ? cards[s + 1] : lines.length).map((L) => L.t).join(' || ');
        const g = (re) => block.match(re)?.[1]?.trim() ?? null;
        const rei = g(/Real\s*Estate\s*ID\s*:?\s*\|?\s*([0-9]{4}[A-Z]?\s*[-–]\s*[0-9]{3}[A-Z]?)/i);
        out.push({ project: g(/Permit\s*ID\s*:?\s*\|?\s*(\d{2}\s*-\s*\d{3,6})/i)?.replace(/\s+/g, ''), format: 'card', type_code: g(/Permit\s*Type\s*:?\s*\|?\s*([^|]+)/i), type_desc: g(/Property\s*Use\s*:?\s*\|?\s*([^|]+)/i), description: null,
          address: g(/Property\s*Address\s*:?\s*\|?\s*([^|]+?)\s*(?:\||$)/i)?.replace(/,.*$/, '') ?? null, parcel: rei ? rei.replace(/\s*[-–]\s*/, ' ') : null,
          applied: null, issued: fixDate(g(/Issue\s*Date\s*:?\s*\|?\s*([0-9\/\s]{8,12})/i)), completed: null, status: null, square_feet: null, report_period: null,
          source: sub, salvaged_from_truncated_capture: salv, source_role: sub === 'live' ? 'primary' : 'archived_copy', pdf_url: m.url, original_url: m.original_url ?? m.url, wayback_timestamp: m.wayback_timestamp ?? null, sha256: m.sha256, file: m.file, page: p });
        n++;
      }
      const starts = lines.map((L, i) => (/\bPROJECT\s*:\s*\|?\s*\d{6,8}\b/.test(L.t) ? i : -1)).filter((i) => i >= 0);
      for (let s = 0; s < starts.length; s++) {
        const a = Math.max(0, starts[s] - 1), z = s + 1 < starts.length ? starts[s + 1] - 1 : lines.length;
        // the line just above a PROJECT line can carry its TYPE box (slight skew); it never carries another block's fields
        const prevIsOwn = a < starts[s] && !/(STATUS|BALANCE|DWELLING|SQUARE)/.test(lines[a].t);
        const block = lines.slice(prevIsOwn ? a : starts[s], z).map((L) => L.t).join(' || ');
        const g = (re) => block.match(re)?.[1]?.trim() ?? null;
        const project = g(/PROJECT\s*:\s*\|?\s*(\d{6,8})/);
        const type = block.match(/(?<!DWELLING\s)[TТ][YУ]PE\s*:\s*\|?\s*([A-Z0-9][A-Z0-9 \-\/]*?)\s*(?:\||$)\s*([^|]*)/);
        const desc = g(/\d{6,8}\s*\|\s*-\s*([^|]+)/) ?? g(/\|\s*-\s*([A-Z][^|]+)/);
        const address = g(/PROPER[A-Z]{1,3}\s*:\s*\|?\s*([^|]+?)\s*(?:\||$)/);
        const issued = issuedOf(g(/ISSUED\s+DA[A-Z]{2}\s*:?\s*\|?\s*([0-9\/\s]{6,12})/));
        const applied = fixDate(g(/APPLIED\s+DA[A-Z]{2}\s*:?\s*\|?\s*([0-9\/\s]{8,12})/));
        const completed = fixDate(g(/COMPLETION\s+DATE\s*:?\s*\|?\s*([0-9\/\s]{8,12})/));
        const status = g(/STATUS\s*:\s*\|?\s*([A-Z]+)/);
        const sqft = g(/SQUARE\s+FEET\s*:?\s*\|?\s*([\d,]+)/);
        out.push({ project, format: 'master', parcel: null, type_code: type?.[1]?.trim() ?? null, type_desc: type?.[2]?.trim() || null, description: desc, address, applied, issued, completed, status, square_feet: sqft ? Number(sqft.replace(/,/g, '')) : null, report_period: period,
          source: sub, salvaged_from_truncated_capture: salv, source_role: sub === 'live' ? 'primary' : 'archived_copy', pdf_url: m.url, original_url: m.original_url ?? m.url, wayback_timestamp: m.wayback_timestamp ?? null, sha256: m.sha256, file: m.file, page: p });
        n++;
      }
    }
    stats[m.file] = n;
  }
}
writeFileSync(outPath, out.map((r) => JSON.stringify(r)).join('\n') + '\n');
console.log(JSON.stringify({ rows: out.length, with_address: out.filter((r) => r.address).length, with_issued: out.filter((r) => r.issued).length, files: Object.keys(stats).length, zero_files: Object.entries(stats).filter(([, v]) => v === 0).map(([k]) => k) }));
