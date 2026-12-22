// ---- ArcGIS permit layer reader (_shared/permit-arcgis/vendor.js), for county-scripts permit/arcgis.js captures:
// input.json is the layer's `query?where=<idField>='<permit>'&outFields=*&f=json` answer, every feature, every field.
const VENDOR = {
  name: "arcgis",
  rows(text) {
    const j = JSON.parse(text);
    if (j.error) throw new Error("layer answered an error: " + JSON.stringify(j.error).slice(0, 200));
    if (!Array.isArray(j.features)) throw new Error("answer has no features");
    return j.features.map((f) => f.attributes || {});
  },
  normalize: (rec, CONFIG) => tableNormalize(rec, CONFIG),
};
