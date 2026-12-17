// ---- Hernando County FL Building Division PropertyView reader (_shared/permit-hernando-legacy/vendor.js), for
// county-scripts hernando-fl/permit/hernando-fl-county-legacy.js, a per-parcel source: input.html is the parcel page for
// one appraiser Key Number with every page of its permit grid (Application #, Permit #, Date, Use Description,
// Applicant, Status). Rows are the grid's permits, newest first; the request names a parcel, not a permit, so the
// pipeline reads the first row. Parcel: the page's own parcel number; site address: the line under it, city from
// CITY/CNTY. The grid's "Date" column does not say which date it is: it stays in the embedded page.
// HTML page -> text lines (no HTML library: the generated handler runs without node_modules). Block ends become line
// breaks, table cells are separated by a tab, tags are dropped, entities decoded, runs of spaces kept as two.
function pageLines(html) {
  const t = String(html || "")
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6]|table|thead|tbody|ul|ol|dt|dd|section|fieldset|legend|option|span)>/gi, (m) => (/^<\/span/i.test(m) ? " " : "\n"))
    .replace(/<\/t[dh]>/gi, "\t")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
  return t
    .split(/\r?\n/)
    .map((l) => l.replace(/[  \r]{3,}/g, "  ").replace(/\t[\s\t]*/g, "\t").replace(/^[\s\t]+|[\s\t]+$/g, ""))
    .filter(Boolean);
}
// the value of an HTML element by its id attribute (input value, or the element's text)
function byId(html, id) {
  const re = new RegExp("<([a-z0-9]+)[^>]*\\bid=[\"']" + id.replace(/[$]/g, "\\$") + "[\"'][^>]*>", "i");
  const m = re.exec(String(html || ""));
  if (!m) return null;
  const tag = m[0];
  if (/^<input/i.test(tag)) {
    const v = /\bvalue=("([^"]*)"|'([^']*)')/i.exec(tag);
    return v ? cleanText(pageLines(v[2] ?? v[3]).join(" ")) : null;
  }
  if (/^<select/i.test(tag)) {
    const rest = String(html).slice(m.index, String(html).indexOf("</select>", m.index));
    const o = /<option[^>]*selected[^>]*>([\s\S]*?)<\/option>/i.exec(rest);
    return o ? cleanText(pageLines(o[1]).join(" ")) : null;
  }
  const end = String(html).indexOf("</" + m[1] + ">", m.index + tag.length);
  return cleanText(pageLines(String(html).slice(m.index + tag.length, end < 0 ? undefined : end)).join(" "));
}
const VENDOR = {
  name: "hernando-legacy",
  rows(text) {
    const L = pageLines(text);
    const iP = L.indexOf("Parcel:");
    const parcel = iP >= 0 ? L[iP + 1] : null;
    const line = iP >= 0 && L[iP + 2] !== "Description:" ? L[iP + 2] : null;
    const cc = L.map((l) => /^CITY\/CNTY:\s*(?:[A-Z]\s+)?(.*)$/.exec(l)).find(Boolean);
    const seen = new Set();
    const out = [];
    for (const l of L) {
      const c = l.split("\t");
      if (c[0] !== "View Permit" || c.length < 7 || seen.has(c[2])) continue;
      seen.add(c[2]);
      out.push({ num: c[2], use: c[4], status: c[6], parcel, line, city: cc ? cc[1] : null });
    }
    if (!out.length) throw new Error("parcel page lists no permit");
    return out;
  },
  normalize(r) {
    const t = (v) => cleanText(v);
    return {
      permit_number: t(r.num), types: [t(r.use)].filter(Boolean), actions: [t(r.use)].filter(Boolean), descriptions: [], status: t(r.status),
      applied: null, issued: null, finaled: null, completed: null, closed: null, fee: null, contractor: null, owner_builder: null,
      parcel: t(r.parcel), address: t(r.line) ? { line: t(r.line), city: t(r.city), state: "FL", zip: null } : null,
    };
  },
};
