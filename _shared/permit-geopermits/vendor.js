// ---- Schneider GeoPermits reader (_shared/permit-geopermits/vendor.js), for county-scripts permit/geopermits.js
// captures: input.json is `api/workflow/GetAllWorkflowApplicationsAnonymous` filtered to one applicationNumber
// ({workflowApplications: [...]}). The anonymous answer carries the parcel number and the parcel's site address
// (parcelAddress, street line only) with parcelCity; a parcelCity of "UNINCORPORATED <county>" is not a city.
const VENDOR = {
  name: "geopermits",
  rows(text) {
    const j = JSON.parse(text);
    const r = j && j.workflowApplications;
    if (!Array.isArray(r)) throw new Error("answer has no workflowApplications");
    return r;
  },
  normalize(rec) {
    const t = (v) => cleanText(v);
    return {
      permit_number: t(rec.applicationNumber),
      types: [t(rec.permitType), t(rec.name)].filter(Boolean),
      actions: [],
      descriptions: [],
      status: t(rec.applicantStatus),
      applied: rec.applicationSubmittedOn || rec.dateCreated,
      issued: null,
      finaled: null,
      completed: null,
      closed: null,
      fee: null,
      contractor: null,
      owner_builder: null,
      parcel: t(rec.parcelId),
      address: t(rec.parcelAddress)
        ? { line: t(rec.parcelAddress), city: /^UNINCORPORATED\b/i.test(t(rec.parcelCity) || "") ? null : t(rec.parcelCity) }
        : null,
    };
  },
};
