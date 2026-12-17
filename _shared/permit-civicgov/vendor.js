// ---- CivicPlus Community Development (CivicGov) reader (_shared/permit-civicgov/vendor.js), for county-scripts
// permit/civicgov.js captures: input.json is publicRecordsSearch/getPermits for one parcel ({permits, page, pages}).
// Seed-driven: the parcel and site address come from the seed, each listed permit becomes its own group.
const VENDOR = {
  name: "civicgov",
  rows(text) {
    const j = JSON.parse(text);
    if (!j || !Array.isArray(j.permits)) throw new Error("answer has no permits");
    return j.permits;
  },
  normalize(rec) {
    const t = (v) => cleanText(v);
    return {
      permit_number: t(rec.permit_number_display) || t(rec.permit_number),
      types: [t(rec.permit_use), t(rec.permit_type)].filter(Boolean),
      actions: [t(rec.permit_use)].filter(Boolean),
      descriptions: [],
      status: t(rec.display_status),
      applied: rec.file_date,
      issued: null,
      finaled: null,
      completed: null,
      closed: null,
      fee: null,
      contractor: null,
      owner_builder: null,
      parcel: null,
      address: null,
    };
  },
};
