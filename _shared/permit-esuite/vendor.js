// ---- Tyler eSuite (Permits) contractor permit details reader (_shared/permit-esuite/vendor.js), for county-scripts
// permit/esuite.js captures: input.html is ContractorPermitDetails.aspx?id=<n> for one permit. Read from its "Permit
// Summary" / "Location" / "Permit Details" text: Permit Type, Permit #, Application #, Status ("Permit Completed on
// <date>" gives the completion date), Total Charges (the fee), Location Address (street line, then "CITY ST, ZIP"),
// Parcel, Description. Owner, job contact and the use/structure checklists stay in the embedded page.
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
// Field labels of the eSuite permit detail page (an empty field is followed directly by the next label).
const LABELS = new Set(["Permit Summary", "Permit Type", "Permit #", "Application #", "Status", "Issued To", "Contractor",
  "Payment Summary", "Total Charges", "Amount Collected", "Total Due", "Paid On", "Location", "Primary Owner", "Address",
  "Parcel", "Description", "Location Description", "Lot Number", "Subdivision", "Comments", "Permit Details",
  "Current Property Value", "Est. Improvement Value", "Improvement Sq. Ft.", "Printed", "Expires"]);
const VENDOR = {
  name: "esuite",
  rows(text) {
    const L = pageLines(text);
    const i0 = L.indexOf("Permit Summary");
    if (i0 < 0) throw new Error("page has no Permit Summary");
    // the value line after a label; an empty field shows the next label instead, which is no value
    const after = (label, from = i0) => { const i = L.indexOf(label, from); return i >= 0 && i + 1 < L.length && !LABELS.has(L[i + 1]) ? L[i + 1] : null; };
    const iLoc = L.indexOf("Location", i0);
    const iAddr = L.indexOf("Address", iLoc);
    const a1 = iAddr >= 0 ? L[iAddr + 1] : null;
    const a2 = iAddr >= 0 ? L[iAddr + 2] : null;
    const iDet = L.indexOf("Permit Details", i0);
    return [{ type: after("Permit Type"), num: after("Permit #"), status: after("Status"), charges: after("Total Charges"),
      line: a1, cityLine: a2, parcel: after("Parcel", iLoc), desc: after("Description", iLoc), detDesc: iDet >= 0 ? after("Description", iDet) : null }];
  },
  normalize(r) {
    const t = (v) => cleanText(v);
    const st = t(r.status) || "";
    const done = /^Permit Completed on (\d{1,2}\/\d{1,2}\/\d{4})/i.exec(st);
    const cm = r.cityLine && /^([A-Z][A-Z .'-]*?)\s+([A-Z]{2}),?\s*(\d{5})(?:-\d{4})?$/.exec(r.cityLine.trim());
    return {
      permit_number: t(r.num), types: [t(r.type)].filter(Boolean), actions: [t(r.desc)].filter(Boolean),
      descriptions: [t(r.desc), t(r.detDesc)].filter(Boolean), status: st.replace(/\s+on\s+\d.*$/, "") || null,
      applied: null, issued: null, finaled: null, completed: done ? done[1] : null, closed: null, fee: r.charges,
      contractor: null, owner_builder: null, parcel: t(r.parcel),
      address: t(r.line) ? (cm ? { line: t(r.line), city: cm[1], state: cm[2], zip: cm[3] } : { line: t(r.line) }) : null,
    };
  },
};
