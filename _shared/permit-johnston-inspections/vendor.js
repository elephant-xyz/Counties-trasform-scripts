// ---- Johnston County NC Building Inspections reader (_shared/permit-johnston-inspections/vendor.js), for county-scripts
// johnston-nc/permit/johnston-nc-county-inspections.js captures: input.html is the answer of permit_by_apno.cfm (POST
// PermitNum) for one permit, one table per applicant of that permit, each with Date (the permit date of the "issued"
// lists), Type of Construction, Square Feet, Applicant, Property Address ("140 OAK CREEK DR, CLAYTON"), Subdivision,
// State Route, Application (Permit) Number, Construction Cost, Township, Contractor. The page prints no parcel number,
// so the permit links to a parcel only by its site address (config parcelLookup). Construction cost is not a fee.
// Plain pattern reading, so the handler needs no HTML library.
const VENDOR = {
  name: "johnston-inspections",
  rows(text) {
    const unent = (s) => String(s == null ? "" : s).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    const out = [];
    for (const t of String(text).split(/<table/i).slice(1)) {
      const trs = t.split(/<tr/i).slice(1).map((r) => (r.match(/<td[^>]*>[\s\S]*?<\/td>/gi) || []).map((c) => unent(c)));
      const val = (label) => {
        for (let i = 0; i + 1 < trs.length; i++) {
          const j = trs[i].findIndex((c) => c.toLowerCase() === label.toLowerCase());
          if (j >= 0) return trs[i + 1][j] != null ? trs[i + 1][j] || null : null;
        }
        return null;
      };
      const num = val("Application (Permit) Number");
      if (!num || !/^\d{4,9}$/.test(num)) continue;
      out.push({ num, date: val("Date"), type: val("Type of Construction"), applicant: val("Applicant"), address: val("Property Address"),
        subdivision: val("Subdivision"), cost: val("Construction Cost"), township: val("Township"), contractor: val("Contractor") });
    }
    if (!out.length) throw new Error("page shows no permit");
    return out;
  },
  normalize(r) {
    const months = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
    const d = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/.exec(r.date || "");
    const issued = d && months[d[1].toLowerCase()] ? `${String(months[d[1].toLowerCase()]).padStart(2, "0")}/${d[2].padStart(2, "0")}/${d[3]}` : r.date;
    const a = r.address ? /^(.*\S)\s*,\s*([A-Za-z .'-]+)$/.exec(r.address) : null;
    const contractor = r.contractor ? r.contractor.replace(/[,\s]+$/, "") : null;
    return {
      permit_number: r.num, types: [r.type].filter(Boolean), actions: [r.type].filter(Boolean), descriptions: [], status: null,
      applied: null, issued, finaled: null, completed: null, closed: null, fee: null,
      contractor: contractor && !/^see card/i.test(contractor) ? contractor : null, owner_builder: null, parcel: null,
      address: a ? { line: a[1], city: a[2], state: "NC", zip: null } : r.address ? { line: r.address, city: null, state: "NC", zip: null } : null,
    };
  },
};
