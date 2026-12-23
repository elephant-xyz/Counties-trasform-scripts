// Cobb County, GA (FIPS 13067) — qPublic AppID 1051 parcel report transform.
// Scripts-mode bundle (same five-script interface as clay/), run by
// `elephant-cli transform --scripts-zip`.
//
// Reads (working directory):
//   input.html                 the captured parcel report (Application.aspx ... PageID=9969&KeyValue=<PARID>):
//                              the full page, or the trimmed capture (<title> + main#maincontent); both
//                              give the same output
//   property_seed.json         seed: parcel_id (or parcel.json: parcel_identifier)
//   unnormalized_address.json  seed: full_address
//   captures/gis-taxassessorsdaily.json  optional: this parcel's rows of the Tax Assessor's daily parcel layer
//                              (the split adds it; see readAssessorLayer). Without it the output is unchanged.
// Writes data/*.json (lexicon entities and relationship files) and
// data/source_payload.ndjson (every parsed page fact, including lexicon gaps and
// raw codes, outside lexicon validation).
//
// Parse once: the page is parsed a single time here, with htmlparser2
// (cheerio's `xml: { xmlMode: false }` mode, about 3x faster than parse5 on
// QuickJS), and the owner, structure, layout and utility mappings run on that
// one document as modules (`require("./ownerMapping.js")`, ...). The four
// mapping scripts the CLI runs before this one define their functions and do
// nothing else. Every report module is a `section[id$="_mSection"]` inside
// `main#maincontent`; lookups are scoped to that element when it is present.
//
// Since lexicon #225 no entity carries request_identifier or source_http_request: the request is its own class,
// linked by <class>_has_source_http_request, and scripts mode (elephant-cli and Transform's glued handler) files
// none of those relationships yet, so prov() writes nothing. Unmapped source codes are
// kept raw with a warning and never abort the parcel. The parcel aborts only
// when the capture is not a report for the seed's parcel.

const fs = require("fs");
const path = require("path");
const cheerio = require("cheerio");
const { mapOwners } = require("./ownerMapping.js");
const { mapStructures } = require("./structureMapping.js");
const { mapLayouts } = require("./layoutMapping.js");
const { mapUtilities } = require("./utilityMapping.js");
const { parseAddress, unitRequired } = require("./address-repair"); // generated copy of _shared/address-repair (sync.mjs); never edit

const PARSER_VERSION = "cobb-qpublic-v1.0.0";
const MAPPING_VERSION = "cobb-luc-class-2026-11-26";
// normalized_address.county_name (the enum has had "Cobb" since lexicon #238); the situs address carries it.
const COUNTY_NAME = "Cobb";
const DATA_DIR = path.join(process.cwd(), "data");

const txt = (s) => (s == null ? "" : String(s)).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

function readJSON(name) {
  const p = path.join(process.cwd(), name);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

// `from`: per field, the page elements its value was read from (see "What each value was read from" below).
function writeJSON(name, obj, from) {
  fs.writeFileSync(path.join(DATA_DIR, name), JSON.stringify(obj, null, 2), "utf8");
  if (from) recordMapped(name, obj, from);
}

// ---------------------------------------------------------------------------
// What each value was read from (elephant-cli `map`, story "Record and count what each county script mapped").
// Under `elephant-cli package --record-work` every page value a written field was read from becomes a `work`
// record (stage mapped, from the value's source-unit path, to the field), linked from the entity. The glued
// handler offers elephant-cli's `map`, bound to the page capture, as require("elephant-map"):
// map(cssSelector, { entity, field, class }). Elsewhere (elephant-cli transform, node) there is none and nothing
// is recorded. Every value is computed exactly as before; map only records, and its own read of the element is
// compared with the script's (a difference is logged, never used).
//
// The parse keeps, for each parsed value, the element it came from (note / at); writeJSON(name, obj, from) then
// maps, for each field of obj that has a value, the elements in from[field]. Fields with a fixed value (country
// "US", improvement_status "Permitted") were not read from the page and are not mapped.
// ---------------------------------------------------------------------------
let elephantMap = null;
try {
  const offered = require("elephant-map");
  if (typeof offered === "function") elephantMap = offered;
} catch (e) {
  elephantMap = null; // not offered: nothing is recorded
}
// The glued handler writes the Seed's address and parcel, never the script's own address.json / parcel.json.
const NOT_WRITTEN = new Set(["address", "parcel"]);
// Lexicon class of an output name when it is not the name without its _<n> suffix.
// Lexicon #238 replaced the address class with normalized_address (address_1 and mailing_address_1).
const CLASS_OF = { address: "normalized_address", mailing_address: "normalized_address" };
let mappedPage = null; // { $, selectorOf } of the parsed page

const SOURCES = new WeakMap();
const isNode = (x) => x != null && typeof x === "object" && typeof x.type === "string" && "parent" in x;
// The elements obj[key] was read from.
const at = (obj, key) => {
  const s = obj && typeof obj === "object" ? SOURCES.get(obj) : null;
  return (s && s[key]) || [];
};
// The elements a source stands for: an element, an [object, key] pair noted earlier, or a list of sources.
const isPair = (src) =>
  src.length === 2 && src[0] !== null && typeof src[0] === "object" && !isNode(src[0]) && (typeof src[1] === "string" || typeof src[1] === "number");
const elementsOf = (...sources) =>
  [...new Set(sources.flatMap((src) => (isNode(src) ? [src] : !Array.isArray(src) ? [] : isPair(src) ? at(src[0], src[1]) : elementsOf(...src))))];
// Records that obj[key] was read from `sources` (replacing what was noted for it before).
function note(obj, key, ...sources) {
  if (!obj || typeof obj !== "object") return obj;
  let s = SOURCES.get(obj);
  if (!s) SOURCES.set(obj, (s = {}));
  s[key] = elementsOf(...sources);
  return obj;
}
// All noted sources of obj, field by field (a mapping's lexicon fragment written as it is).
const sourcesOf = (obj) => ({ ...((obj && SOURCES.get(obj)) || {}) });
// The JSON round trip the mappings' results go through, keeping what each copied value was read from.
function keepSources(original, copy) {
  if (!original || !copy || typeof original !== "object" || typeof copy !== "object") return copy;
  const s = SOURCES.get(original);
  if (s) SOURCES.set(copy, s);
  Object.keys(copy).forEach((k) => keepSources(original[k], copy[k]));
  return copy;
}

function recordMapped(name, obj, from) {
  const entity = name.replace(/\.json$/, "");
  if (!elephantMap || !mappedPage || name.startsWith("relationship") || NOT_WRITTEN.has(entity)) return;
  const kind = CLASS_OF[entity.replace(/(_\d+)+$/, "")];
  Object.keys(from).forEach((field) => {
    if (obj[field] == null) return;
    [...new Set(from[field])].forEach((el) => {
      const selector = mappedPage.selectorOf(el);
      const read = elephantMap(selector, kind ? { entity, field, class: kind } : { entity, field });
      const own = txt(mappedPage.$(el).text());
      if (read != null && txt(read) !== own) {
        console.warn(`[cobb] map: ${selector} read ${JSON.stringify(txt(read))}, the script read ${JSON.stringify(own)} (${entity}.${field})`);
      }
    });
  });
}

function writeRel(name, fromFile, toFile) {
  writeJSON(name, { from: { "/": `./${fromFile}` }, to: { "/": `./${toFile}` } });
}

// Body rows of a grid table as an HTML5 tree builder (parse5, browsers) sees
// them: every <tr> below the table that sits in a <tbody>, including the rows
// a tree builder wraps in an implied <tbody> (a <tr> directly under a
// <table>). htmlparser2 inserts no <tbody>, so `find("tbody tr")` would miss
// the rows of a table written without one. Same rows as parse5's
// `find("tbody tr")`, whichever parser built the tree.
function bodyRows($, table) {
  const root = $(table).get(0);
  return $(table)
    .find("tr")
    .filter((i, tr) => {
      for (let n = tr; n && n !== root; n = n.parent) {
        if (n.name === "tbody") return true;
        if (n.name === "tr" && n.parent && n.parent.name === "table") return true;
      }
      return false;
    });
}

// Header cells and body rows of a grid; `withLinks` adds each row's hrefs as
// `__links` (sales deed links).
function grid($, table, withLinks) {
  const theadRow = $(table).find("thead tr").first();
  // Without a <thead>, the first row is the header row; it is not also read as a data row.
  const headRow = theadRow.length ? theadRow : $(table).find("tr").first();
  const headEl = headRow.get(0);
  const headers = headRow
    .children("th,td")
    .map((i, c) => txt($(c).text()))
    .get();
  const rows = [];
  bodyRows($, table).each((i, tr) => {
    if (tr === headEl) return;
    const cells = $(tr).children("th,td");
    if (!cells.length) return;
    const row = {};
    cells.each((j, c) => {
      row[headers[j] || `col${j}`] = txt($(c).text());
      note(row, headers[j] || `col${j}`, c);
    });
    if (Object.values(row).every((v) => v === "")) return;
    if (withLinks) {
      const anchors = $(tr).find("a[href]").get();
      row.__links = anchors.map((a) => $(a).attr("href"));
      anchors.forEach((a, k) => note(row.__links, k, a));
    }
    rows.push(row);
  });
  return { headers, rows };
}

function twoColumn($, sec) {
  const out = {};
  if (!sec) return out;
  sec.find("table.tabular-data-two-column tr").each((i, tr) => {
    const cells = $(tr).children("th,td");
    if (cells.length < 2) return;
    out[txt($(cells[0]).text())] = txt($(cells[cells.length - 1]).text());
    note(out, txt($(cells[0]).text()), cells[cells.length - 1]);
  });
  return out;
}

// Improvement cards: one or more two-column tables; a "Card" row starts a new card.
function cards($, sec) {
  const out = [];
  if (!sec) return out;
  let cur = null;
  sec.find("table.tabular-data-two-column").each((i, t) => {
    $(t)
      .find("tr")
      .each((j, tr) => {
        const cells = $(tr).children("th,td");
        if (cells.length < 2) return;
        const label = txt($(cells[0]).text());
        const value = txt($(cells[cells.length - 1]).text());
        if (label === "Card") {
          cur = note({ Card: value }, "Card", cells[cells.length - 1]);
          out.push(cur);
          return;
        }
        if (!cur) {
          cur = {};
          out.push(cur);
        }
        cur[label] = value;
        note(cur, label, cells[cells.length - 1]);
      });
  });
  return out;
}

// Nested per-card grids (Additions, Accessory Information) carry their card
// number in a sibling span ending in _lblCard.
function cardGrids($, sec, idSuffix) {
  const out = [];
  if (!sec) return out;
  sec.find(`table[id$="${idSuffix}"]`).each((i, t) => {
    const holder = $(t).closest("td");
    const cardTxt = txt(holder.find('span[id$="_lblCard"]').first().text());
    const card = parseInt(cardTxt, 10);
    out.push({ card: Number.isFinite(card) ? card : 1, rows: grid($, t, false).rows });
  });
  return out;
}

// Parse the report once and index its modules. htmlparser2 builds the tree as
// written (no implied <html>/<body>/<tbody>, no misnesting repair); the
// helpers above do not depend on either. Report modules are looked up inside
// main#maincontent when the page has it (the trimmed capture is exactly that
// element), so page chrome around it can never be mistaken for a module.
function readPage(html) {
  const $ = cheerio.load(html, { xml: { xmlMode: false, decodeEntities: true } });
  const main = $("main#maincontent").first();
  const scope = main.length ? main : $.root();
  const modules = scope
    .find('section[id$="_mSection"]')
    .toArray()
    .map((el) => ({ title: txt($(el).find(".title").first().text()).toLowerCase(), el }));
  // The first module whose title starts with `prefix` (case-insensitive), or null.
  const section = (prefix) => {
    const p = prefix.toLowerCase();
    const hit = modules.find((m) => m.title.startsWith(p));
    return hit ? $(hit.el) : null;
  };
  mappedPage = elephantMap ? { $, selectorOf: selectorFor($) } : null;
  return {
    $,
    scope,
    section,
    note,
    at,
    elementsOf,
    sourcesOf,
    grid: (table, withLinks = false) => grid($, table, withLinks),
    cards: (sec) => cards($, sec),
    cardGrids: (sec, idSuffix) => cardGrids($, sec, idSuffix),
    twoColumn: (sec) => twoColumn($, sec),
  };
}

// The mappings hand their results over in memory; the JSON round trip keeps
// exactly what the five-script bundle passed through owners/*.json files (and
// what each value was read from).
const viaJson = (value) => keepSources(value, JSON.parse(JSON.stringify(value)));

// A CSS selector for one element of this parse that selects the same element in
// the parse `map` reads (cheerio's default HTML5 parser, which `elephant-cli units`
// also uses): from the nearest ancestor with a unique id, `name:nth-of-type(n)`
// steps, with the <tbody> HTML5 implies for a <tr> written directly in a <table>.
function selectorFor($) {
  const ids = new Map();
  $("[id]").each((i, el) => ids.set(el.attribs.id, (ids.get(el.attribs.id) || 0) + 1));
  const isTag = (n) => n && (n.type === "tag" || n.type === "script" || n.type === "style");
  return (el) => {
    const steps = [];
    for (let n = el; isTag(n); n = n.parent) {
      const id = n.attribs.id;
      if (id && /^[A-Za-z][A-Za-z0-9_-]*$/.test(id) && ids.get(id) === 1) {
        steps.unshift(`#${id}`);
        break;
      }
      let k = 1;
      for (let sib = n.prev; sib; sib = sib.prev) if (isTag(sib) && sib.name === n.name) k += 1;
      steps.unshift(`${n.name}:nth-of-type(${k})`);
      if (n.name === "tr" && isTag(n.parent) && n.parent.name === "table") steps.unshift("tbody");
    }
    return steps.join(" > ");
  };
}

const money = (v) => {
  const s = String(v == null ? "" : v).replace(/[$,\s]/g, "");
  if (s === "" || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100) / 100;
};
const toInt = (v) => {
  const n = parseInt(String(v || "").replace(/[,$\s]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
};
const toNum = (v) => {
  const n = parseFloat(String(v || "").replace(/[,$\s]/g, ""));
  return Number.isFinite(n) ? n : null;
};
function isoDate(v) {
  const m = txt(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Code mappings. Keys are Cobb LUC (land use) codes as printed in the
// Appraised Values table; the Class column (R3, C4, E1, ...) is the Georgia
// digest class and strata. Unknown LUCs fall back to the class letter with a
// warning.
// ---------------------------------------------------------------------------
const LUC = {
  "100": { property_type: "VacantLand", property_usage_type: "Residential", build_status: "VacantLand" },
  "101": { property_type: "SingleFamily", property_usage_type: "Residential", build_status: "Improved", structure_form: "SingleFamilyDetached", number_of_units_type: "One", number_of_units: 1 },
  "102": { property_type: "Duplex", property_usage_type: "Residential", build_status: "Improved", structure_form: "Duplex", number_of_units_type: "Two", number_of_units: 2 },
  "106": { property_type: "Condominium", property_usage_type: "Residential", build_status: "Improved", structure_form: "ApartmentUnit", ownership_estate_type: "Condominium", number_of_units_type: "One", number_of_units: 1 },
  // Condominium (fee simple): attached owned units; a TOWNHOME style still
  // overrides to Townhouse below.
  "107": { property_type: "Condominium", property_usage_type: "Residential", build_status: "Improved", number_of_units_type: "One", number_of_units: 1 },
  "211": { property_type: "Apartment", property_usage_type: "Residential", build_status: "Improved", structure_form: "MultiFamily5Plus" },
  "211A": { property_type: "Apartment", property_usage_type: "Residential", build_status: "Improved", structure_form: "MultiFamily5Plus" },
  "211C": { property_type: "Apartment", property_usage_type: "Residential", build_status: "Improved", structure_form: "MultiFamily5Plus" },
  "300": { property_type: "LandParcel", property_usage_type: "Commercial", build_status: "VacantLand" },
  // A house on commercially classed land: commercial usage, residential form.
  "301": { property_type: "SingleFamily", property_usage_type: "Commercial", build_status: "Improved", structure_form: "SingleFamilyDetached" },
  "343": { property_type: "Building", property_usage_type: "ShoppingCenterCommunity", build_status: "Improved" },
  // 344 is "Strip Shopping Center" on the page (corrected from RetailStore).
  "320": { property_type: "LandParcel", property_usage_type: null, build_status: "Improved", usageFromClass: true }, // auxiliary site improvements only (paving); usage from the class letter
  "325": { property_type: "Building", property_usage_type: "Restaurant", build_status: "Improved" }, // franchise food
  "344": { property_type: "Building", property_usage_type: "ShoppingCenterCommunity", build_status: "Improved" },
  "345": { property_type: "Building", property_usage_type: "DepartmentStore", build_status: "Improved" },
  "348": { property_type: "Building", property_usage_type: "RetailStore", build_status: "Improved" }, // convenience food market
  "349": { property_type: "Building", property_usage_type: "MedicalOffice", build_status: "Improved" },
  "351": { property_type: "Building", property_usage_type: "FinancialInstitution", build_status: "Improved" },
  "354A": { property_type: "Building", property_usage_type: "OfficeBuilding", build_status: "Improved" }, // office, class A high-rise
  "355": { property_type: "Unit", property_usage_type: "OfficeBuilding", build_status: "Improved", ownership_estate_type: "Condominium" }, // office condominium
  "373": { property_type: "Building", property_usage_type: "RetailStore", build_status: "Improved" }, // retail, single occupancy
  "393": { property_type: "Building", property_usage_type: "OfficeBuilding", build_status: "Improved" }, // office flex
  "396": { property_type: "Building", property_usage_type: "Warehouse", build_status: "Improved" },
  "396B": { property_type: "Building", property_usage_type: "Warehouse", build_status: "Improved" },
  "397": { property_type: "Building", property_usage_type: "LightManufacturing", build_status: "Improved" }, // flex: no flex/office-warehouse enum
  "399": { property_type: "Building", property_usage_type: "Warehouse", build_status: "Improved" },
  "420": { property_type: "Building", property_usage_type: "MineralProcessing", build_status: "Improved" }, // concrete manufacturing (cement/concrete plants)
  // CUVA (Georgia conservation-use covenant: agricultural or timber land), large tracts.
  "503": { property_type: "LandParcel", property_usage_type: "Agricultural", build_status: null },
  "601": { property_type: "LandParcel", property_usage_type: "MortuaryCemetery", build_status: null },
  "603": { property_type: null, property_usage_type: "GovernmentProperty", build_status: null }, // public property (government)
  "604": { property_type: null, property_usage_type: "NonProfitCharity", build_status: null }, // public charity
  "605": { property_type: "Building", property_usage_type: "SanitariumConvalescentHome", build_status: "Improved" }, // residential care facility
  "613": { property_type: "LandParcel", property_usage_type: "Conservation", build_status: "VacantLand" },
  "620": { property_type: null, property_usage_type: "Church", build_status: null }, // places of worship
  "717": { property_type: "LandParcel", property_usage_type: "Commercial", build_status: null }, // billboard parcel
  "9000": { property_type: null, property_usage_type: "Utility", build_status: null }, // electric utility
  // "National Park": private improvements on leased Corps of Engineers lake
  // land. Classified by the improvement below (classify614); this entry is the
  // vacant case.
  "614": { property_type: "LandParcel", property_usage_type: "ForestParkRecreation", build_status: "VacantLand" },
};

// LUC 614: the land label says nothing about the improvement. A single-wide
// accessory is a manufactured home; a residential card is a single-family
// dwelling; either way the private owner holds a lease of the lot. An exempt
// (E) class 614 parcel is the government's own land, never a leasehold.
function classify614(resCards, accessoryDescs, hasImprovement, warn, classCode) {
  const lease = /^E/.test(classCode || "") ? {} : { ownership_estate_type: "Leasehold" };
  if (accessoryDescs.includes("SINGLE WID")) {
    return { property_type: "ManufacturedHousingSingleWide", property_usage_type: "Residential", build_status: "Improved", structure_form: "ManufacturedHousingSingleWide", ...lease, number_of_units_type: "One", number_of_units: 1 };
  }
  if (resCards.length) {
    return { property_type: "SingleFamily", property_usage_type: "Residential", build_status: "Improved", structure_form: "SingleFamilyDetached", ...lease, number_of_units_type: "One", number_of_units: 1 };
  }
  if (hasImprovement) {
    warn("LUC", "614", "improvement type not identifiable; property_type Building, usage ForestParkRecreation");
    return { property_type: "Building", property_usage_type: "ForestParkRecreation", build_status: "Improved", ...lease };
  }
  return { ...LUC["614"] };
}
// Usage from the digest class when the LUC is not mapped. Exempt strata follow
// the O.C.G.A. 48-5-41 order, confirmed by the page labels: E1 public property
// (Greenspace, National Park, Public Property), E2 places of worship, E3 public
// charity, E4 cemetery. Other E strata (E0, E5 to E9: E6 reads only "Exempt
// Improved") say nothing about the use and stay Unknown with a warning.
const CLASS_CODE = {
  E1: "GovernmentProperty",
  E2: "Church",
  E3: "NonProfitCharity",
  E4: "MortuaryCemetery",
};
// V is the conservation-use covenant (CUVA, agricultural or timber land; page
// label "V5 - CUVA/LARGE TRACTS/V5"). W, B and H are not confirmed by any page
// and stay Unknown with a warning.
const CLASS_LETTER = {
  R: "Residential",
  C: "Commercial",
  I: "Industrial",
  A: "Agricultural",
  V: "Agricultural",
  U: "Utility",
};
// The lexicon's property_has_address rule (relationship schema, allOf "if"): the address must carry a
// unit_identifier when the property is a Unit, has a condominium-like estate, or is an apartment unit or loft.
// Every field normalized_address requires, null until known.
const ADDRESS_NULLS = Object.fromEntries(["street_number", "street_pre_directional_text", "street_name", "street_suffix_type",
  "street_post_directional_text", "unit_identifier", "city_name", "state_code", "postal_code", "plus_four_postal_code",
  "route_number"].map((k) => [k, null]));
// The street parts of an address text: parseAddress's fields when it parses ({ fields, reason: null }); otherwise
// { fields, reason } with the parts still known. A street with no house number ("0 SAMPLE RD", or no number at all) is
// split by the same rules after a stand-in number that is dropped again, so street_number stays null. Any other
// reason keeps no street part.
// Cobb prints a building and a unit as one slash pair ("3225 SHALLOWFORD RD BLDG/UNIT 600/630", "SUITE/UNIT 4/2"):
// the same two parts as "BLDG 600 UNIT 630", which the shared rules read as unit "600 UNIT 630". Tried only for a text
// that does not parse as printed, so no address that parses today changes; nothing is added or dropped.
const UNIT_WORD = "APT|APARTMENT|UNIT|STE|SUITE|BLDG|RM|ROOM|SPC|SPACE|FL|FLOOR|LOT|DEPT";
const SLASH_PAIR = new RegExp(`\\b(${UNIT_WORD})/(${UNIT_WORD})\\s+([A-Z0-9]+)/([A-Z0-9]+)\\b`, "i");
// Cobb's report also prints the assessor layer's building designation after the street when it is the words
// "LAND ONLY" (BLDG_NUM "LAND ONLY": the tax parcel is the land under a building taxed on another parcel), as in
// "1205 JOHNSON FERRY RD LAND ONLY"; the county's roll (seeds/cobb.csv situs_address) has "1205 JOHNSON FERRY RD". The
// words are no part of the postal address. Read without them only when the text does not parse as printed and the
// parcel's own layer rows carry that BLDG_NUM (`designation`), so no address that parses today changes.
// Cobb's report prints the word "VACANT" after the street of a vacant lot with no house number, as in
// "HALL DR VACANT" (class R3, residential vacant); the county's roll (seeds/cobb.csv situs_address) has "HALL DR". The
// word is no part of the postal address. Read without it only when the text does not parse as printed and the
// property is a LandParcel (`landParcel`), so no address that parses today changes; nothing is invented.
function streetParts(text, hint, designation, landParcel) {
  if (landParcel && parseAddress(text, hint).status !== "parsed") {
    const m = String(text || "").match(/^(.*\S)\s+VACANT\s*$/i);
    if (m) text = m[1];
  }
  let p = parseAddress(text, hint);
  if (p.status !== "parsed" && SLASH_PAIR.test(String(text || ""))) {
    const q = parseAddress(String(text).replace(SLASH_PAIR, "$1 $3 $2 $4"), hint);
    if (q.status === "parsed") p = q;
  }
  if (p.status !== "parsed" && designation === "LAND ONLY") {
    const m = String(text || "").match(/^(.*\S)\s+LAND\s+ONLY\s*$/i);
    const q = m ? parseAddress(m[1], hint) : null;
    if (q && q.status === "parsed") p = q;
  }
  if (p.status === "parsed") return { fields: p.fields, reason: null };
  let fields = {};
  if (p.reason === "NO_HOUSE_NUMBER") {
    const [street0, ...rest] = String(text).split(",");
    const toks = street0.trim().split(/\s+/);
    const street = /^0+$/.test(toks[0]) ? toks.slice(1) : /\d/.test(toks[0]) ? null : toks;
    const q = street && street.length ? parseAddress([`1 ${street.join(" ")}`, ...rest].join(","), hint) : null;
    if (q && q.status === "parsed") fields = { ...q.fields, street_number: null };
  }
  return { fields, reason: p.reason };
}
const LEXICON_NEEDS_UNIT = (p) =>
  p.property_type === "Unit" ||
  ["Condominium", "Cooperative", "Timeshare", "NonWarrantableCondo"].includes(p.ownership_estate_type) ||
  ["ApartmentUnit", "Loft"].includes(p.structure_form);

// Residential style overrides the LUC's property type for attached product.
const STYLE_PROPERTY = {
  TOWNHOME: { property_type: "Townhouse", structure_form: "TownhouseRowhouse" },
  CONDOMINIUM: { property_type: "Condominium", structure_form: "ApartmentUnit", ownership_estate_type: "Condominium" },
};

const DEED_TYPE = {
  WD: "Warranty Deed",
  LD: "Special Warranty Deed", // Georgia limited warranty deed
  QC: "Quitclaim Deed",
  DOG: "Gift Deed", // deed of gift
  DLF: "Deed in Lieu of Foreclosure",
  ESTD: "Personal Representative Deed", // estate deed by an executor or administrator
  JTD: "Joint Tenancy Deed", // joint tenancy (with survivorship) deed
  // Left raw: MP (multi-parcel sale marker, never a qualified sale; not a deed
  // type), GOV (a government party, no deed form), and TD, SW, EX, DBT, DCTV,
  // CTC, CTIT, ITCT, DOC, AF, DP, FTF, LISP, WS whose meaning is not certain.
  // TOD is left raw: Georgia has no transfer-on-death deed statute, so the
  // code's meaning is not certain.
};
const DEED_FILE_TYPE = {
  ESTD: "ConveyanceDeed",
  WD: "ConveyanceDeedWarrantyDeed",
  QC: "ConveyanceDeedQuitClaimDeed",
  LD: "ConveyanceDeed",
  DOG: "ConveyanceDeed",
  DLF: "ConveyanceDeed",
  JTD: "ConveyanceDeed",
};

const PERMIT_PURPOSE = {
  "TENANT FIN": { improvement_type: "CommercialConstruction", improvement_action: "Alteration" },
  REMODEL: { improvement_type: "GeneralBuilding", improvement_action: "Alteration" },
  "NEW BLDG": { improvement_type: "GeneralBuilding", improvement_action: "New" },
  "HOUSE, NEW": { improvement_type: "ResidentialConstruction", improvement_action: "New" },
  ADDITION: { improvement_type: "BuildingAddition", improvement_action: "Addition" },
  DECK: { improvement_type: "BuildingAddition", improvement_action: "Addition" },
  CARPORT: { improvement_type: "BuildingAddition", improvement_action: "Addition" },
  GARAGE: { improvement_type: "GeneralBuilding", improvement_action: null },
  "STRG BLDG": { improvement_type: "GeneralBuilding", improvement_action: "New" },
  FINBSMT: { improvement_type: "GeneralBuilding", improvement_action: "Alteration" },
  "FIRE REPAI": { improvement_type: "GeneralBuilding", improvement_action: "Repair" },
  REPAIR: { improvement_type: "GeneralBuilding", improvement_action: "Repair" },
  "TRUSS/ROOF": { improvement_type: "Roofing", improvement_action: null },
  RETAINING: { improvement_type: "SiteDevelopment", improvement_action: null },
  "RET WALL": { improvement_type: "SiteDevelopment", improvement_action: null },
  GRADING: { improvement_type: "SiteDevelopment", improvement_action: null },
  "INT DEMO": { improvement_type: "Demolition", improvement_action: "Remove" },
  "INT IMPRV": { improvement_type: "GeneralBuilding", improvement_action: "Alteration" },
  REHAB: { improvement_type: "GeneralBuilding", improvement_action: "Alteration" },
  "FIRE DAMAG": { improvement_type: "GeneralBuilding", improvement_action: "Repair" },
  SIDING: { improvement_type: "ExteriorOpeningsAndFinishes", improvement_action: null },
  DEMOLITION: { improvement_type: "Demolition", improvement_action: "Remove" },
  "INGRD POOL": { improvement_type: "PoolSpaInstallation", improvement_action: "New" },
  // No lexicon improvement type: sign permits, tenant move-in (occupancy)
  // certificates, re-issued permits and acreage/plat map filings.
  SIGN: { improvement_type: null, improvement_action: null, unmapped: true },
  "MOVE IN": { improvement_type: null, improvement_action: null, unmapped: true },
  REPERMIT: { improvement_type: null, improvement_action: null, unmapped: true },
  "MAP-ACRES": { improvement_type: null, improvement_action: null, unmapped: true },
};

const MUNICIPAL_DISTRICTS = {
  "1": "Acworth",
  "2": "Austell",
  "3": "Kennesaw",
  "4": "Marietta",
  "5": "Powder Springs",
  "6": "Smyrna",
  M: "Mableton",
};

// Tax district codes: a base (1 to 6 and M the cities, 7 and 8 the
// unincorporated CIDs, 9 unincorporated county) and an optional suffix for a
// special district inside it (4F Marietta CID, 6 A Smyrna TAD, 1 A Acworth,
// MX Six Flags SSD in Mableton, 7Y Cumberland CID, 9F no fire district,
// 9Y county CSSD). The seed's "-N" suffix is not printed on the page; it is
// stripped here if it ever is.
function normDistrict(code) {
  return (code || "").replace(/\s*-N$/i, "").replace(/\s+/g, " ").trim().toUpperCase();
}
function districtCity(code) {
  const c = normDistrict(code);
  return c ? MUNICIPAL_DISTRICTS[c.charAt(0)] || null : null;
}
function districtType(code, name) {
  const c = normDistrict(code);
  if (!c) return null;
  const base = c.charAt(0);
  const suffix = c.slice(1).trim();
  const n = (name || "").toUpperCase();
  if (!suffix) {
    if (MUNICIPAL_DISTRICTS[base]) return "Municipal";
    if (base === "9") return "County";
  }
  if (/\bT?CID\b/.test(n)) return "Improvement District";
  if (/\bTAD\b/.test(n) || /\bC?SSD\d*\b/.test(n)) return "Special District";
  if (base === "9" && /\bUNINCORPORATED\b/.test(n)) return "County"; // e.g. 9F: unincorporated, no fire district
  return null;
}

// ---------------------------------------------------------------------------
// The Tax Assessor's daily parcel layer (gis.cobbcounty.gov .../tax/taxassessorsdaily/MapServer/0, CobbParcels).
// The split (cobb/registered-seeds/reseed.mjs --source gis-taxassessorsdaily=<capture>) adds this parcel's rows, as
// served, to the zip as the capture `captures/gis-taxassessorsdaily.json` ({source, features: [{page, attributes}]}).
// It gives what the report does not: the lot number and block in the plat (LOTNUM, BLOCK) and, on most subdivision
// lots, the acreage the report prints as 0 (ACRES; the report's Acres is ACRES cut to 3 decimals). Its LAND_SQFT is
// not used: it is another measure than the report's LandSquareFootage (which follows ACRES), equal to it on few
// parcels and sometimes off by a digit. Only rows whose PARID (the tax parcel,
// qPublic's KeyValue) is this parcel are read, and the acreage only from a row whose polygon is the
// parcel's own (PIN = PARID): a condo unit is drawn on its building's polygon (another PIN), whose area is not the
// unit's lot. A field the rows disagree on is not used.
// ---------------------------------------------------------------------------
const LAYER = "gis-taxassessorsdaily";
const LAYER_FILES = [`captures/${LAYER}.json`, `${LAYER}.json`];
// The parcel's BLDG_NUM in the assessor layer (rows whose PARID is the parcel), when all its rows agree; else null.
// Read for the situs only (streetParts' `designation`); it writes nothing and warns nothing.
function layerBuildingDesignation(parcelId) {
  const file = LAYER_FILES.find((f) => fs.existsSync(path.join(process.cwd(), f)));
  if (!file) return null;
  const doc = JSON.parse(fs.readFileSync(path.join(process.cwd(), file), "utf8"));
  const vals = [...new Set((Array.isArray(doc.features) ? doc.features : [])
    .map((f) => (f && f.attributes) || {})
    .filter((a) => txt(a.PARID) === parcelId)
    .map((a) => txt(a.BLDG_NUM).toUpperCase())
    .filter(Boolean))];
  return vals.length === 1 ? vals[0] : null;
}
function readAssessorLayer(parcelId, warn) {
  const file = LAYER_FILES.find((f) => fs.existsSync(path.join(process.cwd(), f)));
  if (!file) return null;
  const doc = JSON.parse(fs.readFileSync(path.join(process.cwd(), file), "utf8"));
  // [index in the capture's features, attributes]
  const rows = (Array.isArray(doc.features) ? doc.features : [])
    .map((f, i) => [i, (f && f.attributes) || {}])
    .filter(([, a]) => txt(a.PARID) === parcelId);
  if (!rows.length) {
    warn(LAYER, file, "the layer capture has no row for this parcel; not used");
    return { source: doc.source || null, rows: [], values: {}, from: {} };
  }
  // One value per field: the rows' common value (blank text is no value); rows that disagree give none. `from` keeps,
  // per value, the capture paths it was read from (for elephant-cli's map).
  const own = rows.filter(([, a]) => txt(a.PIN) === parcelId);
  const from = {};
  const one = (key, field, clean, list = rows) => {
    const read = list.map(([i, a]) => [i, clean(a[field])]).filter(([, v]) => v != null);
    const vals = [...new Set(read.map(([, v]) => JSON.stringify(v)))];
    if (vals.length > 1) warn(`${LAYER}.${field}`, vals.join(" | "), "the parcel's layer rows disagree; not used");
    if (vals.length !== 1) return null;
    from[key] = read.map(([i]) => ["features", i, "attributes", field]);
    return JSON.parse(vals[0]);
  };
  const text = (v) => (txt(v) ? txt(v) : null);
  const positive = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
  const values = {
    acres: one("acres", "ACRES", positive, own),
    lot: one("lot", "LOTNUM", text),
    block: one("block", "BLOCK", text),
  };
  return { source: doc.source || null, rows: rows.map(([, a]) => a), values, from };
}

// Records a layer value's mapped work: elephant-cli's map for a further capture (the glued handler offers it as
// require("elephant-map").capture(name, path, target), path the keys from the capture's root). Nothing otherwise.
function mapLayer(entity, field, paths) {
  if (!elephantMap || typeof elephantMap.capture !== "function" || !paths) return;
  paths.forEach((p) => elephantMap.capture(LAYER, p, { entity, field }));
}

function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const seed = readJSON("property_seed.json") || readJSON("parcel.json");
  const seedAddr = readJSON("unnormalized_address.json") || readJSON("address.json") || {};
  if (!seed) throw new Error("property_seed.json (or parcel.json) is missing from the input");
  const seedParcel = String(seed.parcel_id || seed.parcel_identifier || seed.request_identifier || "");
  // source_payload's request_identifier: the PARID (the Seed has no request_identifier since lexicon #225)
  const requestId = String(seed.request_identifier || seedParcel);
  // Every entity's request is the Seed's (the report page). It is kept at every call so the link can be written here
  // once scripts mode files <class>_has_source_http_request (lexicon #225); until then nothing is stamped.
  const prov = () => ({});

  const page = readPage(fs.readFileSync(path.join(process.cwd(), "input.html"), "utf8"));
  const { $ } = page;
  const summary = page.twoColumn(page.section("Composite Summary"));
  const pageParcel = txt(summary["ParcelNumber"]);
  // Fail closed on captures that are not this parcel's report (challenge page,
  // retired parcel with no summary, wrong key). Codes never reach this throw.
  if (!pageParcel) throw new Error(`input.html has no Composite Summary/ParcelNumber; not a parcel report for ${seedParcel}`);
  if (seedParcel && pageParcel !== seedParcel) {
    throw new Error(`input.html is the report for ${pageParcel}, not the seed parcel ${seedParcel}`);
  }

  const owners = viaJson(mapOwners(page));
  const structures = viaJson(mapStructures(page));
  const layouts = viaJson(mapLayouts(page));
  const utilities = viaJson(mapUtilities(page));
  const warnings = [];
  const warn = (field, raw, reason) => warnings.push({ field, raw, reason });

  // ---- valuation history (Appraised = fair market; Assessed = 40%) ----
  const apprSec = page.section("Appraised Values");
  const asmtSec = page.section("Assessed Values");
  const pickTable = (sec, histSuffix, curSuffix) => {
    if (!sec) return [];
    let t = sec.find(`table[id$="${histSuffix}"]`).first();
    if (!t.length) t = sec.find(`table[id$="${curSuffix}"]`).first();
    return t.length ? page.grid(t, true).rows : [];
  };
  const appraised = pickTable(apprSec, "gvValuationHistoricalAppr", "gvValuationAppr");
  const assessed = pickTable(asmtSec, "gvValuationHistoricalAsmt", "gvValuationAsmt");
  // With the history on the page, the current-year table repeats its newest row. Each of its cells that reads the
  // same as that year's history cell is the same value shown twice, and is noted as a second source of it.
  const confirmCurrent = (sec, rows, histSuffix, curSuffix) => {
    if (!sec || !sec.find(`table[id$="${histSuffix}"]`).length) return;
    const t = sec.find(`table[id$="${curSuffix}"]`).first();
    if (!t.length) return;
    page.grid(t, false).rows.forEach((cur) => {
      const hist = rows.find((r) => txt(r["Year"]) !== "" && txt(r["Year"]) === txt(cur["Year"]));
      if (!hist) return;
      Object.keys(cur).forEach((k) => {
        if (k in hist && txt(cur[k]) === txt(hist[k])) note(hist, k, [hist, k], [cur, k]);
      });
    });
  };
  confirmCurrent(apprSec, appraised, "gvValuationHistoricalAppr", "gvValuationAppr");
  confirmCurrent(asmtSec, assessed, "gvValuationHistoricalAsmt", "gvValuationAsmt");
  const years = new Map();
  appraised.forEach((r) => {
    const y = toInt(r["Year"]);
    if (y) years.set(y, { ...(years.get(y) || {}), appr: r });
  });
  assessed.forEach((r) => {
    const y = toInt(r["Year"]);
    if (y) years.set(y, { ...(years.get(y) || {}), asmt: r });
  });
  const sortedYears = [...years.keys()].sort((a, b) => b - a);
  // Classification reads the newest year that has an Appraised row (the newest year may have
  // only an Assessed row); the tax records below still cover every year.
  const apprYears = sortedYears.filter((y) => years.get(y).appr);
  const current = apprYears.length ? years.get(apprYears[0]).appr : {};

  // ---- property classification ----
  const classRaw = txt(summary["Class"]); // "R3 - Residential 1 family"
  const classCode = txt(current["Property Class"]) || (classRaw.match(/^([A-Z]\w*)\s*-/) || [])[1] || null;
  const landUseDesc = (classRaw.match(/^\S+\s*-\s*(.*)$/) || [])[1] || null;
  const luc = txt(current["LUC"]) || null;
  const resCards = structures.residential_cards || [];
  const comCards = structures.commercial_cards || [];
  const hasImprovement = resCards.length + comCards.length > 0 || (money(current["Appraised Building Value"]) || 0) > 0;
  let cls;
  const accessoryDescs = (layouts.accessories || []).flatMap((a) => (a.rows || []).map((r) => txt(r["Description"]).toUpperCase()));
  if (luc === "614") {
    cls = classify614(resCards, accessoryDescs, hasImprovement, warn, classCode);
  } else if (luc && LUC[luc]) {
    cls = { ...LUC[luc] };
    // Entries with a null type or status take it from the improvement data.
    if (cls.property_type == null) cls.property_type = hasImprovement ? "Building" : "LandParcel";
    if (cls.build_status == null) cls.build_status = hasImprovement ? "Improved" : "VacantLand";
    if (cls.usageFromClass) {
      const letter = (classCode || "").charAt(0);
      cls.property_usage_type = CLASS_CODE[classCode] || CLASS_LETTER[letter] || "Unknown";
      if (cls.property_usage_type === "Unknown") warn("Property Class", classCode, "class has no usage mapping; property_usage_type Unknown");
      delete cls.usageFromClass;
    }
  } else {
    warn("LUC", luc, `unmapped land use code (${landUseDesc || "no description"}); classified from class`);
    const letter = (classCode || "").charAt(0);
    const usage = CLASS_CODE[classCode] || CLASS_LETTER[letter] || "Unknown";
    if (usage === "Unknown") warn("Property Class", classCode, "class has no usage mapping; property_usage_type Unknown");
    cls = {
      property_type: hasImprovement ? "Building" : letter === "R" ? "VacantLand" : "LandParcel",
      property_usage_type: usage,
      build_status: hasImprovement ? "Improved" : "VacantLand",
    };
  }
  // Unimproved vacant land (LUC 100, or an unmapped R-class LUC with no improvement) is a LandParcel: lexicon #238 lists
  // VacantLand among property_type's deprecated values, and its property_has_address rule lets only a LandParcel carry a
  // street with no house number (Option A below). Nothing is lost: build_status stays VacantLand and the usage is kept.
  // A vacant-coded parcel with a building (card or building value) keeps its type.
  const landRetyped = cls.property_type === "VacantLand" && !hasImprovement;
  if (landRetyped) cls.property_type = "LandParcel";
  const style = resCards.length ? txt(resCards[0]["Style"]).toUpperCase() : "";
  const styled = STYLE_PROPERTY[style] && cls.property_usage_type === "Residential" && cls.build_status === "Improved";
  if (styled) {
    Object.assign(cls, STYLE_PROPERTY[style]);
  }
  // Where the classification was read from: the LUC and the class (the year's Property Class, else the summary's
  // Class), the improvement data when a type or status depends on it, and the residential style it overrides with.
  const classFrom = [[current, "LUC"], txt(current["Property Class"]) ? [current, "Property Class"] : [summary, "Class"]];
  const improvementFrom = [
    [current, "Appraised Building Value"],
    ...resCards.map((c) => [c, "Card"]),
    ...comCards.map((c) => [c, "Card"]),
  ];
  const byImprovement = luc === "614" || !(luc && LUC[luc]) || LUC[luc].property_type == null || LUC[luc].build_status == null;
  const accessoryFrom = (layouts.accessories || []).flatMap((a) => (a.rows || []).map((r) => [r, "Description"]));
  const clsFrom = (field) => [
    ...classFrom,
    ...((byImprovement && ["property_type", "build_status"].includes(field)) || (landRetyped && field === "property_type") ? improvementFrom : []),
    ...(luc === "614" ? [...improvementFrom, ...accessoryFrom] : []),
    ...(styled && field in STYLE_PROPERTY[style] ? [[resCards[0], "Style"]] : []),
  ];

  const builtYears = [...resCards, ...comCards].map((c) => toInt(c["Year Built"])).filter((y) => y && y > 1000);
  const livable = resCards.map((c) => toInt(c["Res Sq Ft"]) || 0).reduce((a, b) => a + b, 0);
  const commercialArea = comCards.map((c) => toInt(c["Sqft"]) || 0).reduce((a, b) => a + b, 0);

  const property = {
    ...prov(),
    parcel_identifier: pageParcel,
    property_type: cls.property_type,
    property_usage_type: cls.property_usage_type,
    build_status: cls.build_status,
    structure_form: cls.structure_form || null,
    ownership_estate_type: cls.ownership_estate_type || null,
    number_of_units_type: cls.number_of_units_type || null,
    number_of_units: cls.number_of_units || null,
    property_legal_description_text: null,
    subdivision: txt(summary["SubdivisionName"]) || null,
    property_structure_built_year: builtYears.length ? Math.min(...builtYears) : null,
    livable_floor_area: livable >= 10 ? String(livable) : null,
    total_area: commercialArea >= 10 ? String(commercialArea) : null,
  };
  // A condo whose situs (the postal address) has no unit, e.g. a townhouse or detached condo with its own house number
  // (Cobb's address points carry no unit either): decision of 22 Dec, as Clark (#997). The address is written without a
  // unit and the condo markers the lexicon's property_has_address rule ties to a unit are held: ownership_estate_type
  // Condominium (and the like) and the ApartmentUnit / Loft structure_form Cobb derives from the LUC or style. Logged as
  // "[cobb] condo_estate_held_no_unit". property_type and usage stay as the source says; a property_type Unit is not
  // changed (it still needs a unit).
  {
    const s0 = streetParts(txt(summary["PropertyAddress"]) || txt(seedAddr.full_address || seedAddr.unnormalized_address) || null, undefined, layerBuildingDesignation(pageParcel), property.property_type === "LandParcel");
    if (!s0.reason && !s0.fields.unit_identifier && property.property_type !== "Unit" && LEXICON_NEEDS_UNIT(property)) {
      if (["Condominium", "Cooperative", "Timeshare", "NonWarrantableCondo"].includes(property.ownership_estate_type)) property.ownership_estate_type = null;
      if (["ApartmentUnit", "Loft"].includes(property.structure_form)) property.structure_form = null;
      console.log("[cobb] condo_estate_held_no_unit");
    }
  }
  const classFields = ["property_type", "property_usage_type", "build_status", "structure_form", "ownership_estate_type", "number_of_units_type", "number_of_units"];
  writeJSON("property.json", property, {
    parcel_identifier: at(summary, "ParcelNumber"),
    ...Object.fromEntries(classFields.map((f) => [f, elementsOf(clsFrom(f))])),
    subdivision: at(summary, "SubdivisionName"),
    property_structure_built_year: elementsOf([...resCards, ...comCards].map((c) => [c, "Year Built"])),
    livable_floor_area: elementsOf(resCards.map((c) => [c, "Res Sq Ft"])),
    total_area: elementsOf(comCards.map((c) => [c, "Sqft"])),
  });
  writeJSON("parcel.json", { ...prov(), parcel_identifier: pageParcel });

  // ---- situs address (county_name only once the lexicon enum has it; see COUNTY_NAME) ----
  const situs = txt(summary["PropertyAddress"]) || txt(seedAddr.full_address || seedAddr.unnormalized_address) || null;
  const district = txt(summary["TaxDistrict"]); // "(4) MARIETTA"
  const dm = district.match(/^\(([^)]+)\)\s*(.*)$/);
  const districtCode = dm ? dm[1] : null;
  const districtName = dm ? txt(dm[2]) : district || null;
  // The lexicon wants a structured site address (lexicon #238: a normalized_address, linked by property_has_address).
  // The Seed's address.json stays unnormalized and unchanged (it fixes the property CID) and is no class of the County
  // group since #238, so data/address.json is never written (the glued handler would link the Seed address for it);
  // the structured address is a new entity, address_1. A condo-like property (shared rules' unitRequired, the
  // parcel-local part) whose situs has no unit gets UNIT_REQUIRED_NOT_FOUND, where the lexicon also refuses
  // property_has_address without unit_identifier (LEXICON_NEEDS_UNIT). A whole apartment complex (property_type
  // Apartment, MultiFamily5Plus) keeps its valid link. The county-wide part (several homes at one street address) needs
  // the whole county; not applied here.
  // A situs the rules cannot repair: decision of 18 Dec (option A) as far as the live schema allows.
  // property_to_normalized_address needs a street name on every address and a street number unless the property is a
  // LandParcel, so a LandParcel whose street is known without its number ("0 SAMPLE RD") gets address_1 with
  // street_number null; any other such parcel gets no address_1 and no property_has_address. Nothing is invented. The
  // outcome is logged as one "[cobb] address <outcome>" line.
  let { fields: situsFields, reason: situsReason } = streetParts(situs, undefined, layerBuildingDesignation(pageParcel), property.property_type === "LandParcel");
  if (
    !situsReason &&
    !situsFields.unit_identifier &&
    unitRequired({ propertyType: property.property_type, ownershipEstateType: property.ownership_estate_type, structureForm: property.structure_form }) &&
    LEXICON_NEEDS_UNIT(property)
  ) {
    situsReason = "UNIT_REQUIRED_NOT_FOUND";
  }
  const partial = !!situsReason && situsReason !== "UNIT_REQUIRED_NOT_FOUND" && property.property_type === "LandParcel" &&
    !!situsFields.street_name && !LEXICON_NEEDS_UNIT(property);
  console.log(`[cobb] address ${!situsReason ? "repaired" : partial ? `partial ${situsReason}` : `not_written ${situsReason}`}`);
  if (!situsReason || partial) {
    const f = { ...ADDRESS_NULLS, ...situsFields };
    // The structured fields are parsed from the summary's PropertyAddress (when the situs came from the page).
    const situsFrom = txt(summary["PropertyAddress"]) ? at(summary, "PropertyAddress") : [];
    writeJSON("address_1.json", {
      ...prov(),
      ...f,
      ...(COUNTY_NAME ? { county_name: COUNTY_NAME } : {}),
      state_code: f.state_code || "GA",
      country_code: "US",
      municipality_name: districtCity(districtCode),
    }, {
      ...Object.fromEntries(Object.keys(situsFields).map((k) => [k, situsFrom])),
      state_code: f.state_code ? situsFrom : [],
      municipality_name: at(summary, "TaxDistrict"),
    });
    writeRel("relationship_property_address_1.json", "property.json", "address_1.json");
  }
  // ---- location (lexicon #238: township, range, section and block moved off the address) ----
  // The report gives none of them. The assessor layer gives the plat's block (BLOCK) and lot number (LOTNUM).
  // Township, range and section stay null: Georgia is not surveyed in townships (its land lot and district are
  // the first digits of the PIN, not these fields).
  const layer = readAssessorLayer(pageParcel, warn);
  const lv = (layer && layer.values) || {};
  writeJSON("location.json", {
    ...prov(), township: null, range: null, section: null, block: lv.block ?? null,
    ...(lv.lot != null ? { lot: lv.lot } : {}),
  });
  if (lv.block != null) mapLayer("location", "block", layer.from.block);
  if (lv.lot != null) mapLayer("location", "lot", layer.from.lot);
  writeRel("relationship_property_location.json", "property.json", "location.json");

  // ---- lot ----
  // The report's Acres and LandSquareFootage when above 0. When the report prints Acres 0 (or nothing), the assessor
  // layer's ACRES when above 0. A report value is never replaced; a layer ACRES that is not the report's Acres (cut
  // to its 3 decimals) is only noted (source_payload warnings).
  const pageAcres = toNum(summary["Acres"]);
  const landSf = toInt(summary["LandSquareFootage"]);
  const acres = pageAcres && pageAcres > 0 ? pageAcres : lv.acres ?? null;
  const lotFrom = { acres: pageAcres && pageAcres > 0 ? "page" : acres != null ? LAYER : null };
  if (pageAcres && pageAcres > 0 && lv.acres != null && Math.floor(lv.acres * 1000 + 1e-9) / 1000 !== pageAcres) {
    warn(`${LAYER}.ACRES`, `${lv.acres} (report Acres ${pageAcres})`, "differs from the report; the report's value kept");
  }
  const lotFx = layouts.lot || {};
  const lot = {
    ...prov(),
    lot_type: acres && acres > 0 ? (acres > 0.25 ? "GreaterThanOneQuarterAcre" : "LessThanOrEqualToOneQuarterAcre") : null,
    lot_length_feet: null,
    lot_width_feet: null,
    lot_area_sqft: landSf && landSf > 0 ? landSf : null,
    lot_size_acre: acres && acres > 0 ? acres : null,
    landscaping_features: null,
    view: null,
    fencing_type: lotFx.fencing_type || null,
    fence_height: null,
    fence_length: null,
    driveway_material: null,
    driveway_condition: null,
    lot_condition_issues: null,
  };
  if (lotFx.paving_type) {
    lot.paving_type = lotFx.paving_type;
    if (lotFx.paving_area_sqft) lot.paving_area_sqft = lotFx.paving_area_sqft;
  }
  // An all-null lot says nothing; Cobb prints Acres 0 / LandSquareFootage 0
  // on most residential parcels.
  const lotFacts = Object.entries(lot).filter(([k, v]) => !["source_http_request", "request_identifier"].includes(k) && v != null);
  if (lotFacts.length) {
    // A value from the layer is mapped from the layer's row (mapLayer, below), not from a page element.
    writeJSON("lot.json", lot, {
      lot_type: lotFrom.acres === "page" ? at(summary, "Acres") : [],
      lot_size_acre: lotFrom.acres === "page" ? at(summary, "Acres") : [],
      lot_area_sqft: at(summary, "LandSquareFootage"),
      ...sourcesOf(lotFx),
    });
    if (lotFrom.acres === LAYER) ["lot_size_acre", "lot_type"].forEach((f) => mapLayer("lot", f, layer.from.acres));
  }

  // ---- tax (one per year on the page) ----
  sortedYears.forEach((y) => {
    const { appr = {}, asmt = {} } = years.get(y);
    const tax = {
      ...prov(),
      tax_year: y,
      property_building_amount: money(appr["Appraised Building Value"]),
      property_land_amount: money(appr["Appraised Land"]),
      monthly_tax_amount: null,
      period_start_date: null,
      period_end_date: null,
    };
    const mv = money(appr["Total Appraised Value"]);
    if (mv != null) tax.property_market_value_amount = mv;
    const av = money(asmt["Total Assessed Value"]);
    if (av != null) tax.property_assessed_value_amount = av;
    writeJSON(`tax_${y}.json`, tax, {
      tax_year: elementsOf([appr, "Year"], [asmt, "Year"]),
      property_building_amount: at(appr, "Appraised Building Value"),
      property_land_amount: at(appr, "Appraised Land"),
      property_market_value_amount: at(appr, "Total Appraised Value"),
      property_assessed_value_amount: at(asmt, "Total Assessed Value"),
    });
  });

  // ---- taxing district of the current year ----
  if (districtName && sortedYears.length) {
    const jtype = districtType(districtCode, districtName);
    if (!jtype) warn("TaxDistrict", district, "unmapped tax district type; jurisdiction_type null");
    writeJSON("tax_jurisdiction.json", { ...prov(), jurisdiction_name: districtName, jurisdiction_type: jtype }, {
      jurisdiction_name: at(summary, "TaxDistrict"),
      jurisdiction_type: at(summary, "TaxDistrict"),
    });
    writeRel(`relationship_tax_${sortedYears[0]}_has_tax_jurisdiction.json`, `tax_${sortedYears[0]}.json`, "tax_jurisdiction.json");
  }

  // ---- sales, deeds, deed documents, buyers ----
  const salesSec = page.section("Sales Information");
  const sales = salesSec ? page.grid(salesSec.find("table[id$='gvwSales']").first(), true).rows : [];
  const personKeys = new Map();
  const companyKeys = new Map();
  let personN = 0;
  let companyN = 0;
  const partyFile = (p) => {
    if (p.type === "company") {
      const key = p.name.toUpperCase();
      if (!companyKeys.has(key)) {
        companyN += 1;
        companyKeys.set(key, `company_${companyN}.json`);
        writeJSON(`company_${companyN}.json`, { ...prov(), name: p.name, sunbiz_document_number: null }, { name: at(p, "name") });
      }
      return companyKeys.get(key);
    }
    const key = [p.first_name, p.middle_name, p.last_name, p.suffix_name].join("|");
    if (!personKeys.has(key)) {
      personN += 1;
      personKeys.set(key, `person_${personN}.json`);
      writeJSON(`person_${personN}.json`, {
        ...prov(),
        birth_date: null,
        first_name: p.first_name,
        last_name: p.last_name,
        middle_name: p.middle_name || null,
        prefix_name: null,
        suffix_name: p.suffix_name || null,
        us_citizenship_status: null,
        veteran_status: null,
      }, Object.fromEntries(["first_name", "last_name", "middle_name", "suffix_name"].map((k) => [k, at(p, "name")])));
    }
    return personKeys.get(key);
  };

  const owner = owners.owner || null;
  const saleParties = owners.sales_parties || [];
  const normName = (s) => txt(s).toUpperCase().replace(/[^A-Z0-9&]/g, "");
  // Latest sale by date; the current owner is linked through it when the
  // latest grantee is the current owner (a 40-character grantee may be a
  // prefix of the owner's full name).
  let latestIdx = -1;
  sales.forEach((r, i) => {
    const d = isoDate(r["Sale Date"]);
    if (d && (latestIdx < 0 || d > isoDate(sales[latestIdx]["Sale Date"]))) latestIdx = i;
  });
  let ownerLinkedVia = null;
  if (owner && latestIdx >= 0) {
    const g = normName(sales[latestIdx]["Grantee"]);
    const o = normName(owner.full_name);
    if (g && o && (o === g || (g.length >= 30 && o.startsWith(g)))) ownerLinkedVia = latestIdx;
  }

  const linkedOwnerFiles = [];
  sales.forEach((r, i) => {
    const n = i + 1;
    const date = isoDate(r["Sale Date"]);
    if (!date) {
      warn("Sale Date", r["Sale Date"], "unparseable sale date; sale kept raw only");
      return;
    }
    const sh = { ...prov(), ownership_transfer_date: date };
    const price = money(r["Sale Price"]);
    if (price != null) sh.purchase_price_amount = price;
    const validity = txt(r["Sales Validity"]).toUpperCase();
    if (validity === "VALID SALE") sh.sale_type = "TypicallyMotivated";
    else if (validity) warn("Sales Validity", validity, "unmapped sales validity; kept raw");
    writeJSON(`sales_history_${n}.json`, sh, {
      ownership_transfer_date: at(r, "Sale Date"),
      purchase_price_amount: at(r, "Sale Price"),
      sale_type: at(r, "Sales Validity"),
    });

    const instr = txt(r["Instrument"]).toUpperCase();
    const book = txt(r["Deed Book"]);
    const page = txt(r["Deed Page"]);
    if (instr && !DEED_TYPE[instr]) warn("Instrument", instr, "unmapped instrument code; deed_type omitted, kept raw");
    if (book || page || instr) {
      const deed = { ...prov() };
      if (DEED_TYPE[instr]) deed.deed_type = DEED_TYPE[instr];
      if (book) deed.book = book;
      if (page) deed.page = page;
      writeJSON(`deed_${n}.json`, deed, { deed_type: at(r, "Instrument"), book: at(r, "Deed Book"), page: at(r, "Deed Page") });
      writeRel(`relationship_sales_history_${n}_has_deed_${n}.json`, `sales_history_${n}.json`, `deed_${n}.json`);
      const linkAt = (r.__links || []).findIndex((h) => /cobbsuperiorcourtclerk\.com\/Document\//i.test(h));
      const link = linkAt >= 0 ? r.__links[linkAt] : undefined;
      if (link) {
        writeJSON(`file_${n}.json`, {
          ...prov(),
          document_type: DEED_FILE_TYPE[instr] || null,
          file_format: null,
          ipfs_url: null,
          name: `Cobb County deed book ${book} page ${page}`,
          // The page's own href, with any character a URI path does not allow (a stray "\" or "]" in the book)
          // percent-encoded; the host is fixed, so "[" and "]" can only be path characters here.
          original_url: link.replace(/[^A-Za-z0-9\-._~:/?#@!$&'()*+,;=%]/g, (c) => encodeURIComponent(c)),
        }, {
          document_type: at(r, "Instrument"),
          name: elementsOf([r, "Deed Book"], [r, "Deed Page"]),
          original_url: at(r.__links, linkAt),
        });
        writeRel(`relationship_deed_${n}_has_file_${n}.json`, `deed_${n}.json`, `file_${n}.json`);
      }
    }

    // Buyers: on the sale that made the current owner, the grantee is the owner's
    // name line, so the parties parsed from that full name are used (they complete
    // a grantee cut at 40 characters). Co-owners on a second owner line are not
    // named on the sale and are not added as its buyers. Other sales use the grantee string.
    const sp = saleParties.find((s) => s.index === n) || { grantee_parties: [] };
    const ownerNameParties = owner && (owner.full_name_parties || owner.parties);
    const parties = ownerLinkedVia === i && ownerNameParties && ownerNameParties.length ? ownerNameParties : sp.grantee_parties || [];
    // Those owner parties are this sale's grantee, completed: the Grantee cell names them too.
    if (parties === ownerNameParties) parties.forEach((p) => note(p, "name", [p, "name"], [r, "Grantee"]));
    parties.forEach((p) => {
      const f = partyFile(p);
      if (f.startsWith("person_")) writeRel(`relationship_sales_history_${n}_has_person_${f.match(/\d+/)[0]}.json`, `sales_history_${n}.json`, f);
      else writeRel(`relationship_sales_history_${n}_has_company_${f.match(/\d+/)[0]}.json`, `sales_history_${n}.json`, f);
    });
  });

  // Owner parties carry the owner's mailing address: every owner party when the
  // latest sale made the current owner (co-owners not named on that sale are
  // written here, with the mailing address, and not as buyers), otherwise the
  // owner parties written as buyers on an earlier sale.
  if (owner) {
    (owner.parties || []).forEach((p) => {
      const key = p.type === "company" ? p.name.toUpperCase() : [p.first_name, p.middle_name, p.last_name, p.suffix_name].join("|");
      let f = p.type === "company" ? companyKeys.get(key) : personKeys.get(key);
      if (!f && ownerLinkedVia !== null) f = partyFile(p);
      if (f) linkedOwnerFiles.push(f);
    });
  }

  // ---- owner mailing address, linked to the owner parties written above ----
  if (owner && linkedOwnerFiles.length && owner.mailing_address && (owner.mailing_address.line_1 || owner.mailing_address.city_state_zip)) {
    const ma = owner.mailing_address;
    // lexicon #238: a normalized_address. The street line split by the shared rules when they parse it (a PO box or a
    // line they cannot split keeps no street part; a second line is not read), city, state and ZIP from the city line.
    const street = ma.line_1 ? parseAddress(ma.line_1, { city: null, state: null }) : { status: "reason" };
    const streetFields = street.status === "parsed" ? street.fields : {};
    const mailing = { ...prov(), ...ADDRESS_NULLS, ...streetFields };
    const add = (k, v) => { if (!mailing[k] && v) mailing[k] = v; };
    if (ma.city && /^[A-Z\s\-']+$/.test(ma.city)) add("city_name", ma.city);
    if (ma.state && /^[A-Z]{2}$/.test(ma.state)) add("state_code", ma.state);
    if (ma.zip && /^\d{5}$/.test(ma.zip)) add("postal_code", ma.zip);
    if (ma.zip4 && /^\d{4}$/.test(ma.zip4)) add("plus_four_postal_code", ma.zip4);
    mailing.country_code = ma.state ? "US" : null;
    const cityLine = at(ma, "city_state_zip");
    const lineFrom = elementsOf([ma, "line_1"]);
    writeJSON("mailing_address_1.json", mailing, {
      ...Object.fromEntries(Object.keys(streetFields).map((k) => [k, lineFrom])),
      city_name: cityLine,
      state_code: cityLine,
      postal_code: cityLine,
      plus_four_postal_code: cityLine,
      country_code: cityLine,
    });
    [...new Set(linkedOwnerFiles)].forEach((f) => {
      const kind = f.startsWith("person_") ? "person" : "company";
      const num = f.match(/\d+/)[0];
      writeRel(`relationship_${kind}_${num}_has_mailing_address_1.json`, f, "mailing_address_1.json");
    });
  }

  // ---- layouts and structures ----
  let layoutN = 0;
  const writeLayout = (l) => {
    layoutN += 1;
    const name = `layout_${layoutN}.json`;
    writeJSON(name, { ...prov(), ...l }, sourcesOf(l));
    return { name, n: layoutN };
  };
  const structByCard = new Map((structures.structures || []).map((s) => [s.card, s.structure]));
  let structN = 0;
  (layouts.buildings || []).forEach((b) => {
    const bl = writeLayout(b.layout);
    (b.children || []).forEach((ch) => {
      const cl = writeLayout(ch.layout);
      writeRel(`relationship_layout_${bl.n}_has_layout_${cl.n}.json`, bl.name, cl.name);
    });
    if (b.kind === "residential" && structByCard.has(b.card)) {
      structN += 1;
      writeJSON(`structure_${structN}.json`, { ...prov(), ...structByCard.get(b.card) }, sourcesOf(structByCard.get(b.card)));
      writeRel(`relationship_layout_${bl.n}_has_structure_${structN}.json`, bl.name, `structure_${structN}.json`);
    }
  });
  (layouts.loose_accessories || []).forEach((a) => writeLayout(a.layout));

  // ---- permits listed by the assessor ----
  const permitSec = page.section("Permits");
  const permits = permitSec ? page.grid(permitSec.find("table[id$='gvwPermits']").first(), true).rows : [];
  let permitN = 0;
  permits.forEach((r) => {
    const purpose = txt(r["Purpose"]).toUpperCase();
    const def = PERMIT_PURPOSE[purpose];
    if (!def) warn("Permit Purpose", purpose || "(blank)", "unmapped permit purpose; improvement_type null, kept raw");
    else if (def.unmapped) warn("Permit Purpose", purpose, "no lexicon improvement type; improvement_type null, kept raw");
    permitN += 1;
    let itype = def ? def.improvement_type : null;
    if (purpose === "NEW BLDG") itype = (classCode || "").startsWith("R") ? "ResidentialConstruction" : "CommercialConstruction";
    writeJSON(`property_improvement_${permitN}.json`, {
      ...prov(),
      permit_number: txt(r["Number"]) || null,
      permit_issue_date: isoDate(r["Date"]),
      improvement_type: itype,
      improvement_action: def ? def.improvement_action : null,
      improvement_status: "Permitted",
      completion_date: null,
      contractor_type: "Unknown",
      permit_required: true,
    }, {
      permit_number: at(r, "Number"),
      permit_issue_date: at(r, "Date"),
      improvement_type: elementsOf([r, "Purpose"], purpose === "NEW BLDG" ? classFrom : []),
      improvement_action: at(r, "Purpose"),
    });
  });

  // ---- sidecar: every parsed page fact, gaps and raw codes ----
  const appeals = (() => {
    const sec = page.section("Appeals");
    return sec ? page.grid(sec.find("table").first(), true).rows.map(({ __links, ...r }) => r) : [];
  })();
  const notices = (() => {
    const sec = page.section("Notice of Assessment");
    if (!sec) return [];
    return sec
      .find("input[value]")
      .map((i, el) => txt($(el).attr("value")))
      .get()
      .filter(Boolean);
  })();
  // An <img> inside <noscript> is markup to htmlparser2 but text to parse5
  // and browsers (scripting on); it is not a photo or sketch on the page.
  const countImgs = (prefix) => {
    const sec = page.section(prefix);
    return sec ? sec.find("img").filter((i, el) => !$(el).closest("noscript").length).length : 0;
  };
  const stripLinks = (rows) => rows.map(({ __links, ...r }) => r);
  const payload = {
    parser_version: PARSER_VERSION,
    mapping_version: MAPPING_VERSION,
    county: "Cobb",
    state: "GA",
    fips: "13067",
    request_identifier: requestId,
    composite_summary: {
      parcel_number: pageParcel,
      property_address: txt(summary["PropertyAddress"]) || null,
      class_raw: classRaw || null,
      class_code: classCode,
      land_use_code: luc,
      land_use_description: landUseDesc,
      acres: summary["Acres"] ?? null,
      land_square_footage: summary["LandSquareFootage"] ?? null,
      neighborhood: summary["Neighborhood"] || null,
      tax_district: district || null,
      subdivision_name: summary["SubdivisionName"] || null,
    },
    owner: owner
      ? {
          name_line_1: owner.name_line_1,
          name_line_2: owner.name_line_2,
          care_of: owner.care_of,
          mailing_address: owner.mailing_address,
          owner_info_last_updated: owner.owner_info_last_updated,
          other_lines: owner.other_lines || {},
          unparsed: owner.unparsed,
          linked_via_sale: ownerLinkedVia == null ? null : ownerLinkedVia + 1,
        }
      : null,
    assessor_layer: layer
      ? { source: layer.source, rows: layer.rows, lot_size_acre_from: lotFrom.acres }
      : null,
    appraised_values: stripLinks(appraised),
    assessed_values: stripLinks(assessed),
    residential_cards: resCards,
    commercial_cards: comCards,
    additions: layouts.additions || [],
    accessories: layouts.accessories || [],
    layout_raw_kept: layouts.raw_kept || [],
    permits: stripLinks(permits),
    sales: stripLinks(sales).map((s, i) => ({ ...s, grantee_unparsed: (saleParties[i] || {}).grantee_unparsed || [] })),
    appeals,
    notice_of_assessment_years: notices,
    photo_count: countImgs("Photos"),
    sketch_count: countImgs("Sketches"),
    warnings: [
      ...warnings,
      ...(structures.warnings || []),
      ...(layouts.warnings || []),
      ...(utilities.warnings || []),
    ],
  };
  fs.writeFileSync(path.join(DATA_DIR, "source_payload.ndjson"), `${JSON.stringify(payload)}\n`, "utf8");
  payload.warnings.forEach((w) => console.warn(`[cobb ${requestId}] WARN ${w.field}=${w.raw}: ${w.reason}`));
}

main();
