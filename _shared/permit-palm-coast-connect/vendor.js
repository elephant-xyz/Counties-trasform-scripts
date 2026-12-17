// ---- City of Palm Coast FL building permit page reader (_shared/permit-palm-coast-connect/vendor.js), for
// county-scripts flagler-fl/permit/flagler-fl-palm-coast-connect.js: input.html is /building/details/<permit>.
// Read from its "Permit Details" text: Permit #, Type, Status, Date Issued, Address (the city is Palm Coast), Parcel
// Number (the appraiser's parcel number as the city prints it), Contractor (when listed) and Job Description.
// Applicant, Owner, Job Value and the inspection history stay in the embedded page.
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
  name: "palm-coast-connect",
  rows(text) {
    const L = pageLines(text);
    const num = L.map((l) => /^Permit #(\S+)$/.exec(l)).find(Boolean);
    if (!num) throw new Error("page has no Permit #");
    const i = L.indexOf("Permit Details");
    const end = L.indexOf("Inspection History");
    const block = L.slice(i, end > i ? end : undefined);
    const field = (label) => { const m = block.map((l) => new RegExp("^" + label + "\\s+(.*)$").exec(l)).find(Boolean); return m ? m[1] : null; };
    return [{ num: num[1], type: field("Type"), status: field("Status"), issued: field("Date Issued"), addr: field("Address"),
      parcel: field("Parcel Number"), contractor: field("Contractor(?! Est)"), desc: field("Job Description") }];
  },
  normalize(r) {
    const t = (v) => cleanText(v);
    const c = t(r.contractor);
    return {
      permit_number: t(r.num), types: [t(r.type)].filter(Boolean), actions: [], descriptions: [t(r.desc)].filter(Boolean),
      status: t(r.status), applied: null, issued: r.issued, finaled: null, completed: null, closed: null, fee: null,
      contractor: c && !/^(owner|none)/i.test(c) ? c.replace(/\s+—.*$/, "") : null, owner_builder: null, parcel: t(r.parcel),
      address: t(r.addr) ? { line: t(r.addr), city: "PALM COAST", state: "FL", zip: null } : null,
    };
  },
};
