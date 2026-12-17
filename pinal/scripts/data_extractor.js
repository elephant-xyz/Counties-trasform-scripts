// Pinal County, AZ: County data group from the Assessor's parcel details page
// (https://app1.pinal.gov/Search/Parcel-Details.aspx?parcel_ID=<id>), captured as input.html.
// Minimal: maps only what the page states into property and lot. The Seed files (parcel.json,
// address.json) stay as published. The page prints the situs as one line with no separator
// between street and city, so no structured site address is linked (property_has_address omitted).
const fs = require("fs");
const path = require("path");
const cheerio = require("cheerio");

const html = fs.readFileSync("input.html", "utf8");
const $ = cheerio.load(html, { xml: { xmlMode: false, decodeEntities: true } });
const parcel = JSON.parse(fs.readFileSync("parcel.json", "utf8"));

const text = (id) => {
  const v = $("#" + id).first().text().replace(/\s+/g, " ").trim();
  return v && !/^(N\/A|Not Given|-)$/i.test(v) ? v : null;
};
const write = (name, obj) => fs.writeFileSync(path.join("data", name + ".json"), JSON.stringify(obj));
fs.mkdirSync("data", { recursive: true });

const id = String(parcel.parcel_identifier || parcel.request_identifier || "").trim();
const shown = (text("lblParcelNum") || "").replace(/-/g, "");
if (!id || shown !== id) throw new Error(`page shows parcel ${shown || "none"}, seed is ${id || "none"}`);

// IMPROVEMENTS table: IMP | ITEM | CONST YEAR | GRND FLR PERIM | STORIES | TOTAL SQ. FT.
const improvements = [];
$("table").each((_, t) => {
  const head = $(t).find("tr").first().text().replace(/\s+/g, " ").toUpperCase();
  if (!head.includes("CONST YEAR") || !head.includes("TOTAL SQ")) return;
  $(t).find("tr").slice(1).each((__, tr) => {
    const c = $(tr).find("td").map((___, td) => $(td).text().replace(/\s+/g, " ").trim()).get();
    if (c.length >= 6 && /^\d+$/.test(c[0])) improvements.push({ item: c[1], year: Number(c[2]) || null });
  });
});

const legal = text("lblPropDesc");
if (!legal) throw new Error("page has no property description");
const years = improvements.map((i) => i.year).filter((y) => y && y >= 1000 && y <= 9999);
write("property", {
  parcel_identifier: id,
  property_legal_description_text: legal,
  property_type: improvements.length ? "Building" : "LandParcel",
  subdivision: text("lblSubdivision"),
  property_structure_built_year: years.length ? Math.min(...years) : null,
});

const size = Number((text("lblParcelSize") || "").replace(/,/g, ""));
const acres = text("lblSizeIndicator") === "Acres" && size > 0 ? size : null;
const sqft = acres ? Math.round(acres * 43560) : null;
write("lot", {
  lot_type: acres == null ? null : acres > 0.25 ? "GreaterThanOneQuarterAcre" : "LessThanOrEqualToOneQuarterAcre",
  lot_length_feet: null,
  lot_width_feet: null,
  lot_area_sqft: sqft && sqft >= 1 ? sqft : null,
  lot_size_acre: acres,
  landscaping_features: null,
  view: null,
  fencing_type: null,
  fence_height: null,
  fence_length: null,
  driveway_material: null,
  driveway_condition: null,
  lot_condition_issues: null,
});
write("relationship_property_has_lot", { from: { "/": "./property.json" }, to: { "/": "./lot.json" } });
