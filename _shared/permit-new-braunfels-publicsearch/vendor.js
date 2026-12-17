// ---- City of New Braunfels TX public permit search reader (_shared/permit-new-braunfels-publicsearch/vendor.js), for
// county-scripts comal-tx/permit/comal-tx-new-braunfels-publicsearch.js captures: input.html is the answer of the
// Permit Number search (POST default.aspx txtPermitNumber=<number>), the grid gvPermits with View, Permit Group, Submit
// Date, Permit Number, Permit Type Name, Permit Address, Permit Label, County, Applicant Name, Contractor Name,
// Contractor Type, Status, Status Date. Only the rows whose Permit Number equals the searched number (the page echoes
// it in txtPermitNumber) are read. Submit Date is the application date; Status Date is when the current status was set,
// which the page does not name as an issue or final date, so it stays in the embedded page. No parcel number is printed.
// Plain pattern reading, so the handler needs no HTML library.
const VENDOR = {
  name: "new-braunfels-publicsearch",
  rows(text) {
    const unent = (s) => String(s == null ? "" : s).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    const box = /<input[^>]*name="txtPermitNumber"[^>]*>/i.exec(text);
    const want = box ? unent((/value="([^"]*)"/i.exec(box[0]) || [])[1]) : "";
    const g = /id="gvPermits"[\s\S]*?<\/table>/i.exec(text);
    if (!g) throw new Error("page has no permit grid");
    const out = [];
    const seen = new Set();
    for (const tr of g[0].split(/<tr/i).slice(1)) {
      const c = (tr.match(/<td[^>]*>[\s\S]*?<\/td>/gi) || []).map((x) => unent(x));
      if (c.length < 13 || (want && c[3] !== want) || seen.has(c.slice(1).join("\t"))) continue;
      seen.add(c.slice(1).join("\t"));
      out.push({ group: c[1], submitted: c[2], num: c[3], type: c[4], address: c[5], label: c[6], county: c[7], applicant: c[8], contractor: c[9], contractorType: c[10], status: c[11], statusDate: c[12] });
    }
    if (!out.length) throw new Error("grid shows no permit " + want);
    return out;
  },
  normalize(r) {
    const t = (v) => cleanText(v);
    return {
      permit_number: t(r.num), types: [t(r.type)].filter(Boolean), actions: [t(r.type)].filter(Boolean), descriptions: [t(r.label)].filter(Boolean),
      status: t(r.status), applied: t(r.submitted), issued: null, finaled: null, completed: null, closed: null, fee: null,
      contractor: t(r.contractor), owner_builder: null, parcel: null,
      address: t(r.address) ? { line: t(r.address), city: "NEW BRAUNFELS", state: "TX", zip: null } : null,
    };
  },
};
