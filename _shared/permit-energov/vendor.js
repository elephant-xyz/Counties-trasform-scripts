// ---- Tyler EnerGov Civic Self-Service reader (_shared/permit-energov/vendor.js), for county-scripts permit/energov.js
// captures: input.json is the portal's `api/energov/search/search` answer for Keyword = permit (Result.EntityResults).
// EnerGov's search answer has one fixed shape across tenants, so a source config needs no field names.
const VENDOR = {
  name: "energov",
  rows(text) {
    const j = JSON.parse(text);
    const r = j && j.Result && j.Result.EntityResults;
    if (!Array.isArray(r)) throw new Error("answer has no Result.EntityResults");
    return r;
  },
  normalize(rec, CONFIG) {
    const a = rec.Address || {};
    const t = (v) => cleanText(v);
    // AddressLine1 is the street line on most tenants; some put the number in AddressLine1 and the street in AddressLine2
    let line = t(a.AddressLine1);
    // AddressLine2 can already end with the street type (Clarksville "CEDAR SPRINGS CIR" + StreetTypeName "CIR"): it is
    // not written twice
    if (line && /^\d+[A-Z]?$/i.test(line) && t(a.AddressLine2)) {
      const street = t(a.AddressLine2), type = t(a.StreetTypeName);
      const hasType = type && street.toUpperCase().split(/\s+/).pop() === type.toUpperCase();
      line = [line, t(a.PreDirection), street, hasType ? null : type, t(a.PostDirection)].filter(Boolean).join(" ");
    }
    if (!line && t(rec.AddressDisplay)) line = t(rec.AddressDisplay);
    const norm = {
      permit_number: t(rec.CaseNumber),
      types: [t(rec.CaseType), t(rec.CaseWorkclass)].filter(Boolean),
      actions: [t(rec.CaseWorkclass)].filter(Boolean),
      descriptions: [t(rec.Description), t(rec.ProjectName)].filter(Boolean),
      status: t(rec.CaseStatus),
      applied: rec.ApplyDate,
      issued: rec.IssueDate,
      finaled: rec.FinalDate,
      completed: rec.CompleteDate,
      closed: rec.ClosedDate,
      fee: null,
      contractor: null,
      owner_builder: null,
      parcel: t(rec.MainParcel),
      address: line === t(rec.AddressDisplay) && !t(a.AddressLine1) ? { line } : { line, unit: t(a.UnitOrSuite), city: t(a.City), state: t(a.StateName), zip: t(a.PostalCode) },
    };
    // a tenant that fills parcel, contractor, fee or owner-builder in another column names it in CONFIG.fields
    if (CONFIG.fields) {
      const o = tableNormalize(rec, CONFIG);
      for (const k of ["parcel", "contractor", "fee", "owner_builder"]) if (CONFIG.fields[k] != null && o[k] != null) norm[k] = o[k];
    }
    return norm;
  },
};
