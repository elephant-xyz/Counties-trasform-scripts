// ---- Summit County OH Fiscal Office SC707_PERMIT reader (_shared/permit-summit-sc707/vendor.js), for county-scripts
// summit-oh/permit/summit-oh-county-fiscal-sc707-permit.js captures: document.csv is SC707_PERMIT.CSV, the only member of
// the Fiscal Office's SC707_PERMIT zip (the request recorded is the zip's GET). Columns: TAPE CREATE DATE, PARCEL (7-digit
// county parcel id), NUMBER (issuer's permit number), PERMDTE (permit date), WHY (reason), AMOUNT, FLAG, WEN. The config sets
// listSelect, so the handler keeps the row whose NUMBER captures.json names (the prepare script only lists numbers that
// are on exactly one row). Read: permit number, reason (WHY), permit date as issued, parcel. AMOUNT is a valuation, not a
// fee; the file prints no address.
const VENDOR = {
  name: "summit-sc707",
  rows(text) {
    const s = String(text);
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quoted) {
        if (c === '"' && s[i + 1] === '"') {
          cell += '"';
          i++;
        } else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ",") {
        row.push(cell);
        cell = "";
      } else if (c === "\n" || c === "\r") {
        if (c === "\r" && s[i + 1] === "\n") i++;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
      } else cell += c;
    }
    if (cell || row.length) rows.push([...row, cell]);
    const head = rows[0] || [];
    const at = (n) => head.indexOf(n);
    if (at("NUMBER") < 0 || at("PARCEL") < 0 || at("PERMDTE") < 0) throw new Error("not the SC707_PERMIT table");
    const out = [];
    for (const r of rows.slice(1)) {
      const number = (r[at("NUMBER")] || "").trim();
      if (!number) continue;
      out.push({ number, parcel: (r[at("PARCEL")] || "").trim(), date: (r[at("PERMDTE")] || "").slice(0, 10), why: (r[at("WHY")] || "").trim(), flag: (r[at("FLAG")] || "").trim() });
    }
    return out;
  },
  normalize(r) {
    const t = (v) => cleanText(v);
    return {
      permit_number: t(r.number),
      types: [t(r.why)].filter(Boolean),
      actions: [],
      descriptions: [],
      status: null,
      applied: null,
      issued: /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : null,
      finaled: null,
      completed: null,
      closed: null,
      fee: null,
      contractor: null,
      owner_builder: null,
      parcel: t(r.parcel),
      address: null,
    };
  },
};
