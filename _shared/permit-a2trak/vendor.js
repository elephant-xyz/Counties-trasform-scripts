// ---- Ann Arbor A2Trak reader (_shared/permit-a2trak/vendor.js), for county-scripts permit/a2trak.js captures:
// input.json is api/Permit/GetPermits?search=<address> ({data: [{Number (an <a> tag), Type, Subtype, Status,
// Site_Address, Contractor, Applied_Date, Approved_Date, Issued_Date, Expired_Date, Description}]}).
// Seed-driven: the search matches addresses that start with the seed, so the pipeline keeps only the seed's own
// address (cfg.seed.addressPrefix) and drops rental registrations (cfg.seed.skipTypes).
const VENDOR = {
  name: "a2trak",
  rows(text) {
    const j = JSON.parse(text);
    if (!j || !Array.isArray(j.data)) throw new Error("answer has no data");
    return j.data;
  },
  normalize(rec) {
    const t = (v) => cleanText(v);
    const num = t(String(rec.Number == null ? "" : rec.Number).replace(/<[^>]+>/g, " "));
    return {
      permit_number: num,
      types: [t(rec.Type), t(rec.Subtype)].filter(Boolean),
      actions: [t(rec.Subtype)].filter(Boolean),
      descriptions: [t(rec.Description)].filter(Boolean),
      status: t(rec.Status),
      applied: rec.Applied_Date,
      issued: rec.Issued_Date,
      finaled: null,
      completed: null,
      closed: null,
      fee: null,
      contractor: t(rec.Contractor),
      owner_builder: null,
      parcel: null,
      address: t(rec.Site_Address) ? { line: t(rec.Site_Address), city: "ANN ARBOR", state: "MI" } : null,
    };
  },
};
