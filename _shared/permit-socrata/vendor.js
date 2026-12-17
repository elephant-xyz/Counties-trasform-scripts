// ---- Socrata dataset reader (_shared/permit-socrata/vendor.js), for county-scripts permit/socrata.js captures:
// input.json is the dataset's `/resource/<id>.json?$where=<idField>='<permit>'` answer, every column of every row.
const VENDOR = {
  name: "socrata",
  rows(text) {
    const j = JSON.parse(text);
    if (!Array.isArray(j)) throw new Error("answer is not a row array: " + text.slice(0, 160));
    return j;
  },
  normalize: (rec, CONFIG) => tableNormalize(rec, CONFIG),
};
