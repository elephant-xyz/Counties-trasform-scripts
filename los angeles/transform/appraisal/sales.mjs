// LA County Assessor ownership history -> lexicon sales_history + deed. Public records without names.
export const HISTORY_URL = "https://portal.assessor.lacounty.gov/api/parcel_ownershiphistory";
const s = (v) => String(v ?? "").trim();
// Roll maintenance on an earlier event, not a transfer of its own.
const ADMIN = /^(Correction to|Restore Prior Owner|Parcel Change|Portion Added|Duplicate)/i;

function isoDate(text, last) {
  const m = s(text).match(/^(\d{2})\/(\d{2})\/(\d{4})$/); if (!m) return null;
  const iso = `${m[3]}-${m[1]}-${m[2]}`; const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso && iso <= last && iso >= "1850-01-01" ? iso : null;
}

/** Rows -> transfers. `last` is the day the source was read: nothing may be dated after it. */
export function transfers(rows, last) {
  const out = new Map(); const skipped = {};
  const skip = (why) => { skipped[why] = (skipped[why] ?? 0) + 1; };
  for (const r of rows ?? []) {
    const date = isoDate(r.RecordingDate, last); if (!date) { skip("no valid date"); continue; }
    const type = s(r.DocumentTypeDesc); if (ADMIN.test(type)) { skip("office correction"); continue; }
    const doc = /[1-9]/.test(s(r.DocumentNumber)) ? s(r.DocumentNumber) : null;
    const amount = /^\d+$/.test(s(r.DTTSalePrice)) ? Number(s(r.DTTSalePrice)) : 0; // 0, 1 and 9 are placeholders
    if (!doc && amount < 100) { skip("no document and no price"); continue; }
    // The price of this one property only: one parcel, the whole interest, loans included.
    const price = amount >= 100 && Number(s(r.NumberOfParcels)) === 1 && s(r.PercentInterest) === "00%-0" && !/^Less Liens/i.test(type) ? amount : null;
    const reason = s(r.DocumentReasonCodeDesc);
    const saleType = /^Trustee Sale/i.test(reason) && /^Foreclosure/i.test(type) ? "TrusteeNonJudicialForeclosureSale" : /^Probate Transfer/i.test(type) && price ? "ProbateSale" : null;
    const key = `${date}|${doc ?? "price:" + amount}`; const had = out.get(key);
    if (had) { skip("repeat of the same document"); had.price ??= price; had.saleType ??= saleType; continue; }
    out.set(key, { date, doc, price, saleType });
  }
  return { list: [...out.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)), skipped };
}

/** Adds sale files and County relationships to a transformParcel() result. */
export function addSales({ files, relationships, ain, rows, readOn }) {
  const { list, skipped } = transfers(rows, readOn);
  const base = { source_http_request: { method: "GET", url: HISTORY_URL, multiValueQueryString: { ain: [ain] } }, request_identifier: ain };
  const link = (f) => ({ "/": `./${f}` }); const sales = [], deeds = [];
  list.forEach((t, i) => {
    const n = i + 1, sale = `sales_history_${n}.json`;
    files[sale] = { ...base, ownership_transfer_date: t.date, ...(t.price ? { purchase_price_amount: t.price } : {}), ...(t.saleType ? { sale_type: t.saleType } : {}) };
    const a = `relationship_property_has_sales_history_${n}.json`; files[a] = { from: link("property.json"), to: link(sale) }; sales.push(link(a));
    if (t.doc) {
      const deed = `deed_${n}.json`, b = `relationship_sales_history_${n}_has_deed.json`;
      files[deed] = { ...base, instrument_number: t.doc }; files[b] = { from: link(sale), to: link(deed) }; deeds.push(link(b));
    }
  });
  if (sales.length) relationships.property_has_sales_history = sales;
  if (deeds.length) relationships.sales_history_has_deed = deeds;
  return { count: list.length, skipped };
}
