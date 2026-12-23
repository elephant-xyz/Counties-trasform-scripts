// ---- Accela Citizen Access record detail reader (_shared/permit-accela/vendor.js), for county-scripts permit/accela.js
// captures: input.html is Cap/CapDetail.aspx for one record (the request names it by capID1-3). Read from the page text:
// the record header ("<label>  <number> :", the record type, "Record Status: <status>"), Work Location (street line and,
// when printed, "CITY ST ZIP"), Licensed Professional (the company line when printed, else the person), Project
// Description, and Parcel Number. Owner, fees, conditions and inspections stay in the embedded page.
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
const ACCELA_LABELS = /^(Permit Details|Record Details|Licensed Professional:|Project Description:|Owner:|More Details|Parcel Information|Parcel Number:|Application Information|Additional Information|Applicant:|Related Contacts:)$/;
const VENDOR = {
  name: "accela",
  rows(text) {
    const L = pageLines(text);
    const iS = L.findIndex((l) => /^Record Status:/.test(l));
    if (iS < 2) throw new Error("page has no record header");
    const head = /^(.*?)\s+([A-Za-z0-9][A-Za-z0-9-]*)\s*:$/.exec(L[iS - 2]);
    if (!head) throw new Error("record header has no number: " + L[iS - 2]);
    const block = (label) => {
      const i = L.indexOf(label);
      if (i < 0) return [];
      const out = [];
      for (let j = i + 1; j < L.length && !ACCELA_LABELS.test(L[j]) && out.length < 6; j++) out.push(L[j]);
      return out;
    };
    const loc = block("Work Location");
    const lic = block("Licensed Professional:");
    const pn = block("Parcel Number:");
    const desc = block("Project Description:");
    return [{ num: head[2], type: L[iS - 1], status: L[iS].replace(/^Record Status:\s*/, ""), loc, lic, parcel: pn[0] || null, desc: desc[0] || null }];
  },
  normalize(r) {
    const t = (v) => cleanText(v);
    const city = r.loc[1] && /^([A-Z][A-Za-z .'-]+?),?\s+([A-Z]{2}),?\s+(\d{5})(?:-\d{4})?$/.exec(r.loc[1]);
    // licensed professional: person, then company (upper-case line without digits) when printed
    const company = r.lic[1] && !/\d/.test(r.lic[1]) ? r.lic[1] : r.lic[0] && !/\d/.test(r.lic[0]) ? r.lic[0] : null;
    return {
      permit_number: t(r.num), types: [t(r.type)].filter(Boolean), actions: [t(r.type)].filter(Boolean), descriptions: [t(r.desc)].filter(Boolean),
      status: t(r.status), applied: null, issued: null, finaled: null, completed: null, closed: null, fee: null,
      contractor: t(company), owner_builder: null, parcel: t(r.parcel),
      address: r.loc[0] && /^\d/.test(r.loc[0]) ? (city ? { line: t(r.loc[0]), city: city[1], state: city[2], zip: city[3] } : { line: t(r.loc[0]) }) : null,
    };
  },
};
