// ---- GovWell public dashboard record reader (_shared/permit-govwell/vendor.js), for county-scripts GovWell permit
// scripts (lane P3d, e.g. utah-ut/permit/utah-ut-payson-govwell.js): input.json is the answer of the anonymous GraphQL
// query getRecordOnViewDashboardView(recordUuid) (POST https://app.govwell.com/api/graphql) for one record of a city's
// published public dashboard: displayIdentifier (the permit number), recordTemplate.name (the permit type),
// submittedAt / issuedAt (ISO date-times, read as the city's local day with CONFIG.utcOffsetHours), addressDisplay
// ("16 W 1400 S, PAYSON, UT 84651"), the parcel (mainBackwardsCompatibleLocationInformation.parcelDisplayName, else its
// "Parcel ID" field; or the location field CONFIG.parcelField names), and the public form fields: a description or scope of work, a contractor or company name, and
// the owner-builder question ("Will the work be performed by the property owner ...?" Yes/No). The record carries no
// status text; the status comes from the dates. Plain JSON reading, so the handler needs no library.
const VENDOR = {
  name: "govwell",
  rows(text) {
    const j = JSON.parse(text);
    if (j.errors && j.errors.length) throw new Error("answer has errors: " + String(j.errors[0] && j.errors[0].message).slice(0, 200));
    const r = j.data && j.data.getRecordOnViewDashboardView;
    if (!r || !r.displayIdentifier) throw new Error("answer has no public record");
    return [r];
  },
  normalize(r, CONFIG) {
    const t = (v) => cleanText(v);
    const off = Number((CONFIG && CONFIG.utcOffsetHours) || 0);
    const day = (v) => {
      const ms = Date.parse(String(v == null ? "" : v));
      return Number.isNaN(ms) ? null : new Date(ms + off * 3600000).toISOString().slice(0, 10);
    };
    const fields = [];
    const groups = (r.currentFormFieldGroupVersion && r.currentFormFieldGroupVersion.fieldGroups) || [];
    for (const g of groups) for (const f of g.publicFields || []) fields.push(f);
    const fieldText = (f) => t(f.str) || t((f.strs || []).filter(Boolean).join(", ")) || (f.num != null ? t(String(f.num)) : null);
    const byLabel = (re) => {
      for (const f of fields) if (re.test(String(f.label || "")) && fieldText(f)) return fieldText(f);
      return null;
    };
    const loc = r.mainBackwardsCompatibleLocationInformation || {};
    const locField = (key) => {
      for (const f of loc.fields || []) if (String(f.key || "").toLowerCase() === key) return t(f.value);
      return null;
    };
    // CONFIG.parcelField names the location field that prints the county's own parcel id when the dashboard's parcel
    // display name is in another format (Williamson TN: "LRSN"; Camden GA: "Name"); else the parcel display name.
    // The value is kept as printed (only trimmed): some county ids carry inner runs of spaces ("065D   035").
    const rawField = (key) => {
      for (const f of loc.fields || []) if (String(f.key || "").toLowerCase() === key && f.value != null && String(f.value).trim()) return String(f.value).trim();
      return null;
    };
    const parcel = CONFIG && CONFIG.parcelField ? rawField(String(CONFIG.parcelField).toLowerCase()) : t(loc.parcelDisplayName) || locField("parcel id");
    const full = t(r.addressDisplay) || t(loc.address && loc.address.str) || locField("site address");
    let address = null;
    if (full) {
      const m = /^(.*?),\s*([^,]+?),\s*([A-Z]{2})\s*(\d{5})?(?:-\d{4})?$/i.exec(full);
      address = m ? { line: t(m[1]), city: t(m[2]), state: t(m[3]), zip: t(m[4]) } : { line: full.split(",")[0].trim(), city: null, state: (CONFIG && CONFIG.state) || null, zip: null };
    }
    const ob = byLabel(/performed by the (property )?owner|owner[- ]builder/i);
    const tmpl = r.recordTemplate || {};
    return {
      permit_number: t(r.displayIdentifier),
      types: [t(tmpl.name)].filter(Boolean),
      actions: [t(tmpl.name)].filter(Boolean),
      descriptions: [byLabel(/description|scope of work|work to be (done|performed)|project summary/i)].filter(Boolean),
      status: null,
      applied: day(r.submittedAt) || day(r.createdAt),
      issued: day(r.issuedAt),
      finaled: null,
      completed: null,
      closed: null,
      fee: null,
      contractor: byLabel(/contractor('s)? (company )?name|company name|name of contractor/i),
      owner_builder: ob == null ? null : /^y(es)?$/i.test(ob) ? true : /^no?$/i.test(ob) ? false : null,
      parcel,
      address,
    };
  },
};
