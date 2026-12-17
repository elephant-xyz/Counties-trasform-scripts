// ---- Shared permit transform core (_shared/permit-common/common.js). Generated into each source's handler by
// _shared/permit-common/build.mjs together with one vendor reader (_shared/permit-<vendor>/vendor.js); edit only here.
//
// A vendor reader turns the saved official answer into rows and one row into a normalized permit:
//   { permit_number, types: [text], actions: [text], descriptions: [text], status, applied, issued, finaled,
//     completed, closed, fee, contractor, owner_builder, parcel, address: { line, unit, city, state, zip } }
// This core turns a normalized permit into whole lexicon records for the Property Improvement group:
// property_improvement (every non-deprecated property; null where the lexicon allows it, `fee` and
// `permit_required` are not nullable and are left out when the source does not state them), the contractor as a
// company, the permit's site address (structured with _shared/address-repair), each linked to the request.

const PI_ENUMS = {
  improvement_status: ["Completed", "InProgress", "Planned", "Permitted", "OnHold", "Cancelled", "None"],
  improvement_action: ["New", "Replacement", "Repair", "Alteration", "Addition", "Remove", "Other", "None"],
  contractor_type: ["GeneralContractor", "Specialist", "DIY", "PropertyManager", "Builder", "HandymanService", "Unknown", "None"],
};

// whole record: every non-deprecated property of the class; unknown -> null when the lexicon allows null
function wholeRecord(SKELETONS, cls, values) {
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
}

function cleanText(v) {
  if (v == null) return null;
  if (typeof v === "object") return null;
  const t = String(v).replace(/^"+|"+$/g, "").replace(/\s+/g, " ").trim();
  return t === "" || /^(N\/A|NA|NULL|NONE|-+|\.|0000-00-00|UNKNOWN)$/i.test(t) ? null : t;
}

// One date as YYYY-MM-DD: epoch milliseconds (ArcGIS), ISO text, M/D/YYYY text, YYYYMMDD; 1900..2100 only.
function isoDate(v) {
  if (v == null || v === "") return null;
  let d = null;
  if (typeof v === "number" && Number.isFinite(v)) {
    if (v > 19000101 && v < 21001231 && Number.isInteger(v)) d = `${String(v).slice(0, 4)}-${String(v).slice(4, 6)}-${String(v).slice(6, 8)}`;
    else d = new Date(v).toISOString().slice(0, 10);
  } else {
    const t = String(v).trim();
    let m;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t))) d = `${m[1]}-${m[2]}-${m[3]}`;
    else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t))) d = `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    else if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(t))) d = `${m[1]}-${m[2]}-${m[3]}`;
    else if ((m = /^\/Date\((-?\d+)/.exec(t))) d = new Date(Number(m[1])).toISOString().slice(0, 10);
  }
  if (!d) return null;
  const y = Number(d.slice(0, 4)), mo = Number(d.slice(5, 7)), da = Number(d.slice(8, 10));
  if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || da < 1 || da > 31) return null;
  const back = new Date(Date.UTC(y, mo - 1, da));
  if (back.getUTCMonth() !== mo - 1) return null;
  return d;
}

function money(v) {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[$,\s"]/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

// Permit type text -> improvement_type. First rule that matches the type texts wins; the descriptions are read only
// when no type text matches. Rules name only work a permit text states; anything else stays null.
const TYPE_RULES = [
  [/\b(demo|demolition|demolish|wreck(ing)?|raze)\b/i, "Demolition"],
  [/\b(solar|photo ?voltaic|pv system|pv)\b/i, "Solar"],
  [/\b(swimming pool|pool|spa|hot tub)\b/i, "PoolSpaInstallation"],
  [/\b(fire (alarm|sprinkler|suppression|protection)|sprinkler|fire ?alarm|hood suppression|fire)\b/i, "FireProtectionSystem"],
  [/\b(re-?roof(ing)?|roof(ing)?|shingles?)\b/i, "Roofing"],
  [/\b(fence|fencing)\b/i, "Fencing"],
  [/\b(electric(al)?|elec|service upgrade|ev charger|generator|low voltage)\b/i, "Electrical"],
  [/\b(plumb(ing)?|water heater|backflow|sewer lateral|sewer repair)\b/i, "Plumbing"],
  [/\b(gas( line| piping)?|fuel gas)\b/i, "GasInstallation"],
  [/\b(mechanical|hvac|heating|air condition(ing|er)?|a\/c|furnace|heat pump|boiler|ductwork|mech)\b/i, "MechanicalHVAC"],
  [/\b(window|door|siding|exterior finish|stucco|garage door|board-?ups?)\b/i, "ExteriorOpeningsAndFinishes"],
  [/\b(manufactured home|mobile home|modular home|recreational vehicle)\b/i, "MobileHomeRV"],
  [/\b(irrigation|lawn sprinkler)\b/i, "LandscapeIrrigation"],
  [/\b(screen (room|enclosure)|pool enclosure)\b/i, "ScreenEnclosure"],
  [/\b(shutter|awning|canopy)\b/i, "ShutterAwning"],
  [/\b(dock|seawall|boat ?lift|bulkhead|pier)\b/i, "DockAndShore"],
  [/\b(driveway|curb cut|apron)\b/i, "DrivewayPermit"],
  [/\b(right[- ]of[- ]way|row permit|street cut|excavation|encroachment|sidewalk|obstruction)\b/i, "RightOfWayPermit"],
  [/\b(well)\b/i, "WellPermit"],
  [/\b(grading|land disturb(ance|ing)?|site (work|development|plan|improvement)|erosion|stormwater|earthwork|subdivision infrastructure)\b/i, "SiteDevelopment"],
  [/\b(house mov(e|ing)|structure mov(e|ing)|relocat(e|ion) (of )?(building|structure|house))\b/i, "StructureMove"],
  [/\b(water (tap|connection|meter)|sewer (tap|connection)|utility connection)\b/i, "UtilitiesConnection"],
  [/\b(tree remov(al)?|vegetation)\b/i, "VegetationRemoval"],
  [/\b(rezon(e|ing))\b/i, "Rezoning"],
  [/\b(variance)\b/i, "Variance"],
  [/\b(code (enforcement|violation|case)|violation)\b/i, "CodeViolation"],
  [/\b(complaint)\b/i, "Complaint"],
  [/\b(addition)\b/i, "BuildingAddition"],
  [/\b(new (single[- ]family|sfd|sfr|dwelling|home|house|residen\w*|duplex|townhome|townhouse|multi[- ]family)|single[- ]family (dwelling|detached|attached|residence|home)?,? ?-? ?new|res(idential)? new|new res(idential)?|sfd|sfr)\b/i, "ResidentialConstruction"],
  [/\bresiden\w*\b.*\bnew\b|\bnew\b.*\bresiden\w*\b|\bresiden\w*\b.*\bnew construction\b/i, "ResidentialConstruction"],
  [/\b(commercial|industrial|non-?residential)\b.*\bnew\b|\bnew (commercial|industrial|non-?residential)\b/i, "CommercialConstruction"],
  [/\b(commercial|industrial|tenant (finish|improvement)|non-?residential)\b/i, "CommercialConstruction"],
  [/\b(residential|dwelling|single[- ]family|duplex|townho(me|use)|accessory|deck|porch|garage|carport|shed|patio|basement|remodel|renovat\w*|alteration|interior|repair|building|bldg|structural|foundation|retaining wall|sign|tent|temporary structure)\b/i, "GeneralBuilding"],
];
const ACTION_RULES = [
  [/\b(demo|demolition|demolish|wreck(ing)?|remov(e|al)|raze|abandon)\b/i, "Remove"],
  [/\b(addition|add(ing)? (a |an )?(room|story|bath|bedroom))\b/i, "Addition"],
  [/\b(re-?roof|replace(ment)?|change ?out|tear[- ]off|swap)\b/i, "Replacement"],
  [/\b(repair|fire damage|storm damage|restor(e|ation))\b/i, "Repair"],
  [/\b(alter(ation)?s?|remodel|renovat\w*|interior finish|tenant (finish|improvement)|finish(ed)? basement|conversion|convert|upgrade|modif(y|ication))\b/i, "Alteration"],
  [/\b(new|install(ation)?|construct(ion)?|erect)\b/i, "New"],
];
const STATUS_RULES = [
  [/\b(void(ed)?|withdrawn|cancel+ed|cancel|denied|revoked|rejected|expired|abandoned|inactive|dead|null and void)\b/i, "Cancelled"],
  [/\b(hold|suspend(ed)?|stop work|on hold)\b/i, "OnHold"],
  [/\b(final(ed|ized)?|complete(d)?|closed?|c\.?o\.? issued|certificate of occupancy|occupancy issued|finished)\b/i, "Completed"],
  [/\b(inspection|under construction|in progress|active|open|work in progress)\b/i, "InProgress"],
  [/\b(issued?|approved|permit(ted)? issued|ready to issue|valid)\b/i, "Permitted"],
  [/\b(applied|application|submitted|received|in review|under review|plan review|pending|intake|review|accepted|incomplete|on hold for payment)\b/i, "Planned"],
];

function firstRule(rules, texts) {
  for (const t of texts) {
    if (!t) continue;
    for (const [re, v] of rules) if (re.test(t)) return v;
  }
  return null;
}

// override maps in a source config: { "<regex>": "<enum value>" }, tried before the shared rules
function mapped(map, texts) {
  if (!map) return null;
  for (const t of texts) {
    if (!t) continue;
    for (const [re, v] of Object.entries(map)) if (new RegExp(re, "i").test(t)) return v;
  }
  return null;
}

function classify(norm, CONFIG) {
  const types = (norm.types || []).map(cleanText).filter(Boolean);
  const acts = (norm.actions || []).map(cleanText).filter(Boolean);
  const desc = (norm.descriptions || []).map(cleanText).filter(Boolean);
  const type = mapped(CONFIG.typeMap, types) || firstRule(TYPE_RULES, types) || (CONFIG.typeFromDescription === false ? null : firstRule(TYPE_RULES, desc));
  const action = mapped(CONFIG.actionMap, acts) || firstRule(ACTION_RULES, acts) || firstRule(ACTION_RULES, types) || firstRule(ACTION_RULES, desc);
  const st = cleanText(norm.status);
  let status = st ? mapped(CONFIG.statusMap, [st]) || firstRule(STATUS_RULES, [st]) : null;
  if (!status && CONFIG.statusFromDates !== false) {
    // no status text, or one no rule reads (e.g. "Fees Due"): what the dates state, never more
    if (isoDate(norm.finaled) || isoDate(norm.completed) || isoDate(norm.closed)) status = "Completed";
    else if (isoDate(norm.issued)) status = "Permitted";
  }
  return { type, action, status };
}

// The permit's printed site address as one line for the Seed and for address-repair.
const STATE_CODES = { ALABAMA: "AL", ALASKA: "AK", ARIZONA: "AZ", ARKANSAS: "AR", CALIFORNIA: "CA", COLORADO: "CO", CONNECTICUT: "CT", DELAWARE: "DE", "DISTRICT OF COLUMBIA": "DC", FLORIDA: "FL", GEORGIA: "GA", HAWAII: "HI", IDAHO: "ID", ILLINOIS: "IL", INDIANA: "IN", IOWA: "IA", KANSAS: "KS", KENTUCKY: "KY", LOUISIANA: "LA", MAINE: "ME", MARYLAND: "MD", MASSACHUSETTS: "MA", MICHIGAN: "MI", MINNESOTA: "MN", MISSISSIPPI: "MS", MISSOURI: "MO", MONTANA: "MT", NEBRASKA: "NE", NEVADA: "NV", "NEW HAMPSHIRE": "NH", "NEW JERSEY": "NJ", "NEW MEXICO": "NM", "NEW YORK": "NY", "NORTH CAROLINA": "NC", "NORTH DAKOTA": "ND", OHIO: "OH", OKLAHOMA: "OK", OREGON: "OR", PENNSYLVANIA: "PA", "RHODE ISLAND": "RI", "SOUTH CAROLINA": "SC", "SOUTH DAKOTA": "SD", TENNESSEE: "TN", TEXAS: "TX", UTAH: "UT", VERMONT: "VT", VIRGINIA: "VA", WASHINGTON: "WA", "WEST VIRGINIA": "WV", WISCONSIN: "WI", WYOMING: "WY" };
function stateCode(v, fallback) {
  const t = cleanText(v);
  if (!t) return fallback;
  const u = t.toUpperCase();
  return /^[A-Z]{2}$/.test(u) ? u : STATE_CODES[u] || fallback;
}

// The permit's printed site address as one line for the Seed and for address-repair:
// "<street> [UNIT u], <CITY>, <ST> <ZIP>". A line that already carries ", ST 12345" is used as printed; a line
// "<street>, <city> <zip>" (city and ZIP after one comma) is read as such.
function addressLine(a, state) {
  if (!a) return null;
  let line = cleanText(a.line);
  if (!line) return null;
  if (/,\s*[A-Z]{2},?\s+\d{5}(-\d{4})?$/i.test(line)) return line.replace(/,\s*([A-Za-z]{2}),\s+(\d{5})/, ", $1 $2");
  if (/^[^,]+,\s*[A-Za-z .'-]+,\s*[A-Z]{2}$/.test(line)) return line; // "<street>, <CITY>, <ST>" (no ZIP printed)
  let city = cleanText(a.city);
  let zip = cleanText(a.zip) ? String(cleanText(a.zip)).replace(/\.0$/, "").slice(0, 5) : null;
  const m = /^([^,]+),\s*([A-Za-z .'-]+?)\s*(\d{5})?(\d{4}|-\d{4})?$/.exec(line);
  if (m && /^\d/.test(m[1])) {
    line = m[1].trim();
    city = city || m[2].trim();
    zip = zip || m[3] || null;
  }
  const unit = cleanText(a.unit);
  const street = unit && !line.toUpperCase().includes(unit.toUpperCase()) ? `${line} UNIT ${unit.replace(/^(#|UNIT|APT|STE|SUITE)\s*/i, "")}` : line;
  const st = stateCode(a.state, state);
  const tail = [st, zip && /^\d{5}$/.test(zip) ? zip : null].filter(Boolean).join(" ");
  return city ? `${street}, ${city.toUpperCase()}, ${tail}` : `${street}, ${tail}`;
}

// Entities and relationships of one permit (names as the CLI writes them: <name>.json).
function permitGroup(norm, CONFIG, SKELETONS, parseAddress) {
  const c = classify(norm, CONFIG);
  const finaled = isoDate(norm.finaled);
  const pi = wholeRecord(SKELETONS, "property_improvement", {
    permit_number: cleanText(norm.permit_number),
    improvement_type: c.type,
    improvement_action: c.action,
    improvement_status: c.status,
    application_received_date: isoDate(norm.applied),
    permit_issue_date: isoDate(norm.issued),
    final_inspection_date: finaled,
    completion_date: isoDate(norm.completed),
    permit_close_date: isoDate(norm.closed),
    contractor_type: norm.owner_builder === true ? "DIY" : null,
    is_owner_builder: typeof norm.owner_builder === "boolean" ? norm.owner_builder : null,
    fee: money(norm.fee),
    permit_required: true,
  });
  const entities = [{ name: "property_improvement_1", obj: pi }];
  const relationships = [];
  const rel = (type, from, to) => relationships.push({ type, name: `relationship_${type}_${relationships.filter((r) => r.type === type).length + 1}`, from, to });
  const contractor = cleanText(norm.contractor);
  if (contractor) {
    entities.push({ name: "company_1", obj: wholeRecord(SKELETONS, "company", { name: contractor }) });
    rel("property_improvement_has_contractor", "property_improvement_1", "company_1");
  }
  const line = addressLine(norm.address, CONFIG.state);
  const parsed = line && parseAddress ? parseAddress(line) : { status: "reason", reason: "NO_ADDRESS_TEXT" };
  if (parsed.status === "parsed") {
    // `address` is the class of the lexicon CLI build 230def2 matches; the lexicon published 2026-12-16 renamed it
    // `normalized_address` (no township/range/section/block, adds municipality_name): CONFIG.addressClass selects it.
    const cls = CONFIG.addressClass || "address";
    const base = { ...parsed.fields, county_name: CONFIG.countyName, country_code: "US", route_number: null };
    const obj = cls === "normalized_address" ? { ...base, municipality_name: null } : { ...base, township: null, range: null, section: null, block: null };
    entities.push({ name: cls + "_1", obj });
    rel("property_improvement_has_address", "property_improvement_1", cls + "_1");
  }
  return { entities, relationships, notes: { classify: c, address: parsed.status === "parsed" ? "parsed" : parsed.reason, line } };
}

// The id the seed request asks for: EnerGov body Keyword, else the quoted literal of an `= '<id>'` condition
// (ArcGIS where, Socrata $where, CKAN/CARTO SQL), else a configured query parameter.
function requestedId(req, CONFIG) {
  if (!req) return null;
  const idField = CONFIG.fields && typeof CONFIG.fields.permit_number === "string" ? CONFIG.fields.permit_number : null;
  // JSON POST (EnerGov search: Keyword); the Seed keeps a JSON body as `json`
  let j = req.json && typeof req.json === "object" ? req.json : null;
  if (!j && req.body) {
    try {
      j = JSON.parse(req.body);
    } catch (_) {}
  }
  if (j && j.Keyword) return String(j.Keyword);
  // form POST: CONFIG.idParam names the form field
  if (!j && req.body && CONFIG.idParam) {
    // parsed by hand: the CLI handler sandbox has no URLSearchParams
    for (const part of String(req.body).split("&")) {
      const i = part.indexOf("=");
      const k = i < 0 ? part : part.slice(0, i);
      let v = i < 0 ? "" : part.slice(i + 1);
      try {
        if (decodeURIComponent(k.replace(/\+/g, " ")) !== CONFIG.idParam) continue;
        v = decodeURIComponent(v.replace(/\+/g, " "));
      } catch (_) {
        continue;
      }
      if (v) return v;
    }
  }
  const mv = req.multiValueQueryString || {};
  if (CONFIG.idParam && mv[CONFIG.idParam]) return String(mv[CONFIG.idParam][0]);
  const lit = (m) => m[1].replace(/''/g, "'");
  // a where clause: the literal compared with the permit-number field first, else the first quoted literal
  if (idField) {
    const esc = idField.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp("\\b" + esc + "\\s*=\\s*'((?:[^']|'')*)'", "i");
    // a numeric id field (ArcGIS idType 'number', e.g. OBJECTID) is compared unquoted
    const num = new RegExp("\\b" + esc + "\\s*=\\s*(\\d+)\\b", "i");
    for (const vals of Object.values(mv))
      for (const v of vals) {
        const m = re.exec(String(v));
        if (m) return lit(m);
        const n = num.exec(String(v));
        if (n) return n[1];
      }
  }
  for (const vals of Object.values(mv))
    for (const v of vals) {
      const m = /=\s*'((?:[^']|'')*)'/.exec(String(v));
      if (m) return lit(m);
    }
  return null;
}

// Pick the row the request asked for (exactly one) and normalize it.
// select: the permit a seed-driven group is for (captures.json `permit`); else the one the request names
function theRecord(VENDOR, text, req, CONFIG, select) {
  const want = select != null ? select : requestedId(req, CONFIG);
  const rows = VENDOR.rows(text, CONFIG);
  const norm = rows.map((r) => VENDOR.normalize(r, CONFIG));
  const key = (s) => String(s == null ? "" : s).trim().toUpperCase();
  const hit = want == null ? norm : norm.filter((n) => key(n.permit_number) === key(want));
  if (hit.length === 0) throw new Error(`answer has no permit ${want} (${rows.length} rows)`);
  // several rows for one permit (one per fee or per contractor): the first row's values
  return hit[0];
}

// Table-shaped answers (ArcGIS features, Socrata/CKAN/CARTO rows): the config names the field(s) of each role.
//   fields: { permit_number, parcel, address | address_number+address_predir+address_street+address_suffix+address_postdir,
//     address_unit, city, state, zip, type: [..], action: [..], description: [..], status, applied, issued, finaled,
//     completed, closed, fee, contractor: [..], owner_builder }
function tableNormalize(rec, CONFIG) {
  const F = CONFIG.fields || {};
  const list = (role) => (F[role] == null ? [] : Array.isArray(F[role]) ? F[role] : [F[role]]);
  const val = (name) => (rec && Object.prototype.hasOwnProperty.call(rec, name) ? rec[name] : null);
  const first = (role) => {
    for (const n of list(role)) {
      const v = val(n);
      if (v != null && (typeof v !== "string" || cleanText(v) != null)) return v;
    }
    return null;
  };
  const texts = (role) => list(role).map((n) => cleanText(val(n))).filter(Boolean);
  let line = cleanText(first("address"));
  if (!line && list("address_street").length) {
    const num = cleanText(first("address_number"));
    const parts = [num && String(num).replace(/\.0$/, ""), cleanText(first("address_predir")), cleanText(first("address_street")), cleanText(first("address_suffix")), cleanText(first("address_postdir"))].filter(Boolean);
    line = parts.length >= 2 ? parts.join(" ") : null;
  }
  const ob = first("owner_builder");
  return {
    permit_number: cleanText(first("permit_number")),
    types: texts("type"),
    actions: texts("action"),
    descriptions: texts("description"),
    status: cleanText(first("status")),
    applied: first("applied"),
    issued: first("issued"),
    finaled: first("finaled"),
    completed: first("completed"),
    closed: first("closed"),
    fee: first("fee"),
    contractor: texts("contractor")[0] || null,
    owner_builder: ob == null ? null : /^(y|yes|true|1)$/i.test(String(ob).trim()) ? true : /^(n|no|false|0)$/i.test(String(ob).trim()) ? false : null,
    parcel: cleanText(first("parcel")),
    address: { line, unit: cleanText(first("address_unit")), city: cleanText(first("city")), state: cleanText(first("state")), zip: cleanText(first("zip")) },
  };
}
