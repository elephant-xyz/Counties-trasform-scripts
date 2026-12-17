// ---- St. Johns County FL WATSWebX permit page reader (_shared/permit-wats/vendor.js), for county-scripts
// st-johns-fl/permit/st-johns-fl-county-wats.js: input.html is APermit<trade>.aspx?PermitNo=<permit>. Its values sit in
// form inputs, read by element id: the page title (trade + permit number), Issue Dt (cphBody_txtIssueDt), the paid fee
// (cphBody_lblHdrPaid "Paid: $n"), Parcel # (cphBody_txtParcelNo, the appraiser's strap), job address (cphBody_txtPrjAddr,
// txtPrjCity, ddPrjState, txtPrjZip), the type select (cphBody_ddTyp), the charge line (cphBody_SpanChrg) and the
// first note (scope). Contractor names print as a licence id plus a person: they stay in the embedded page.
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
  name: "wats",
  rows(text) {
    const v = (id) => byId(text, id);
    const m = /^(.*?)\s*Permit #\s*(\S+)/.exec(v("LabelPgTitle") || "");
    if (!m) throw new Error("page has no permit title");
    const paid = /\$\s*([\d,.]+)/.exec(v("cphBody_lblHdrPaid") || "");
    return [{ trade: m[1], num: m[2], typ: v("cphBody_ddTyp"), charge: (v("cphBody_SpanChrg") || "").replace(/^\[\s*|\s*\]$/g, ""), pu: v("cphBody_lblPU"),
      note: v("cphBody_gvNotes_Label1_0"), issued: v("cphBody_txtIssueDt"), fee: paid ? paid[1] : null, parcel: v("cphBody_txtParcelNo"),
      line: v("cphBody_txtPrjAddr"), city: v("cphBody_txtPrjCity"), state: v("cphBody_ddPrjState"), zip: (v("cphBody_txtPrjZip") || "").replace(/-0000$/, "") }];
  },
  normalize(r) {
    const t = (v) => cleanText(v);
    return {
      permit_number: t(r.num), types: [t(r.trade), t(r.typ), t(r.charge), t(r.pu)].filter(Boolean), actions: [t(r.charge)].filter(Boolean),
      descriptions: [t(r.note)].filter(Boolean), status: null, applied: null, issued: r.issued, finaled: null, completed: null, closed: null,
      fee: r.fee, contractor: null, owner_builder: null,
      // sourceParcel: false when the printed parcel number is not in the county's parcel id format (parcelLookup links by address)
      parcel: CONFIG.sourceParcel === false ? null : t(r.parcel),
      address: t(r.line) ? { line: t(r.line), city: t(r.city), state: t(r.state), zip: t(r.zip) } : null,
    };
  },
};
