// Collin County, TX appraisal transform (scaffold).
//
// Input: one certified-roll response body from
//   GET https://data.texas.gov/resource/5tkr-3759.json?propid=<propid>
// (Collin Central Appraisal District, published on data.texas.gov).
// Output: one property directory holding the Seed data-group root and the County
// data-group root plus the class and relationship files they link with {"/": "./x.json"}.
//
// Rules kept from the Oracle contracts:
// - propid is the parcel key (string, never digit-normalized); geoid is retained only
//   in the unmapped report because no lexicon field carries a second parcel id.
// - Every record carries the propid-filtered GET as source_http_request.
// - Nothing is inferred that the roll does not state: no sale price (Texas is a
//   non-disclosure state), no structure materials, no geometry (joined later from GIS).
// - Personal (BPP) and Mineral accounts are not real-property parcels and are skipped
//   with a reason, never forced into the property class.

import fs from "node:fs";
import path from "node:path";

export const SCHEMA = {
  Seed: "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu",
  County: "bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq",
};
export const SOURCE_URL = "https://data.texas.gov/resource/5tkr-3759.json";

export function sourceRequest(propid) {
  return { method: "GET", url: SOURCE_URL, multiValueQueryString: { propid: [String(propid)] } };
}

const MAPPED = new Set();
const use = (row, key) => {
  MAPPED.add(key);
  const v = row[key];
  return v === undefined || v === null || String(v).trim() === "" ? null : v;
};
const num = (v) => (v === null ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const int = (v) => (num(v) === null ? null : Math.trunc(num(v)));
const money = (v) => (num(v) === null ? null : Math.round(num(v) * 100) / 100);
const isoDate = (v) => (v ? String(v).slice(0, 10) : null);
const year = (v) => {
  const y = int(v);
  return y && y >= 1700 && y <= 2100 ? y : null;
};

// Texas PTAD state category code -> lexicon property_type / usage.
function classify(row) {
  const code = String(use(row, "propcategorycode") ?? "");
  const subtype = String(use(row, "propsubtype") ?? "");
  const improved = (num(use(row, "currvalimprv")) ?? 0) > 0;
  const udi = String(use(row, "udipropflag") ?? "").toLowerCase() === "true";
  const sub = subtype === "Commercial" ? "Commercial" : "Residential";
  if (row.proptype === "Mobile Home" || code.startsWith("M"))
    return { property_type: "MobileHome", property_usage_type: "Residential", structure_form: "MobileHome" };
  if (code === "A")
    return udi
      ? { property_type: "Unit", property_usage_type: "Residential", structure_form: null }
      : { property_type: "SingleFamily", property_usage_type: "Residential", structure_form: "SingleFamilyDetached" };
  if (code === "B") return { property_type: "MultipleFamily", property_usage_type: "Residential", structure_form: null };
  if (code.startsWith("C")) return { property_type: "VacantLand", property_usage_type: sub, structure_form: null };
  if (code === "O") return { property_type: improved ? "SingleFamily" : "VacantLand", property_usage_type: "Residential", structure_form: null };
  if (code.startsWith("D")) return { property_type: "LandParcel", property_usage_type: "Agricultural", structure_form: null };
  if (code === "E") return { property_type: improved ? "SingleFamily" : "LandParcel", property_usage_type: "Residential", structure_form: null };
  if (code === "F1") return { property_type: improved ? "Building" : "LandParcel", property_usage_type: "Commercial", structure_form: null };
  if (code === "F2") return { property_type: improved ? "Building" : "LandParcel", property_usage_type: "Industrial", structure_form: null };
  if (code.startsWith("J")) return { property_type: "LandParcel", property_usage_type: "Utility", structure_form: null };
  return { property_type: "LandParcel", property_usage_type: "Unknown", structure_form: null };
}

const DEED_TYPE = {
  WD: "Warranty Deed", WDNL: "Warranty Deed", SWD: "Special Warranty Deed", SWDNL: "Special Warranty Deed",
  QCD: "Quitclaim Deed", CORRD: "Correction Deed", GD: "Gift Deed", TODD: "Transfer on Death Deed",
  STD: "Sheriff's Deed", TD: "Trustee's Deed", ROW: "Right of Way Deed", ALD: "Administrator's Deed",
};

const COMPANY_RE = /\b(LLC|L\.L\.C|INC|CORP|CORPORATION|COMPANY|CO|LP|LTD|LLP|PLLC|PARTNERSHIP|TRUST|BANK|ASSOCIATION|ASSN|HOA|HOMES|HOLDINGS|PROPERTIES|INVESTMENTS|CHURCH|CITY OF|COUNTY|ISD|DISTRICT|STATE OF|FUND|VENTURES|GROUP|PARTNERS)\b/i;
const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-'])([a-z])/g, (m, p, c) => p + c.toUpperCase());
const NAME_RE = /^[A-Z][a-z]*([ \-',.][A-Za-z][a-z]*)*$/;

// Owner name on the roll is "LAST FIRST [MIDDLE]". Only an unambiguous single person is
// mapped; joint owners ("&"), suffixes and anything else stay unmapped and are counted.
function owner(row) {
  const raw = use(row, "ownername");
  const addtl = use(row, "ownernameaddtl");
  if (!raw) return { kind: "none" };
  const name = String(raw).trim().replace(/\s+/g, " ");
  if (COMPANY_RE.test(name)) return { kind: "company", name };
  if (addtl || /[&/,%]/.test(name)) return { kind: "unmapped", reason: "joint_or_complex_name" };
  const parts = name.split(" ");
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^[A-Z][A-Z'\-]*$/.test(p)))
    return { kind: "unmapped", reason: "unparsed_person_name" };
  const [last, first, middle] = parts.map(titleCase);
  if (![last, first].every((p) => NAME_RE.test(p))) return { kind: "unmapped", reason: "name_pattern" };
  return { kind: "person", last, first, middle: middle && NAME_RE.test(middle) ? middle : null };
}

const DIRECTIONS = new Set(["N", "S", "E", "W", "NE", "NW", "SE", "SW"]);
const DIRECTION_RE = /\b(E|N|NE|NW|S|SE|SW|W)\b/;
// Lexicon street_suffix_type values, matched case-insensitively against the roll's USPS
// abbreviation. Only exact abbreviations are accepted; full words are not expanded.
const SUFFIXES = JSON.parse(
  '["Rds","Blvd","Lk","Pike","Ky","Vw","Curv","Psge","Ldg","Mt","Un","Mdw","Via","Cor","Kys","Vl","Pr","Cv","Isle","Lgt","Hbr","Btm","Hl","Mews","Hls","Pnes","Lgts","Strm","Hwy","Trwy","Skwy","Is","Est","Vws","Ave","Exts","Cvs","Row","Rte","Fall","Gtwy","Wls","Clb","Frk","Cpe","Fwy","Knls","Rdg","Jct","Rst","Spgs","Cir","Crst","Expy","Smt","Trfy","Cors","Land","Uns","Jcts","Ways","Trl","Way","Trlr","Aly","Spg","Pkwy","Cmn","Dr","Grns","Oval","Cirs","Pt","Shls","Vly","Hts","Clf","Flt","Mall","Frds","Cyn","Lndg","Mdws","Rd","Xrds","Ter","Prt","Radl","Grvs","Rdgs","Inlt","Trak","Byu","Vlgs","Ctr","Ml","Cts","Arc","Bnd","Riv","Flds","Mtwy","Msn","Shrs","Rue","Crse","Cres","Anx","Drs","Sts","Holw","Vlg","Prts","Sta","Fld","Xrd","Wall","Tpke","Ft","Bg","Knl","Plz","St","Cswy","Bgs","Rnch","Frks","Ln","Mtn","Ctrs","Orch","Iss","Brks","Br","Fls","Trce","Park","Gdns","Rpds","Shl","Lf","Rpd","Lcks","Gln","Pl","Path","Vis","Lks","Run","Frg","Brg","Sqs","Xing","Pln","Glns","Blfs","Plns","Dl","Clfs","Ext","Pass","Gdn","Brk","Grn","Mnr","Cp","Pne","Spur","Opas","Upas","Tunl","Sq","Lck","Ests","Shr","Dm","Mls","Wl","Mnrs","Stra","Frgs","Frst","Flts","Ct","Mtns","Frd","Nck","Ramp","Vlys","Pts","Bch","Loop","Byp","Cmns","Fry","Walk","Hbrs","Dv","Hvn","Blf","Grv","Crk"]',
);
const SUFFIX_BY_UPPER = new Map(SUFFIXES.map((s) => [s.toUpperCase(), s]));
const cityOf = (v) => {
  const c = v ? String(v).toUpperCase().trim().replace(/\s+/g, " ") : null;
  return c && /^[A-Z\s\-']+$/.test(c) ? c : null;
};

/**
 * Structured situs address when every part maps to the lexicon; otherwise the
 * unnormalized branch with the roll's situsconcat. Returns { record, structured, reason }.
 */
export function situsAddress(row, base) {
  const num_ = use(row, "situsbldgnum");
  const name = use(row, "situsstreetname");
  const prefix = use(row, "situsstreetprefix");
  const suffix = use(row, "situsstreetsuffix");
  const unit = use(row, "situsunit");
  const zip = use(row, "situszip");
  const city = cityOf(use(row, "situscity"));
  const postal = zip && /^\d{5}/.test(String(zip)) ? String(zip).slice(0, 5) : null;
  const plus4 = zip && /^\d{5}-?\d{4}$/.test(String(zip)) ? String(zip).replace("-", "").slice(5) : null;
  const common = {
    ...base, city_name: city, postal_code: postal, state_code: "TX", county_name: "Collin", country_code: "US",
    block: use(row, "legalabssubblock"), lot: use(row, "legalabssublot"),
  };
  let reason = null;
  const sfx = suffix ? SUFFIX_BY_UPPER.get(String(suffix).toUpperCase().trim()) : null;
  if (!num_) reason = "no_street_number";
  else if (!name) reason = "no_street_name";
  else if (DIRECTION_RE.test(String(name))) reason = "direction_inside_street_name";
  else if (prefix && !DIRECTIONS.has(String(prefix).toUpperCase().trim())) reason = "unmapped_prefix";
  else if (suffix && !sfx) reason = "unmapped_suffix";
  else if (!city || !postal) reason = "no_city_or_zip";
  if (!reason) {
    return {
      structured: true,
      record: {
        ...common,
        street_number: String(num_).trim(),
        street_name: String(name).trim(),
        street_pre_directional_text: prefix ? String(prefix).toUpperCase().trim() : null,
        street_post_directional_text: null,
        street_suffix_type: sfx ?? null,
        unit_identifier: unit ? String(unit).trim() : null,
        plus_four_postal_code: plus4,
        route_number: null, township: null, range: null, section: null,
      },
    };
  }
  return { structured: false, reason, record: { ...common, unnormalized_address: use(row, "situsconcat") } };
}

/** Owner mailing address, unnormalized branch (no lexicon county for out-of-county mail). */
export function mailingAddress(row, base) {
  const l1 = use(row, "owneraddrline1"), l2 = use(row, "owneraddrline2");
  const city = use(row, "owneraddrcity"), state = use(row, "owneraddrstate");
  const zip = use(row, "owneraddrzip"), country = use(row, "owneraddrcountry");
  if (!l1 && !l2) return null;
  const us = !country;
  const st = state && /^[A-Z]{2}$/.test(String(state).trim()) ? String(state).trim() : null;
  const z = zip ? String(zip).replace(/\s/g, "") : null;
  const tail = [city, [state, zip].filter(Boolean).join(" "), country].filter(Boolean).join(", ");
  return {
    ...base,
    unnormalized_address: [l1, l2, tail].filter(Boolean).join(", "),
    city_name: cityOf(city),
    state_code: st,
    postal_code: us && z && /^\d{5}/.test(z) ? z.slice(0, 5) : null,
    plus_four_postal_code: us && z && /^\d{5}-?\d{4}$/.test(z) ? z.replace("-", "").slice(5) : null,
    country_code: us ? "US" : null,
  };
}

// Texas entity type (Collin CAD entity list) -> lexicon jurisdiction_type. Types whose
// function is not stated by the source map to the generic "Special District".
const JURISDICTION_TYPE = {
  City: "Municipal", County: "County", "Community College": "Community College District",
  "Municipal Utility District": "Utility District", "Water Control & Improvement District": "Water District",
  "Water District": "Water District", "Emergency District": "Special District",
  "Management District": "Special District", "Road District": "Special District",
};
// Roll exemption code -> lexicon exemption_type. Unlisted codes (EX-XV, PC, CCF, AG, ...)
// have no lexicon value and stay unmapped.
export const EXEMPTION_TYPE = {
  HS: "Homestead", OV65: "Senior", OV65S: "Senior", DP: "Wid/Vet/Dis",
  DV1: "Wid/Vet/Dis", DV2: "Wid/Vet/Dis", DV3: "Wid/Vet/Dis", DV4: "Wid/Vet/Dis", DVHS: "Wid/Vet/Dis",
};
export const ENTITY_URL = "https://data.texas.gov/resource/6jr2-fr7b.json";

function jurisdictionType(entity) {
  if (entity.entitytype === "School District") return /\bISD\b/.test(entity.entityname) ? "Independent School District" : "School District";
  return JURISDICTION_TYPE[entity.entitytype] ?? null;
}

const splitCodes = (v) => (v ? String(v).split(/[,\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean) : []);

function taxRecord(row, base, which) {
  const y = year(use(row, `${which}valyear`));
  if (!y) return null;
  const market = money(use(row, `${which}valmarket`));
  const assessed = money(use(row, `${which}valassessed`));
  const hscap = money(use(row, `${which}valhscaploss`));
  const rec = {
    ...base,
    tax_year: y,
    property_building_amount: money(use(row, `${which}valimprv`)),
    property_land_amount: money(use(row, `${which}valland`)),
    monthly_tax_amount: null,
    yearly_tax_amount: null,
    period_start_date: `${y}-01-01`,
    period_end_date: `${y}-12-31`,
  };
  if (market !== null) rec.property_market_value_amount = market;
  if (assessed !== null) rec.property_assessed_value_amount = assessed;
  if (hscap !== null) rec.homestead_cap_loss_amount = hscap;
  // *valappraised, *valagloss, *valnhscaploss: no lexicon field (reported as gaps).
  use(row, `${which}valappraised`); use(row, `${which}valagloss`); use(row, `${which}valnhscaploss`);
  return rec;
}

/**
 * Transform one roll row. Returns { status: "ok", files } or { status: "skipped", reason }.
 * `files` maps file name -> JSON value for one property directory.
 */
export function transformRow(row, ctx = {}) {
  // rollRequest: the exact request whose stored response holds this row (paged runs);
  // defaults to the propid-filtered GET used by the fixtures.
  const { entities = null, geometry = null, rollRequest = null } = ctx;
  const stats = { address: null, geometry: null, jurisdictions: 0, unknown_entities: [], exemptions_linked: 0, exemptions_unmapped: [], exemptions_unattached: [], mailing: false };
  MAPPED.add("proptype");
  const propid = String(use(row, "propid") ?? "").trim();
  if (!propid) return { status: "skipped", reason: "missing_propid" };
  if (row.proptype === "Personal") return { status: "skipped", reason: "business_personal_property_not_a_parcel" };
  if (row.proptype === "Mineral") return { status: "skipped", reason: "mineral_interest_not_a_parcel" };

  const base = { source_http_request: rollRequest ?? sourceRequest(propid), request_identifier: propid };
  const files = {};
  const link = (f) => ({ "/": `./${f}` });
  const rel = (name, from, to) => { files[name] = { from: link(from), to: link(to) }; return link(name); };

  // Shared classes.
  const situs = situsAddress(row, base);
  files["address.json"] = situs.record;
  stats.address = situs.structured ? "structured" : `unnormalized:${situs.reason}`;
  files["parcel.json"] = { ...base, parcel_identifier: propid };

  // Seed group: address -> parcel.
  files[`${SCHEMA.Seed}.json`] = {
    label: "Seed",
    relationships: { address_has_parcel: rel("relationship_address_has_parcel.json", "address.json", "parcel.json") },
  };

  const cls = classify(row);
  const improved = (num(use(row, "currvalimprv")) ?? 0) > 0;
  const area = int(use(row, "imprvmainarea"));
  files["property.json"] = {
    ...base,
    parcel_identifier: propid,
    property_legal_description_text: use(row, "legaldescription"),
    property_type: cls.property_type,
    property_usage_type: cls.property_usage_type,
    structure_form: cls.structure_form,
    build_status: improved ? "Improved" : "VacantLand",
    property_structure_built_year: year(use(row, "imprvyearbuilt")),
    livable_floor_area: area && area >= 10 ? String(area) : null,
    number_of_units: int(use(row, "imprvunits")) || null,
    subdivision: use(row, "legalabssubname"),
  };

  const sqft = int(use(row, "landsizesqft"));
  const acres = num(use(row, "landsizeacres"));
  files["lot.json"] = {
    ...base,
    lot_type: acres === null ? null : acres > 0.25 ? "GreaterThanOneQuarterAcre" : "LessThanOrEqualToOneQuarterAcre",
    lot_length_feet: null, lot_width_feet: null,
    lot_area_sqft: sqft && sqft >= 1 ? sqft : null,
    lot_size_acre: acres,
    landscaping_features: null, view: null, fencing_type: null, fence_height: null, fence_length: null,
    driveway_material: null, driveway_condition: null, lot_condition_issues: null,
  };

  const relationships = {
    property_has_address: rel("relationship_property_has_address.json", "property.json", "address.json"),
    property_has_parcel: [rel("relationship_property_has_parcel.json", "property.json", "parcel.json")],
    property_has_lot: rel("relationship_property_has_lot.json", "property.json", "lot.json"),
    property_has_tax: [],
  };

  // Geometry: one record per outer ring of the GIS parcel feature. No feature = no
  // geometry; the parcel is kept.
  if (geometry) {
    const g = geometry.parsed;
    stats.geometry = g.rings.length ? `rings:${g.rings.length}` : "no_feature";
    if (g.rings.length) {
      relationships.parcel_has_geometry = g.rings.map((polygon, i) => {
        const f = `geometry_parcel_${i + 1}.json`;
        files[f] = { source_http_request: geometry.requests?.[i] ?? geometry.request, request_identifier: propid, latitude: null, longitude: null, polygon };
        return rel(`relationship_parcel_has_geometry_${i + 1}.json`, "parcel.json", f);
      });
    }
    stats.holes_dropped = g.holes;
  }

  const currYear = year(row.currvalyear);
  for (const which of ["curr", "prev"]) {
    const t = taxRecord(row, base, which);
    if (!t) continue;
    const f = `tax_${t.tax_year}.json`;
    files[f] = t;
    relationships.property_has_tax.push(rel(`relationship_property_has_tax_${t.tax_year}.json`, "property.json", f));

    // Jurisdictions and exemptions describe the current roll year only.
    if (which !== "curr" || !entities || t.tax_year !== currYear) continue;
    const codes = splitCodes(use(row, "entitycodes"));
    const exempt = splitCodes(use(row, "exemptcodes"));
    use(row, "exempthmstdflag");
    for (const e of exempt) if (!EXEMPTION_TYPE[e]) stats.exemptions_unmapped.push(e);
    const attached = new Set();
    const jRels = [];
    for (const code of codes) {
      const ent = entities.get(code);
      if (!ent) { stats.unknown_entities.push(code); continue; }
      const jf = `tax_jurisdiction_${code}.json`;
      const req = { method: "GET", url: ENTITY_URL, multiValueQueryString: { entitycode: [code], year: [String(currYear)] } };
      files[jf] = { source_http_request: req, request_identifier: `${propid}:${code}`, jurisdiction_name: ent.entityname, jurisdiction_type: jurisdictionType(ent) };
      jRels.push(rel(`relationship_tax_has_tax_jurisdiction_${code}.json`, f, jf));
      stats.jurisdictions++;
      // An exemption is linked to a jurisdiction only when the property holds it AND the
      // entity list says that entity offers it.
      const offered = new Set(splitCodes(ent.exemptionsoffered));
      const exRels = [];
      for (const e of exempt) {
        if (!EXEMPTION_TYPE[e] || !offered.has(e)) continue;
        const xf = `tax_exemption_${code}_${e}.json`;
        files[xf] = { ...base, request_identifier: `${propid}:${code}:${e}`, exemption_type: EXEMPTION_TYPE[e], tax_year: currYear };
        exRels.push(rel(`relationship_tax_jurisdiction_has_tax_exemption_${code}_${e}.json`, jf, xf));
        attached.add(e);
        stats.exemptions_linked++;
      }
      if (exRels.length) (relationships.tax_jurisdiction_has_tax_exemption ??= []).push(...exRels);
    }
    if (jRels.length) (relationships.tax_has_tax_jurisdiction ??= []).push(...jRels);
    for (const e of exempt) if (EXEMPTION_TYPE[e] && !attached.has(e)) stats.exemptions_unattached.push(e);
  }
  if (!relationships.property_has_tax.length) delete relationships.property_has_tax;

  // Latest recorded deed only (the roll carries one). No price: Texas non-disclosure.
  const deedDate = isoDate(use(row, "deedeffdate") ?? use(row, "deedfiledate"));
  MAPPED.add("deedfiledate");
  if (deedDate) {
    files["sales_history_1.json"] = { ...base, ownership_transfer_date: deedDate };
    relationships.property_has_sales_history = [
      rel("relationship_property_has_sales_history_1.json", "property.json", "sales_history_1.json"),
    ];
    const deed = { ...base };
    const dt = DEED_TYPE[String(use(row, "deedtypecd") ?? "").toUpperCase()];
    if (dt) deed.deed_type = dt;
    const book = use(row, "deedbook"), page = use(row, "deedpage"), num_ = use(row, "deednum");
    if (book) deed.book = String(book);
    if (page) deed.page = String(page);
    if (num_) deed.instrument_number = String(num_);
    files["deed_1.json"] = deed;
    relationships.sales_history_has_deed = [
      rel("relationship_sales_history_has_deed_1.json", "sales_history_1.json", "deed_1.json"),
    ];
    const o = owner(row);
    const mail = o.kind === "company" || o.kind === "person" ? mailingAddress(row, base) : null;
    if (mail) files["address_mailing_1.json"] = mail;
    if (o.kind === "company") {
      files["company_1.json"] = { ...base, name: o.name, sunbiz_document_number: null };
      relationships.sales_history_has_company = [
        rel("relationship_sales_history_has_company_1.json", "sales_history_1.json", "company_1.json"),
      ];
      if (mail) relationships.company_has_mailing_address = [rel("relationship_company_has_mailing_address_1.json", "company_1.json", "address_mailing_1.json")];
    } else if (o.kind === "person") {
      files["person_1.json"] = {
        ...base, first_name: o.first, last_name: o.last, middle_name: o.middle, prefix_name: null,
        suffix_name: null, birth_date: null, us_citizenship_status: null, veteran_status: null,
      };
      relationships.sales_history_has_person = [
        rel("relationship_sales_history_has_person_1.json", "sales_history_1.json", "person_1.json"),
      ];
      if (mail) relationships.person_has_mailing_address = [rel("relationship_person_has_mailing_address_1.json", "person_1.json", "address_mailing_1.json")];
    }
    stats.mailing = !!mail;
    files.__owner = o.kind === "unmapped" ? o.reason : o.kind;
  } else {
    files.__owner = "no_deed";
  }

  const ownerKind = files.__owner;
  delete files.__owner;
  files[`${SCHEMA.County}.json`] = { label: "County", relationships };
  return { status: "ok", files, ownerKind, stats };
}

export function mappedColumns() {
  return new Set(MAPPED);
}

export function writeProperty(outDir, propid, files) {
  const dir = path.join(outDir, String(propid));
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, value] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), JSON.stringify(value, null, 2));
  return dir;
}
