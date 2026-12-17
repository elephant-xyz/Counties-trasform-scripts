// ---- Report-file reader (_shared/permit-report/vendor.js), for county-scripts `files` prepare scripts whose capture
// is a PDF report listing many permits (monthly "Permits Issued" reports). Needs Elephant CLI >= 2.4.0: the handler
// reads the PDF with ctx.readCaptureBytes() and ctx.ocr() (Apple Vision on macOS, Tesseract elsewhere), and the page
// texts are joined by reportText() with a "@@PAGE <n>" line before each page.
// CONFIG.report: {
//   start: "<regex>"         a line that begins a permit's block (e.g. "^APNO:")
//   drop:  ["<regex>", ..]   page header/footer lines removed before blocks are cut (they repeat on every page)
//   fields: { NAME: "<regex with one group>" }  read from the block's text (flags "m"); the first group, trimmed
//   pages: 2                 pages the list pass reads (the pipeline picks permits from them)
// }
// Each row is { NAME: value, .., __page: <page the block starts on> }; CONFIG.fields maps NAMEs to roles as for any
// table-shaped source (tableNormalize). A report that gives counts only has no block and yields no row.
function reportText(pages) {
  return pages.map((t, i) => "@@PAGE " + (i + 1) + "\n" + String(t == null ? "" : t)).join("\n");
}
const VENDOR = {
  name: "report",
  rows(text, CONFIG) {
    const R = CONFIG.report || {};
    if (!R.start || !R.fields) throw new Error("CONFIG.report needs start and fields");
    const start = new RegExp(R.start);
    const drop = (R.drop || []).map((d) => new RegExp(d));
    const blocks = [];
    let page = 0;
    let cur = null;
    for (const raw of String(text).split(/\r?\n/)) {
      const pm = /^@@PAGE (\d+)$/.exec(raw);
      if (pm) {
        page = Number(pm[1]);
        continue;
      }
      const line = raw.replace(/\s+$/, "");
      if (!line.trim() || drop.some((d) => d.test(line))) continue;
      if (start.test(line)) blocks.push((cur = { page, lines: [] }));
      if (cur) cur.lines.push(line);
    }
    return blocks.map((b) => {
      const body = b.lines.join("\n");
      const row = { __page: b.page };
      for (const [name, re] of Object.entries(R.fields)) {
        const m = new RegExp(re, "m").exec(body);
        row[name] = m && m[1] != null ? m[1].replace(/\s+/g, " ").trim() || null : null;
      }
      return row;
    });
  },
  normalize: (rec, CONFIG) => ({ ...tableNormalize(rec, CONFIG), page: rec.__page }),
};
