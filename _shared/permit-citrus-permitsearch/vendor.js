// ---- Citrus County FL Permit Search Portal reader (_shared/permit-citrus-permitsearch/vendor.js), for county-scripts
// citrus-fl/permit/citrus-fl-county-permitsearch.js: input.html is the permit's detail.xhtml?apno=<permit> page.
// Read from its text: Permit Number, Type, Added On (application), Status (...), Issued On, Final On, Description of
// Work, Primary Address ("<street>  <CITY>, FL  <zip>"), Parcel (the appraiser's parcel number the portal prints) and
// the Licensed Contact marked Primary (the contractor). Declared Value is a valuation, not a fee: it stays in the page.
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
  name: "citrus-permitsearch",
  rows(text) {
    const L = pageLines(text);
    const after = (label) => { const i = L.indexOf(label); return i >= 0 && i + 1 < L.length ? L[i + 1] : null; };
    const iAddr = L.indexOf("Primary Address");
    const status = L.map((l) => /^Status \(([^)]*)\)$/.exec(l)).find(Boolean);
    const parcel = L.map((l) => /^Parcel :\s*(\S+)/.exec(l)).find(Boolean);
    const iLic = L.findIndex((l, i) => l === "Licensed Contact" && L[i + 1] === "Primary");
    const date = (label) => { const v = after(label); return v && /^\d{2}-\d{2}-\d{4}/.test(v) ? v.slice(0, 10) : null; };
    const num = after("Permit Number");
    if (!num) throw new Error("page has no Permit Number");
    return [{ num, type: after("Type"), status: status ? status[1] : null, applied: date("Added On"), issued: date("Issued On"), finaled: date("Final On"),
      desc: after("Description of Work"), addr: iAddr >= 0 ? L[iAddr + 1] : null, parcel: parcel ? parcel[1] : null, contractor: iLic >= 0 ? L[iLic + 2] : null }];
  },
  normalize(r) {
    const t = (v) => cleanText(v);
    // "92 CHINABERRY CIR  HOMOSASSA, FL  34446": street and city are separated by a run of spaces
    const m = r.addr && /^(.*?\S)\s{2,}([A-Z][A-Z .'-]*[A-Z]),\s*([A-Z]{2})\s+(\d{5})(?:-\d{4})?$/.exec(r.addr);
    return {
      permit_number: t(r.num), types: [t(r.type)].filter(Boolean), actions: [], descriptions: [t(r.desc)].filter(Boolean),
      status: t(r.status), applied: r.applied, issued: r.issued, finaled: r.finaled, completed: null, closed: null, fee: null,
      contractor: t(r.contractor), owner_builder: null, parcel: t(r.parcel),
      address: m ? { line: m[1], city: m[2], state: m[3], zip: m[4] } : r.addr ? { line: t(r.addr) } : null,
    };
  },
};
