// ---- CentralSquare eTRAKiT public permit search reader (_shared/permit-etrakit/vendor.js), for county-scripts eTRAKiT
// permit scripts (lane P3d: <county>/permit/<county>-<city>-etrakit.js): input.html is the answer page of the Permit
// Number EQUALS search (POST <root>/Search/permit.aspx, ctl00$cplMain$txtSearchString=<permit>). Its Telerik grid
// (table.rgMasterTable) has one row per permit; the columns differ by portal and are read by their header text:
// Permit Number | PERMIT_NO, Applied, Approved, Issued Date | ISSUED, Finaled, Expired, Permit Type, Permit Sub Type,
// Status, SITE_APN (parcel, when shown), Address | SITE_ADDR, Description, NOTES, Job Value, CO Issued Date,
// Contractor Name. The portal prints no city or ZIP in the grid: the config's `city` names the issuing city.
// Job value is a valuation, not a fee, so it stays in the embedded page. CO Issued Date is a certificate of occupancy,
// read as the completion date. Plain pattern reading, so the handler needs no HTML library.
const VENDOR = {
  name: "etrakit",
  rows(text) {
    const unent = (s) => String(s == null ? "" : s).replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/\s+/g, " ").trim();
    const start = text.search(/<table[^>]*class="rgMasterTable"/i);
    if (start < 0) throw new Error("page has no permit grid");
    const t = text.slice(start);
    const thead = /<thead[\s\S]*?<\/thead>/i.exec(t);
    const tbody = /<tbody[\s\S]*?<\/tbody>/i.exec(t);
    if (!thead || !tbody) throw new Error("permit grid has no header or body");
    const head = (thead[0].match(/<th[^>]*>[\s\S]*?<\/th>/gi) || []).map((h) => unent(h).toUpperCase().replace(/[^A-Z0-9]/g, ""));
    const out = [];
    for (const tr of tbody[0].split(/<tr/i).slice(1)) {
      if (!/^[^>]*class="rg(?:Alt)?Row/i.test(tr)) continue;
      const cells = (tr.match(/<td[^>]*>[\s\S]*?<\/td>/gi) || []).map((x) => unent(x));
      const rec = {};
      head.forEach((h, i) => {
        if (h && i < cells.length) rec[h] = cells[i];
      });
      out.push(rec);
    }
    if (!out.length) throw new Error("permit grid has no rows");
    return out;
  },
  normalize(r, CONFIG) {
    const t = (v) => cleanText(v);
    const pick = (...names) => {
      for (const n of names) if (r[n] != null && t(r[n])) return t(r[n]);
      return null;
    };
    const line = pick("ADDRESS", "SITEADDR", "SITEADDRESS");
    return {
      permit_number: pick("PERMITNUMBER", "PERMITNO", "PERMIT"),
      types: [pick("PERMITTYPE"), pick("PERMITSUBTYPE")].filter(Boolean),
      actions: [pick("PERMITSUBTYPE")].filter(Boolean),
      descriptions: [pick("DESCRIPTION"), pick("NOTES")].filter(Boolean),
      status: pick("STATUS"),
      applied: pick("APPLIED", "APPLIEDDATE"),
      issued: pick("ISSUEDDATE", "ISSUED"),
      finaled: pick("FINALED", "FINALEDDATE"),
      completed: pick("COISSUEDDATE"),
      closed: null,
      fee: null,
      contractor: pick("CONTRACTORNAME", "CONTRACTOR"),
      owner_builder: null,
      parcel: pick("SITEAPN", "APN", "PARCEL", "PARCELNUMBER"),
      address: line ? { line, city: (CONFIG && CONFIG.city) || null, state: (CONFIG && CONFIG.state) || null, zip: null } : null,
    };
  },
};
