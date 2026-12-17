// ---- PermitEyes public view reader (_shared/permit-permiteyes/vendor.js), for county-scripts permit/permiteyes.js
// captures: input.json is the town's DataTables answer to a search on the permit number ({ data: [[cell, ...], ...] },
// cells as HTML). Each town orders its columns its own way, so the source config names them: `columns` (the town's
// own table headers, read from its publicview.php) and `city` (the town). Read by header: Permit Number, Appl. Date,
// Issue Date, Site Address (or Street No. + Street Name, Unit No.), Parcel No. / Parcel Id / MapBlockLot, Brief
// Description / Description of Work, Appl. Type (+ Building Category), Appl. Status, Contractor Name. Applicant, Owner
// and Estimated Cost have no lexicon home here: they travel in the embedded answer.
// The search can match more than one permit (it is a text search); the request is a form body, which the shared
// requestedId does not read, so rows() keeps only rows whose Permit Number equals the searched text when it can.
const peCell = (html) => cleanText(String(html == null ? "" : html).replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
  .replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
const VENDOR = {
  name: "permiteyes",
  rows(text, C) {
    const H = (C || CONFIG).columns;
    if (!Array.isArray(H)) throw new Error("source config names no columns");
    const j = JSON.parse(text);
    const rows = (j && (j.data || j.aaData)) || [];
    if (!Array.isArray(rows)) throw new Error("answer has no data rows");
    return rows.map((r) => {
      const o = {};
      H.forEach((h, i) => { if (h && !(h in o)) o[h] = peCell(r[i]); });
      return o;
    });
  },
  normalize(o, C) {
    const get = (re) => { const k = Object.keys(o).find((h) => re.test(h)); return k ? o[k] : null; };
    const street = [get(/^Street No\.?$/i), get(/^Street Name$/i)].filter(Boolean).join(" ");
    const line = get(/^Site Add(ress|\.)?$/i) || street || null;
    return {
      permit_number: get(/^Permit (Number|No\.?|#)$/i),
      types: [get(/^Appl(ication)?\.? Type$/i), get(/^Building Category$/i), get(/^Permit Type$/i)].filter(Boolean),
      actions: [get(/^Work Type$/i)].filter(Boolean),
      descriptions: [get(/Description/i)].filter(Boolean),
      status: get(/^(Appl(ication)?\.? )?Status$/i),
      applied: get(/^Appl(ication)?\.? Date$/i),
      issued: get(/^Issue(d)? Date$/i),
      finaled: null, completed: null, closed: null, fee: null,
      contractor: get(/^Contractor( Name)?$/i),
      owner_builder: null,
      // sourceParcel: false when the town's map-lot is not the county parcel id (then the pipeline's parcelLookup links by address)
      parcel: (C || CONFIG).sourceParcel === false ? null : get(/^(Parcel (No\.?|Id|Number)|MapBlockLot|Map\/?Lot)$/i),
      address: line ? { line: line.toUpperCase(), unit: get(/^Unit No\.?$/i), city: (C || CONFIG).city || null, state: (C || CONFIG).state, zip: null } : null,
    };
  },
};
