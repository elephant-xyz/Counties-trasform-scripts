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
  // ids compare without spaces, dashes, dots or leading zeros (Socrata prints Norfolk's 04008701 as 4008701)
  const norm = (s) => String(s == null ? "" : s).replace(/[\s\-.]/g, "").toUpperCase().replace(/^0+(?=.)/, "");
  // any JSON answer as ArcGIS {features: [{attributes}]}: Socrata / JSON-API rows (a list of objects) and OData {value: [...]}
  const asFeatures = (j) => {
    const rows = Array.isArray(j) ? j : j && typeof j === "object" && !Array.isArray(j.features) && Array.isArray(j.value) ? j.value : null;
    return rows && rows.length && rows.every((r) => r && typeof r === "object" && !Array.isArray(r)) ? { features: rows.map((r) => ({ attributes: r })) } : j;
  };
  const htmlPairs = (html) => {
    const ent = { amp: "&", nbsp: " ", quot: '"', lt: "<", gt: ">", apos: "'", "#39": "'" };
    const text = String(html)
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, "")
      .replace(/<[^>]+>/g, "\u0001")
      .replace(/&(#?\w+);/g, (m, e) => (e in ent ? ent[e] : /^#\d+$/.test(e) ? String.fromCharCode(+e.slice(1)) : m));
    const t = text.split("\u0001").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
    const attrs = {};
    for (let i = 0; i + 1 < t.length; i++) {
      const label = t[i].replace(/\s*:\s*$/, "");
      if (label.length > 60 || label in attrs) continue;
      attrs[label] = t[i + 1];
      if (t[i + 2] != null) attrs[label + "#2"] = t[i + 2];
    }
    // header-row tables: "row:<header>" is the cell under it in the first data row ("row:CONST YEAR" -> "1979")
    const cellText = (c) => c.replace(/<[^>]+>/g, " ").replace(/&(#?\w+);/g, (m, e) => (e in ent ? ent[e] : /^#\d+$/.test(e) ? String.fromCharCode(+e.slice(1)) : m)).replace(/\s+/g, " ").trim();
    const clean = String(html).replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, "");
    for (const tb of clean.match(/<table\b[\s\S]*?<\/table>/gi) || []) {
      const rows = (tb.match(/<tr\b[\s\S]*?<\/tr>/gi) || []).map((r) => (r.match(/<t[hd]\b[\s\S]*?<\/t[hd]>/gi) || []).map(cellText));
      for (let i = 0; i + 1 < rows.length; i++) {
        const h = rows[i];
        // a second header row of another width may sit between the header and its data row (Tulsa improvements)
        const d = [rows[i + 1], rows[i + 2]].find((r) => r && r.length === h.length);
        if (!d || h.length < 2 || h.some((x) => !x || /^[\d$.,\/-]+$/.test(x))) continue;
        if (d.every((x, k) => x === h[k])) continue;
        h.forEach((x, k) => { const key = "row:" + x.replace(/\s*:\s*$/, ""); if (!(key in attrs) && d[k]) attrs[key] = d[k]; });
        break;
      }
    }
    return attrs;
  };
  let answer = null;
  // .html too: the node saves a county.js 'page' answer as input.html even when the source answers JSON (Socrata)
  for (const f of fs.readdirSync(".").filter((f) => /\.(json|html?)$/.test(f) && !seedFiles.has(f) && !/^bafkrei/.test(f))) {
    try {
      const j = asFeatures(readJson(f));
      if (j && Array.isArray(j.features)) { answer = j; break; }
      // a one-request multi-request flow (counties the CLI would otherwise route elsewhere): {key: {response}}
      const v = j && typeof j === "object" ? Object.values(j).find((x) => x && x.response && Array.isArray(asFeatures(x.response).features)) : null;
      if (v) { answer = asFeatures(v.response); break; }
    } catch (_) {}
  }
  // An HTML record page (county.js kind 'page'): its text as "label | value" pairs, one feature whose attributes map
  // each label to the text after it ("PRIMARY OWNER" -> "WEST DORLENE L"); "<label>#2" is the text after that, for a
  // value printed on two lines. The first occurrence of a label wins. Config fields name labels.
  if (!answer) {
    for (const f of fs.readdirSync(".").filter((f) => /\.html?$/.test(f) && !seedFiles.has(f))) {
      const attrs = htmlPairs(fs.readFileSync(f, "utf8"));
      if (Object.keys(attrs).length) { answer = { features: [{ attributes: attrs }] }; break; }
    }
  }
  if (!answer) throw new Error("no ArcGIS, JSON-rows or HTML answer among the prepared files");
  if (answer.error) throw new Error("source answered an error: " + JSON.stringify(answer.error).slice(0, 200));
  const feats = answer.features.map((f) => f.attributes || {});
  const idField = CONFIG.idField;
  // idDigitsOnly: a page that prints the account without its letter prefix (Tulsa R83560841739150 as 83560-84-17-39150)
  const idKey = (v) => (CONFIG.idDigitsOnly ? String(v == null ? "" : v).replace(/\D/g, "").replace(/^0+(?=.)/, "") : norm(v));
  const hit = feats.filter((a) => idKey(a[idField]) === idKey(seedId));
  if (hit.length === 0) throw new Error(`answer has no feature with ${idField} = ${seedId} (${feats.length} features)`);
  // A parcel drawn as several polygons answers one feature per piece, and a piece can carry only the id and its shape
  // (Fayette GA 0403  034: OBJECTID 7 empty, OBJECTID 50 with owner and site address). Read the fullest piece; on a
  // tie the first, as before.
  const filled = (a) => Object.values(a).filter((v) => v != null && !(typeof v === "string" && v.trim() === "")).length;
  const A = hit.reduce((b, a) => (filled(a) > filled(b) ? a : b), hit[0]);
  const types = {};
  for (const f of answer.fields || []) types[f.name] = f.type;

  // ---- value helpers
  const raw = (name) => {
    if (!(name in A)) return null;
    const v = A[name];
    if (v == null) return null;
    if (typeof v === "string") {
      const t = v.replace(/\s+/g, " ").trim();
      return t === "" || /^(N\/A|N\.A\.|NULL|NONE|\(NONE\)|NOT AVAILABLE|UNKNOWN|-+|\.|0000-00-00)$/i.test(t) ? null : t;
    }
    return v;
  };
  const list = (role) => { const r = F[role]; return r == null ? [] : Array.isArray(r) ? r : [r]; };
  const first = (role) => { for (const n of list(role)) { const v = raw(n); if (v != null) return { name: n, v }; } return null; };
  const str = (role) => { const h = first(role); return h ? String(h.v) : null; };
  const joined = (role) => { const p = list(role).map(raw).filter((v) => v != null).map(String); return p.length ? p.join(" ").replace(/\s+/g, " ").trim() : null; };
  const toNum = (v) => typeof v === "number" ? v : Number(String(v).replace(/[$,\s]/g, "").replace(/(ac|acres?|sf|sqft|sq\.?ft)$/i, ""));
  // numeric roles: the first listed field with a usable non-zero number; a lone 0 is kept only when no field has more
  const num = (role) => {
    let zero = null;
    for (const n of list(role)) {
      const v = raw(n);
      if (v == null) continue;
      const x = toNum(v);
      if (!Number.isFinite(x)) continue;
      if (x !== 0) return x;
      zero = 0;
    }
    return zero;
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
    const parts = (CONFIG.dateParts || {})[role];
    if (parts) {
      const [y, mo, da] = parts.map((n) => toNum(raw(n)));
      if (![y, mo, da].every(Number.isFinite) || !y || !mo || !da) return null;
      const yy = y < 100 ? (y > 30 ? 1900 : 2000) + y : y;
      const iso = new Date(Date.UTC(yy, mo - 1, da)).toISOString().slice(0, 10);
      return iso === "1900-01-01" ? null : iso;
    }
    const h = first(role);
    if (!h) return null;
    let d = null;
    const fmt = (CONFIG.dateFormats || {})[role];
    const md8 = fmt === "MMDDYYYY" && String(h.v).trim().match(/^(\d{1,2})(\d{2})(\d{4})$/); // 1162004 or 01162004
    if (md8) d = new Date(Date.UTC(+md8[3], +md8[1] - 1, +md8[2]));
    else if (typeof h.v === "number") {
      if (types[h.name] === "esriFieldTypeDate" || h.v > 1e11 || h.v < -1e9) d = new Date(h.v);
      else if (/^\d{8}$/.test(String(h.v))) { const s = String(h.v); d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8))); }
    } else {
      const s = String(h.v).trim();
      let m;
      if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
      else if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) d = new Date(Date.UTC(+m[3], +m[1] - 1, +m[2]));
      else if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
      else if ((m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/))) d = new Date(`${m[2]} ${m[1]}, ${m[3].length === 2 ? (+m[3] > 30 ? "19" : "20") + m[3] : m[3]} UTC`);
      else if ((m = s.match(/^([A-Za-z]{3})[a-z]*\.? +(\d{1,2}),? +(\d{4})/))) d = new Date(`${m[1]} ${m[2]}, ${m[3]} UTC`); // "May 14 2004 12:00AM"
      else if ((m = s.match(/^(\d{2})(\d{2})(\d{2})$/)) && (CONFIG.dateFormats || {})[role] === "YYMMDD") d = new Date(Date.UTC((+m[1] > 30 ? 1900 : 2000) + +m[1], +m[2] - 1, +m[3]));
      else if ((m = s.match(/^(\d{2})(\d{2})(\d{2})$/)) && (CONFIG.dateFormats || {})[role] === "MMDDYY") d = new Date(Date.UTC((+m[3] > 30 ? 1900 : 2000) + +m[3], +m[1] - 1, +m[2]));
    }
    if (!d || isNaN(d.getTime())) return null;
    const y = d.getUTCFullYear();
    if (y < 1800 || d.getTime() > Date.now() + 86400000) return null;
    const iso = d.toISOString().slice(0, 10);
    // "no date" placeholders: 1899-12-30 (OLE zero), 1900-01-01, 1901-01-01, 1970-01-01 (epoch zero)
    if (iso === "1899-12-30" || iso === "1900-01-01" || iso === "1901-01-01" || iso === "1970-01-01") return null;
    return iso;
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
    number_of_units: unitsN != null && Number.isInteger(unitsN) && unitsN > 0 ? unitsN : null,
  }));

  // ---- lot
  let acres = num("acres");
  let sqft = num("lot_sqft");
  if (F.lot_size && F.lot_size_unit) {
    const v = num("lot_size"), u = String(str("lot_size_unit") || "").toUpperCase();
    if (v != null && v > 0) { if (/^(A|AC|ACRE|ACRES)$/.test(u) && acres == null) acres = v; else if (/^(S|SF|SQFT|SQ FT|F|FT)$/.test(u) && sqft == null) sqft = v; }
  }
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
    property_market_value_amount: pos("market_value"),
    property_assessed_value_amount: pos("assessed_value"),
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
  const COMPANY = /\b(LLC|L L C|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|LP|LLP|PLLC|PC|PA|TRUST|TRUSTEES?|TR|TRS|ESTATE|EST|BANK|ASSOC|ASSOCIATION|ASSN|CHURCH|MINISTR(Y|IES)|CITY|COUNTY|STATE|TOWN|VILLAGE|BOROUGH|TOWNSHIP|DISTRICT|AUTHORITY|DEPT|DEPARTMENT|UNIVERSITY|COLLEGE|SCHOOL|HOSPITAL|PARTNERS(HIP)?|HOLDINGS?|PROPERTIES|INVESTMENTS?|GROUP|FUND|FOUNDATION|SOCIETY|CLUB|HOA|CONDOMINIUM|CONDO|HOMEOWNERS|COOPERATIVE|FEDERAL|NATIONAL|UNITED STATES|USA|AUTHORITY|COMMISSION|BOARD|CTR|CENTER|REALTY|ENTERPRISES?|VENTURES?|DEVELOPMENT|MANAGEMENT|SERVICES|SYSTEMS|LAND|FARMS?|RANCH|HOUSING|APARTMENTS?|RENTALS?|CAPITAL|HOMES|BUILDERS|CONSTRUCTION|MORTGAGE|LENDING|FINANCIAL|INSURANCE|RAILROAD|RAILWAY|UTILIT(Y|IES)|ELECTRIC|POWER|WATER|GAS|TELEPHONE|COMMUNICATIONS|VILL|TEMPLE|REV|LIV|LIVING|REVOCABLE|IRREVOCABLE|TRUSTEE)\b/;
  const cap = (s) => s.toLowerCase().replace(/(^|[ \-',.])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  const NAME = /^[A-Z][a-z]*([ \-',.][A-Za-z][a-z]*)*$/;
  const SUFFIX = { JR: "Jr.", SR: "Sr.", II: "II", III: "III", IV: "IV" };
  const ownerOrder = CONFIG.ownerNameOrder || "last-first";
  // owner lines; a line that starts with "&" or follows a line ending in "&" continues the previous owner line
  const ownerTexts = [];
  // owner name split over fields (CONFIG.fields.owner_last / owner_first): written as "LAST, FIRST [MIDDLE]"
  { const ln = joined("owner_last"), fn = joined("owner_first");
    if (ln) ownerTexts.push((fn ? `${ln}, ${fn}` : ln).toUpperCase().replace(/\s+/g, " ").trim()); } // no first name: a company
  for (const t of list("owner").map(raw).filter((v) => v != null).map((v) => String(v).toUpperCase().replace(/\b(LIFE ESTATE|LIFE EST|L\/E)\b/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean)) { // a life estate is a tenancy, not a company
    // care-of, attention and agency lines name who receives the mail, not an owner
    if (/^(C\/O|ATTN:?|%)\s/.test(t) || /^\(.*\)$/.test(t) || /^(TAX|MORTGAGE|ESCROW) DEP(ARTMEN)?T\b/.test(t)) continue;
    const prev = ownerTexts[ownerTexts.length - 1];
    if (prev && /\b(OF|THE|FOR|DE|LA|DEL|AT)$/.test(prev)) { ownerTexts[ownerTexts.length - 1] = prev + " " + t; continue; } // "CONSERVANCY OF" + "NORTH CAROLINA INC"
    if (prev && (/^&/.test(t) || /&$/.test(prev))) ownerTexts[ownerTexts.length - 1] = (prev.replace(/\s*&$/, "") + " & " + t.replace(/^&\s*/, "")).trim();
    else ownerTexts.push(t);
  }
  const people = [], companies = [];
  const seen = new Set();
  const clean = (tokens) => {
    tokens = tokens.filter((t) => t && !/^\(.*\)$/.test(t));
    tokens = tokens.filter((t) => t && !/^(ETAL|ETALS|ET|AL|UX|ETUX|VIR|H\/W|W\/H|JTWROS|JTROS|WROS|ROS|JT|TEN|COM|TIC|LE|L\/E|REM|REMAINDER|LIFE|EST|MRS?|MS|DR|SURVIVORSHIP|SURV|SPOUSE|WF|HUSB|HB|WIFE|HUSBAND|C\/O|ATTN)\.?,?$/.test(t));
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
  for (let text of ownerTexts) {
    // a line that is a company only because of a trustee marker ("HADGIS JOHN S TRUSTEE") names people acting as
    // trustees: the marker is dropped and the names are written as people. A line mixing name orders ("EVELYN K GALLONI
    // TR & GALLONI,EVELYN K TRE") cannot be read without guessing, so it is not written, and says so
    const untrusteed = text.replace(/\s*-?\s*\b(TR|TRS|TRE|TRES|TRUSTEES?)\b\s*/g, " ").replace(/\s+/g, " ").trim();
    if (COMPANY.test(text) && !COMPANY.test(untrusteed)) {
      const parts = untrusteed.split(/\s*&\s*/);
      if (/,/.test(untrusteed) && parts.some((p) => !/,/.test(p))) { console.error("trustee line mixes name orders, not written: " + text); continue; }
      // two short tokens in a row ("GOMBERT TE LJ") are initials, not a first name: not written rather than guessed
      if (/\b[A-Z]{1,2}\s+[A-Z]{1,2}\b/.test(untrusteed.replace(/\b(ET|AL|UX|ETAL|ETUX)\b/g, " ").replace(/\s+/g, " "))) { console.error("trustee line has only initials for a first name, not written: " + text); continue; }
      text = untrusteed;
    }
    if (COMPANY.test(text)) {
      const name = text.replace(/\s+/g, " ").replace(/[\s,;]+$/, "").replace(/\s+(AND|&)$/, "").trim();
      if (!seen.has("c:" + name)) { seen.add("c:" + name); companies.push(name); }
      continue;
    }
    // last-first: "SMITH JOHN A & MARY B" -> John A Smith, Mary B Smith; "SMITH JOHN & JONES MARY" -> two last names
    const parts = text.split(/\s*(?:&|\+|\bAND\b|\bOR\b|\bET ?UX\b|\bET ?VIR\b|;|\/)\s*/).filter(Boolean); // "COOK BARRY D ETUX ANNETTE M"
    let lastName = null;
    parts.forEach((part, i) => {
      const comma = /,/.test(part); // "LAST, FIRST" names its own last name
      const { tokens, suffix } = clean(part.replace(/,/g, " ").split(/\s+/));
      let ok = false;
      if (ownerOrder === "first-last") ok = tokens.length >= 2 && addPerson(tokens[tokens.length - 1], tokens[0], tokens.slice(1, -1).join(" ") || null, suffix);
      else if (i > 0 && lastName && !comma && tokens.length >= 2 && tokens[tokens.length - 1] === lastName && tokens[0] !== lastName)
        ok = addPerson(lastName, tokens[0], tokens.slice(1, -1).join(" ") || null, suffix); // "SMITH JOHN & MARY A SMITH"
      else if (i > 0 && !comma && tokens.length === 3 && tokens[1].length === 1 && tokens[2].length > 1)
        ok = addPerson(tokens[2], tokens[0], tokens[1], suffix); // "BUSSEY, ANGELA D & COLIN J BRENNAN": FIRST M LAST
      else if (i > 0 && lastName && !comma && tokens.length >= 2 && tokens[0] === lastName)
        ok = addPerson(lastName, tokens[1], tokens.slice(2).join(" ") || null, suffix); // "HORNE ELLEN J & HORNE JEDRICK"
      else if (i > 0 && lastName && !comma && tokens.length <= 2)
        ok = addPerson(lastName, tokens[0], tokens[1] || null, suffix); // "BROWN CHAD WILLIAM & LESA RENEE"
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
  // the mailing address is a normalized_address since lexicon #238: written only when its text parses into
  // street parts; a mailing address that does not parse (PO boxes, foreign) is left out, never stored as free text
  const mailParsed = mailText && parseAddress ? parseAddress(mailText) : null;
  const mailOk = !!(mailParsed && mailParsed.status === "parsed");
  if (mailText && !mailOk) console.error("mailing address not written (does not parse into street parts): " + mailText);
  const saleDate = date("sale_date");
  const writeOwners = people.length + companies.length > 0 && (saleDate || mailOk);
  if (writeOwners) {
    people.forEach((p, i) => out(`person_${i + 1}`, whole("person", p)));
    companies.forEach((c, i) => out(`company_${i + 1}`, whole("company", { name: c })));
  } else if (people.length + companies.length) console.error("owners not written: no sale and no mailing address to link them to");
  if (writeOwners && mailOk) {
    out("mailing_address", normAddr(mailParsed.fields, undefined));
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
    const nz = (v) => (v == null || /^0+$/.test(String(v).trim()) ? null : String(v).trim());
    let book = nz(str("deed_book")), page = nz(str("deed_page"));
    const inst = nz(str("instrument"));
    const ref = str("deed_ref");
    const rm = ref && ref.match(/(\d+[A-Z]?)(?:\s*[\/\-]\s*|\s+)(\d+)\s*$/);
    if (rm && !book && !page) { book = nz(rm[1]); page = nz(rm[2]); }
    if (book || page || inst) {
      out("deed_1", whole("deed", { book: book || undefined, page: page || undefined, instrument_number: inst || undefined }));
      rel("relationship_sales_history_has_deed_1", "sales_history_1", "deed_1");
    }
  }

  // normalized_address, whole: every street part the parser returns, null where it has none
  function normAddr(f, county) {
    const keys = ["street_number", "street_name", "street_suffix_type", "street_pre_directional_text", "street_post_directional_text",
      "unit_identifier", "city_name", "state_code", "postal_code", "plus_four_postal_code", "municipality_name"];
    const o = {};
    keys.forEach((k) => (o[k] = f[k] == null || f[k] === "" ? null : f[k]));
    o.route_number = null;
    o.country_code = "US";
    if (county) o.county_name = county;
    return o;
  }

  // ---- structured site address (the Seed's address stays exactly as published)
  const readMaybe = (f) => (fs.existsSync(f) ? readJson(f) : null);
  const ua = readMaybe("unnormalized_address.json") || {};
  const seedAddr = readMaybe("address.json") || {};
  const seedText = String(ua.full_address || seedAddr.unnormalized_address || "").trim();
  let parsed = seedText && parseAddress ? parseAddress(seedText) : { status: "NO_ADDRESS_TEXT" };
  // a ZIP read as the unit means the city and ZIP were never set off ("301 S MCBRAYER LORENA, 76655"): not parsed
  if (parsed.status === "parsed" && /^\d{5}(-\d{4})?$/.test(String(parsed.fields.unit_identifier || "")) && !parsed.fields.postal_code)
    parsed = { status: "reason", reason: "ZIP_READ_AS_UNIT" };
  if (parsed.status === "parsed") {
    out("address_1", normAddr(parsed.fields, CONFIG.countyName));
    rel("relationship_property_has_address", "property", "address_1");
    const lat = num("latitude"), lon = num("longitude");
    const geo = lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && lat !== 0;
    if (geo) {
      out("geometry_1", whole("geometry", { latitude: lat, longitude: lon }));
      rel("relationship_normalized_address_has_geometry", "address_1", "geometry_1");
    }
    // location (lexicon #238): the parcel's point and its public land survey / plat references, whole record
    out("location_1", {
      latitude: geo ? lat : null, longitude: geo ? lon : null,
      township: str("township") || null, range: str("range") || null, section: str("section") || null,
      block: str("block") || null, lot: str("lot_number") || null,
    });
    rel("relationship_property_has_location", "property", "location_1");
  } else console.error("site address not linked: " + (parsed.reason || parsed.status));
}

module.exports = { arcgisParcel };
