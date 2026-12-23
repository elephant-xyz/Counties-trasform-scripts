// ---- CARTO SQL API reader (_shared/permit-carto/vendor.js), for county-scripts permit/carto.js captures:
// input.json is the `api/v2/sql?q=select * ... where <idField> = '<permit>'` answer.
const VENDOR = {
  name: "carto",
  rows(text) {
    const j = JSON.parse(text);
    if (!Array.isArray(j.rows)) throw new Error("answer has no rows");
    return j.rows;
  },
  normalize: (rec, CONFIG) => tableNormalize(rec, CONFIG),
};
