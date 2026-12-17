// ---- Shared ArcGIS parcel-layer engine (_shared/arcgis-parcel/engine.js). Generated into each county's
// data_extractor.js by _shared/arcgis-parcel/build.mjs; edit only the shared copy.
//
// Input (elephant-cli prepare, one GET per parcel): the layer's `query?f=json` answer for the parcel, saved as
// <parcel_id>.json, plus the Seed files parcel.json and unnormalized_address.json / address.json.
// Output: complete lexicon records (every non-deprecated property of each class written: the value when the
// source states it, otherwise null where the lexicon allows null) for property, lot, tax, sales_history, deed,
// person / company owners with their mailing address, a structured site address and its geometry. The full
// source answer travels with the group through `--embed-captures` (source_http_request_has_source_document).
const fs = require("fs");
const path = require("path");

function arcgisParcel(CONFIG, SKELETONS, parseAddress) {
  const F = CONFIG.fields || {};
  const out = (name, obj) => fs.writeFileSync(path.join("data", name + ".json"), JSON.stringify(obj));
  const rel = (name, from, to) => out(name, { from: { "/": "./" + from + ".json" }, to: { "/": "./" + to + ".json" } });
  fs.mkdirSync("data", { recursive: true });

  // whole record: every non-deprecated property of the class; unknown -> null when the lexicon allows null
  const whole = (cls, values) => {
    const spec = SKELETONS[cls];
    if (!spec) throw new Error("no skeleton for " + cls);
    const o = {};
    for (const k of Object.keys(spec).sort()) {
      const v = values[k];
      if (v !== undefined && v !== null && v !== "") o[k] = v;
      else if (spec[k]) o[k] = null;
    }
    for (const k of Object.keys(values)) if (!(k in spec) && values[k] != null) throw new Error(`${cls}.${k} is not a lexicon property`);
    return o;
  };

  const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
  const parcel = fs.existsSync("parcel.json") ? readJson("parcel.json") : {};
  const seedId = String(parcel.parcel_identifier || "").trim();
  if (!seedId) throw new Error("parcel.json has no parcel_identifier");
  const seedFiles = new Set(["parcel.json", "address.json", "unnormalized_address.json", "property_seed.json", "source_http_request.json", "address_has_parcel.json"]);
  const norm = (s) => String(s == null ? "" : s).replace(/[\s\-.]/g, "").toUpperCase();
  let answer = null;
  for (const f of fs.readdirSync(".").filter((f) => f.endsWith(".json") && !seedFiles.has(f) && !/^bafkrei/.test(f))) {
    try {
      const j = readJson(f);
      if (j && Array.isArray(j.features)) { answer = j; break; }
      // a one-request multi-request flow (counties the CLI would otherwise route elsewhere): {key: {response}}
      const v = j && typeof j === "object" ? Object.values(j).find((x) => x && x.response && Array.isArray(x.response.features)) : null;
      if (v) { answer = v.response; break; }
    } catch (_) {}
  }
  if (!answer) throw new Error("no ArcGIS query answer among the prepared files");
  if (answer.error) throw new Error("source answered an error: " + JSON.stringify(answer.error).slice(0, 200));
  const feats = answer.features.map((f) => f.attributes || {});
  const idField = CONFIG.idField;
  const hit = feats.filter((a) => norm(a[idField]) === norm(seedId));
  if (hit.length === 0) throw new Error(`answer has no feature with ${idField} = ${seedId} (${feats.length} features)`);
  const A = hit[0];
  const types = {};
  for (const f of answer.fields || []) types[f.name] = f.type;

  // ---- value helpers
  const raw = (name) => {
    if (!(name in A)) return null;
    const v = A[name];
    if (v == null) return null;
    if (typeof v === "string") {
      const t = v.replace(/\s+/g, " ").trim();
      return t === "" || /^(N\/A|NULL|NONE|-+|\.|0000-00-00)$/i.test(t) ? null : t;
    }
    return v;
  };
  const list = (role) => { const r = F[role]; return r == null ? [] : Array.isArray(r) ? r : [r]; };
  const first = (role) => { for (const n of list(role)) { const v = raw(n); if (v != null) return { name: n, v }; } return null; };
  const str = (role) => { const h = first(role); return h ? String(h.v) : null; };
  const joined = (role) => { const p = list(role).map(raw).filter((v) => v != null).map(String); return p.length ? p.join(" ").replace(/\s+/g, " ").trim() : null; };
  const num = (role) => {
    const h = first(role);
    if (!h) return null;
    const n = typeof h.v === "number" ? h.v : Number(String(h.v).replace(/[$,\s]/g, ""));
    return Number.isFinite(n) ? n : null;
  };
  const money = (role) => { const n = num(role); return n == null || n < 0 ? null : Math.round(n * 100) / 100; };
  const pos = (role) => { const n = money(role); return n == null || n === 0 ? null : n; };
  const year = (role) => {
    const h = first(role);
    if (!h) return null;
    const y = typeof h.v === "number" && types[h.name] === "esriFieldTypeDate" ? new Date(h.v).getUTCFullYear() : Number(String(h.v).trim().slice(0, 4));
    return Number.isInteger(y) && y >= 1700 && y <= new Date().getUTCFullYear() + 1 ? y : null;
  };
  const date = (role) => {
    const h = first(role);
    if (!h) return null;
    let d = null;
    if (typeof h.v === "number") {
      if (types[h.name] === "esriFieldTypeDate" || h.v > 1e11 || h.v < -1e9) d = new Date(h.v);
      else if (/^\d{8}$/.test(String(h.v))) { const s = String(h.v); d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8))); }
    } else {
      const s = String(h.v).trim();
      let m;
      if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
      else if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) d = new Date(Date.UTC(+m[3], +m[1] - 1, +m[2]));
      else if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
      else if ((m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/))) d = new Date(`${m[2]} ${m[1]}, ${m[3].length === 2 ? (+m[3] > 30 ? "19" : "20") + m[3] : m[3]} UTC`);
    }
    if (!d || isNaN(d.getTime())) return null;
    const y = d.getUTCFullYear();
    if (y < 1800 || d.getTime() > Date.now() + 86400000) return null;
    return d.toISOString().slice(0, 10);
  };

  // ---- classification of the source's land-use text (kept raw in the embedded capture)
  const useText = [joined("use_desc"), str("use_code"), str("class")].filter(Boolean).join(" ").toUpperCase();
  const map = CONFIG.useCodes && str("use_code") != null ? CONFIG.useCodes[String(str("use_code")).trim()] : null;
  const yb = year("year_built");
  const bldg = num("building_value");
  const improved = (yb != null) || (bldg != null && bldg > 0) || (num("living_area") || 0) > 0;
  const has = (re) => re.test(useText);
  let usage = null, form = null, ptype = null, estate = null;
  if (map) ({ property_usage_type: usage = null, structure_form: form = null, property_type: ptype = null, ownership_estate_type: estate = null } = map);
  else if (useText) {
    if (has(/CONDO/)) { estate = "Condominium"; form = "ApartmentUnit"; ptype = "Unit"; usage = "Residential"; }
    else if (has(/MOBILE|MANUF/)) { form = "ManufacturedHomeOnLand"; ptype = "ManufacturedHome"; usage = "Residential"; }
    else if (has(/TOWN ?HOUSE|ROW ?HOUSE/)) { form = "TownhouseRowhouse"; usage = "Residential"; }
    else if (has(/DUPLEX|TWO FAMILY|2 FAMILY/)) { form = "Duplex"; usage = "Residential"; }
    else if (has(/TRIPLEX|THREE FAMILY|3 FAMILY/)) { form = "Triplex"; usage = "Residential"; }
    else if (has(/FOURPLEX|QUADPLEX|FOUR FAMILY|4 FAMILY/)) { form = "Quadplex"; usage = "Residential"; }
    else if (has(/APART|MULTI/)) { form = "MultiFamily5Plus"; usage = "Residential"; }
    else if (has(/SINGLE|SFR|ONE FAMILY|1 FAMILY|DWELLING|RESID|HOUSE/)) { if (improved) form = "SingleFamilyDetached"; usage = "Residential"; }
    else if (has(/CHURCH|RELIG/)) usage = "Church";
    else if (has(/SCHOOL/)) usage = "PublicSchool";
    else if (has(/GOLF/)) usage = "GolfCourse";
    else if (has(/HOTEL|MOTEL/)) usage = "Hotel";
    else if (has(/OFFICE/)) usage = "OfficeBuilding";
    else if (has(/RESTAURANT/)) usage = "Restaurant";
    else if (has(/WAREHOUSE|STORAGE/)) usage = "Warehouse";
    else if (has(/RETAIL|STORE|SHOP/)) usage = "RetailStore";
    else if (has(/INDUST|MANUFACT/)) usage = "Industrial";
    else if (has(/COMMERC|BUSINESS/)) usage = "Commercial";
    else if (has(/AGRIC|FARM|CROP|PASTURE|TIMBER|FOREST|RANCH/)) usage = "Agricultural";
    else if (has(/GOVERN|PUBLIC|MUNICIPAL|COUNTY|STATE OF|FEDERAL|EXEMPT/)) usage = "GovernmentProperty";
    else if (has(/UTILIT/)) usage = "Utility";
    else if (has(/RAILROAD/)) usage = "Railroad";
    else if (has(/CEMETER/)) usage = "MortuaryCemetery";
  }
  if (!ptype) ptype = improved ? "Building" : "LandParcel";
  const buildStatus = has(/VACANT/) ? "VacantLand" : improved ? "Improved" : null;
  if (buildStatus === "VacantLand" && form) form = null;

  const unitsN = num("units");
  out("property", whole("property", {
    parcel_identifier: seedId,
    property_legal_description_text: joined("legal"),
    property_type: ptype,
    property_usage_type: usage,
    structure_form: form,
    ownership_estate_type: estate,
    build_status: buildStatus,
    subdivision: joined("subdivision"),
    zoning: str("zoning"),
    property_structure_built_year: yb,
    property_effective_built_year: year("effective_year"),
    number_of_units: unitsN != null && Number.isInteger(unitsN) && unitsN > 0 ? unitsN : null,
  }));

  // ---- lot
  let acres = num("acres");
  let sqft = num("lot_sqft");
  if (acres != null && acres <= 0) acres = null;
  if (sqft != null && sqft <= 0) sqft = null;
  if (acres == null && sqft != null) acres = Math.round((sqft / 43560) * 10000) / 10000;
  if (sqft == null && acres != null) sqft = Math.round(acres * 43560);
  if (acres != null || sqft != null) {
    out("lot", whole("lot", {
      lot_size_acre: acres,
      lot_area_sqft: sqft != null && sqft >= 1 ? Math.round(sqft) : null,
      lot_type: acres == null ? null : acres > 0.25 ? "GreaterThanOneQuarterAcre" : "LessThanOrEqualToOneQuarterAcre",
    }));
    rel("relationship_property_has_lot", "property", "lot");
  }

  // ---- tax (one assessment year, as the layer states it)
  const tax = {
    property_land_amount: money("land_value"),
    property_building_amount: money("building_value"),
    property_market_value_amount: money("market_value"),
    property_assessed_value_amount: money("assessed_value"),
    property_taxable_value_amount: money("taxable_value"),
    property_exemption_amount: money("exemption_value"),
    agricultural_valuation_amount: money("ag_value"),
    yearly_tax_amount: money("tax_amount"),
  };
  const ty = year("tax_year") || (CONFIG.taxYear || null);
  if (Object.values(tax).some((v) => v != null) && ty) {
    tax.tax_year = ty;
    if (tax.yearly_tax_amount != null) tax.monthly_tax_amount = Math.round((tax.yearly_tax_amount / 12) * 100) / 100;
    out("tax_" + ty, whole("tax", tax));
    rel("relationship_property_has_tax_" + ty, "property", "tax_" + ty);
  }

  // ---- owners
  const COMPANY = /\b(LLC|L L C|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|LP|LLP|PLLC|PC|PA|TRUST|TRUSTEES?|TR|TRS|ESTATE|EST|BANK|ASSOC|ASSOCIATION|ASSN|CHURCH|MINISTR(Y|IES)|CITY|COUNTY|STATE|TOWN|VILLAGE|BOROUGH|TOWNSHIP|DISTRICT|AUTHORITY|DEPT|DEPARTMENT|UNIVERSITY|COLLEGE|SCHOOL|HOSPITAL|PARTNERS(HIP)?|HOLDINGS?|PROPERTIES|INVESTMENTS?|GROUP|FUND|FOUNDATION|SOCIETY|CLUB|HOA|CONDOMINIUM|HOMEOWNERS|COOPERATIVE|FEDERAL|NATIONAL|UNITED STATES|USA|AUTHORITY|COMMISSION|BOARD|CTR|CENTER|REALTY|ENTERPRISES?|VENTURES?|DEVELOPMENT|MANAGEMENT|SERVICES|SYSTEMS|LAND|FARMS?|RANCH|HOUSING|APARTMENTS?|RENTALS?|CAPITAL|HOMES|BUILDERS|CONSTRUCTION|MORTGAGE|LENDING|FINANCIAL|INSURANCE|RAILROAD|RAILWAY|UTILIT(Y|IES)|ELECTRIC|POWER|WATER|GAS|TELEPHONE|COMMUNICATIONS)\b/;
  const cap = (s) => s.toLowerCase().replace(/(^|[ \-',.])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  const NAME = /^[A-Z][a-z]*([ \-',.][A-Za-z][a-z]*)*$/;
  const SUFFIX = { JR: "Jr.", SR: "Sr.", II: "II", III: "III", IV: "IV" };
  const ownerOrder = CONFIG.ownerNameOrder || "last-first";
  const ownerTexts = list("owner").map(raw).filter((v) => v != null).map((v) => String(v).toUpperCase().replace(/\s+/g, " ").trim());
  const people = [], companies = [];
  const seen = new Set();
  const clean = (tokens) => {
    tokens = tokens.filter((t) => t && !/^(ETAL|ET|AL|UX|ETUX|VIR|H\/W|W\/H|JTWROS|JT|TEN|COM|TIC|LE|L\/E|REM|REMAINDER|LIFE|EST|MRS?|MS|DR)\.?$/.test(t));
    let suffix = null;
    tokens = tokens.filter((t) => { const s = SUFFIX[t.replace(/\./g, "")]; if (s && !suffix) { suffix = s; return false; } return true; });
    return { tokens: tokens.map((t) => t.replace(/[^A-Z\-']/g, "")).filter((t) => t.length > 0), suffix };
  };
  const addPerson = (last, firstN, middle, suffix) => {
    if (!last || !firstN) return false;
    const p = { first_name: cap(firstN), last_name: cap(last), middle_name: middle ? cap(middle) : null, suffix_name: suffix || null };
    if (!NAME.test(p.first_name) || !NAME.test(p.last_name) || (p.middle_name && !/^[A-Z][a-zA-Z\s\-',.]*$/.test(p.middle_name))) return false;
    const k = JSON.stringify(p);
    if (!seen.has(k)) { seen.add(k); people.push(p); }
    return true;
  };
  for (const text of ownerTexts) {
    if (COMPANY.test(text)) {
      const name = text.replace(/\s+/g, " ").trim();
      if (!seen.has("c:" + name)) { seen.add("c:" + name); companies.push(name); }
      continue;
    }
    // last-first: "SMITH JOHN A & MARY B" -> John A Smith, Mary B Smith; "SMITH JOHN & JONES MARY" -> two last names
    const parts = text.split(/\s*(?:&|\bAND\b|;|\/)\s*/).filter(Boolean);
    let lastName = null;
    parts.forEach((part, i) => {
      const { tokens, suffix } = clean(part.replace(/,/g, " ").split(/\s+/));
      let ok = false;
      if (ownerOrder === "first-last") ok = tokens.length >= 2 && addPerson(tokens[tokens.length - 1], tokens[0], tokens.slice(1, -1).join(" ") || null, suffix);
      else if (i > 0 && lastName && tokens.length <= 2) ok = addPerson(lastName, tokens[0], tokens[1] || null, suffix);
      else if (tokens.length >= 2) { ok = addPerson(tokens[0], tokens[1], tokens.slice(2).join(" ") || null, suffix); if (ok && i === 0) lastName = tokens[0]; }
      if (!ok) console.error("owner name not parsed as a person, not written: " + part);
    });
  }

  // owner mailing address, as the source prints it (unnormalized form)
  const mailText = (() => {
    const street = joined("mail_street");
    if (!street) return null;
    const city = str("mail_city"), st = str("mail_state"), zip = str("mail_zip");
    const tail = [city, [st, zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    return (tail ? `${street}, ${tail}` : street).replace(/\s+/g, " ").trim();
  })();
  const saleDate = date("sale_date");
  const writeOwners = people.length + companies.length > 0 && (saleDate || mailText);
  if (writeOwners) {
    people.forEach((p, i) => out(`person_${i + 1}`, whole("person", p)));
    companies.forEach((c, i) => out(`company_${i + 1}`, whole("company", { name: c })));
  } else if (people.length + companies.length) console.error("owners not written: no sale and no mailing address to link them to");
  if (writeOwners && mailText) {
    out("mailing_address", { unnormalized_address: mailText });
    people.forEach((_, i) => rel(`relationship_person_has_mailing_address_${i + 1}`, `person_${i + 1}`, "mailing_address"));
    companies.forEach((_, i) => rel(`relationship_company_has_mailing_address_${i + 1}`, `company_${i + 1}`, "mailing_address"));
  }

  // ---- last sale and its deed; the current owners are this sale's buyers
  if (saleDate) {
    const price = pos("sale_price");
    out("sales_history_1", whole("sales_history", { ownership_transfer_date: saleDate, purchase_price_amount: price }));
    rel("relationship_property_has_sales_history_1", "property", "sales_history_1");
    if (writeOwners) {
      people.forEach((_, i) => rel(`relationship_sales_history_has_person_${i + 1}`, "sales_history_1", `person_${i + 1}`));
      companies.forEach((_, i) => rel(`relationship_sales_history_has_company_${i + 1}`, "sales_history_1", `company_${i + 1}`));
    }
    const book = str("deed_book"), page = str("deed_page"), inst = str("instrument");
    if (book || page || inst) {
      out("deed_1", whole("deed", { book: book || undefined, page: page || undefined, instrument_number: inst || undefined }));
      rel("relationship_sales_history_has_deed_1", "sales_history_1", "deed_1");
    }
  }

  // ---- structured site address (the Seed's address stays exactly as published)
  const readMaybe = (f) => (fs.existsSync(f) ? readJson(f) : null);
  const ua = readMaybe("unnormalized_address.json") || {};
  const seedAddr = readMaybe("address.json") || {};
  const seedText = String(ua.full_address || seedAddr.unnormalized_address || "").trim();
  const parsed = seedText && parseAddress ? parseAddress(seedText) : { status: "NO_ADDRESS_TEXT" };
  if (parsed.status === "parsed") {
    out("address_1", {
      ...parsed.fields,
      county_name: CONFIG.countyName,
      country_code: "US",
      route_number: null,
      township: null,
      range: null,
      section: null,
      block: null,
    });
    rel("relationship_property_has_address", "property", "address_1");
    const lat = num("latitude"), lon = num("longitude");
    if (lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && lat !== 0) {
      out("geometry_1", whole("geometry", { latitude: lat, longitude: lon }));
      rel("relationship_address_has_geometry", "address_1", "geometry_1");
    }
  } else console.error("site address not linked: " + parsed.status);
}

module.exports = { arcgisParcel };
