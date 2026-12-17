// ---- City of Turlock CA Research Permits reader (_shared/permit-turlock-research/vendor.js), for county-scripts
// stanislaus-ca/permit/stanislaus-ca-turlock-researchpermits.js, a per-parcel source: input.html is the answer to one
// Stanislaus County APN and lists every permit on it under "APN #<apn>": "Permit #<n>", then Description of Work,
// Permit Status and Total Valuation (no dates, no site address). The request names a parcel, so the pipeline reads
// the first permit. Valuation is not a fee: it stays in the embedded page.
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
  name: "turlock-research",
  rows(text) {
    const L = pageLines(text);
    const a = L.map((l) => /^APN #(\S+)$/.exec(l)).find(Boolean);
    if (!a) throw new Error("page has no APN");
    const out = [];
    L.forEach((l, i) => {
      const m = /^Permit #(\S+)$/.exec(l);
      if (!m) return;
      const r = { num: m[1], apn: a[1], desc: null, status: null };
      for (let j = i + 1; j < L.length && !/^Permit #|^For more information/.test(L[j]); j++) {
        const d = /^Description of Work:\s*(.*)$/.exec(L[j]);
        const s = /^Permit Status:\s*(?:Permit\s+)?(.*)$/.exec(L[j]);
        if (d) r.desc = d[1];
        if (s) r.status = s[1];
      }
      out.push(r);
    });
    if (!out.length) throw new Error("APN page lists no permit");
    return out;
  },
  normalize(r) {
    const t = (v) => cleanText(v);
    return {
      permit_number: t(r.num), types: [t(r.desc)].filter(Boolean), actions: [t(r.desc)].filter(Boolean), descriptions: [t(r.desc)].filter(Boolean),
      status: t(r.status), applied: null, issued: null, finaled: null, completed: null, closed: null, fee: null, contractor: null,
      owner_builder: null, parcel: t(r.apn), address: null,
    };
  },
};
