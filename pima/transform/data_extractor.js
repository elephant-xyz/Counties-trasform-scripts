/*
  Pima County, AZ appraisal transform (scripts mode, Elephant CLI 2).
  Input:  input.json = {"ParcelDetails": {source_http_request, response}} from
          counties/pima/flow.json (POST AssessorSiteData/api/get/parceldetails).
  Output: data/*.json, the County group plus address.json and parcel.json for the Seed group.
  A source value with no lexicon mapping is left out of the record and reported on
  stderr as "unmapped <field> <value>"; it never aborts the parcel.
*/
const fs = require("fs");
const path = require("path");
const useCodeSpt = require(path.join(__dirname, "pimaUseCodes.js"));

const capture = JSON.parse(fs.readFileSync("input.json", "utf8")).ParcelDetails;
const src = capture.response;
const seed = JSON.parse(fs.readFileSync("property_seed.json", "utf8"));
const requestIdentifier = seed.request_identifier || seed.parcel_id;

// Only method, url, json/body and content-type: the capture's User-Agent never reaches a record.
const raw = capture.source_http_request;
const request = { method: raw.method, url: raw.url };
for (const key of ["multiValueQueryString", "json", "body"]) if (raw[key] != null) request[key] = raw[key];
const contentType = raw.headers && (raw.headers["content-type"] || raw.headers["Content-Type"]);
if (contentType) request.headers = { "content-type": contentType };

const warn = (field, value) => console.error(`unmapped ${field} ${JSON.stringify(value)}`);
const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : null);
const int = (value) => (Number.isFinite(Number(value)) && value !== null && value !== "" ? Math.round(Number(value)) : null);
const date = (value) => {
  const day = typeof value === "string" ? value.slice(0, 10) : null;
  return day && /^\d{4}-\d{2}-\d{2}$/.test(day) && day > "1800" ? day : null;
};
const mapped = (table, field, value) => {
  if (text(value) == null) return null;
  if (value.trim() in table) return table[value.trim()];
  warn(field, value);
  return null;
};

fs.mkdirSync("data", { recursive: true });
const write = (name, record) => {
  fs.writeFileSync(path.join("data", `${name}.json`), JSON.stringify(
    { source_http_request: request, request_identifier: requestIdentifier, ...record }, null, 2));
};
// Property links use the CLI's own stem (relationship_property_<to>), so its generated copy is the same file.
const link = (from, to) =>
  fs.writeFileSync(path.join("data", `relationship_${from}_${from === "property" ? "" : "has_"}${to}.json`),
    JSON.stringify({ from: { "/": `./${from}.json` }, to: { "/": `./${to}.json` } }, null, 2));

// ---- Property: use code -> lexicon type via the Assessor's secondary property type (Spt).
const info = src.PropertyInfo || {};
const useCode = text(info.ParcelUse);
const useDesc = text(info.ParcelUseDesc) || "";
const res = src.ResidentialChar && typeof src.ResidentialChar === "object" ? src.ResidentialChar : null;
const values = (src.NoticedValuationData || []).slice().sort((a, b) => b.TaxYear - a.TaxYear);
const improved = values.length ? Number(values[0].ImpFCV) > 0 : null;
const tylerRes = (src.TylerResidentialDetail || [])[0];
const commercial = src.TylerCommercialDetail || [];

const vacantUsage = () =>
  /INDUSTRIAL/.test(useDesc) ? "Industrial" : /COMMERCIAL/.test(useDesc) ? "Commercial"
    : /RESIDENTIAL|CONDOMINIUM|MFD|INCOMPLETE/.test(useDesc) ? "Residential" : null;
const building = () => (improved ? "Building" : "LandParcel");
const condoType = () =>
  res && res.PropertyType === "Townhome" ? "Townhouse" : res && /Condo/i.test(res.PropertyType || "") ? "Condominium" : "Unit";
const governmentUsage = () => (/PARK|RECREATION/.test(useDesc) ? "ForestParkRecreation"
  : /MILITARY/.test(useDesc) ? "Military" : /SCHOOL/.test(useDesc) ? "PublicSchool" : "GovernmentProperty");
// Spt -> [property_type, property_usage_type]; functions read the use description or the record.
const SPT = {
  20: ["SingleFamily", "Residential"], 21: ["Duplex", "Residential"],
  22: () => [/TRIPLEX/.test(useDesc) ? "3Units" : /FOURPLEX/.test(useDesc) ? "4Units" : "MultipleFamily", "Residential"],
  23: ["MultipleFamily", "Residential"], 24: ["MultiFamilyMoreThan10", "Residential"],
  25: () => [condoType(), "Residential"], 26: ["MiscellaneousResidential", "Residential"],
  27: ["ManufacturedHousing", "Residential"], 28: ["ManufacturedHousing", "Residential"],
  29: ["ManufacturedHousing", "Residential"], 30: () => [building(), "MobileHomePark"],
  31: () => [/^SFR /.test(useDesc) ? "SingleFamily" : "MiscellaneousResidential", "Residential"],
  33: ["MiscellaneousResidential", "Residential"], 35: ["Timeshare", "Residential"],
  39: () => [building(), /COMMON AREA|OPEN SPACE|ROADWAY|REC AREA|CLUB\/REC|CA PARCELED|CA W|CA NO/.test(useDesc)
    ? "ResidentialCommonElementsAreas" : "Residential"],
  40: () => [building(), "RetailStore"], 41: () => [building(), "RetailStore"], 42: () => [building(), "DepartmentStore"],
  43: () => [building(), "ShoppingCenterCommunity"], 44: () => [building(), "OfficeBuilding"],
  45: () => [building(), /HOSPITAL/.test(useDesc) ? "PrivateHospital" : "MedicalOffice"],
  46: () => ["Unit", /MEDICAL/.test(useDesc) ? "MedicalOffice" : "OfficeBuilding"],
  47: () => [building(), "FinancialInstitution"], 48: () => [building(), "ServiceStation"],
  49: () => [building(), "AutoSalesRepair"], 50: () => [building(), "Restaurant"], 51: () => [building(), "GolfCourse"],
  52: () => [building(), "Theater"], 53: () => [building(), "Entertainment"], 54: () => [building(), "AutoSalesRepair"],
  55: () => [building(), "Commercial"], 56: () => [building(), "Hotel"], 57: () => [building(), "Hotel"],
  58: () => [building(), "Recreational"], 59: () => [building(), "Warehouse"], 60: () => [building(), "NurseryGreenhouse"],
  61: () => [building(), "HomesForAged"], 62: () => [building(), "Commercial"], 63: () => [building(), "PrivateSchool"],
  69: () => [building(), "Commercial"], 70: () => [building(), "Industrial"], 71: () => [building(), "Warehouse"],
  72: () => [building(), "MineralProcessing"], 73: () => [building(), "Warehouse"], 75: () => ["Unit", "Warehouse"],
  80: () => [building(), "Agricultural"], 81: () => [building(), "OrchardGroves"], 82: () => [building(), "Agricultural"],
  83: () => [building(), "GrazingLand"], 90: () => [building(), "Utility"],
  92: () => [improved ? "Building" : "VacantLand", governmentUsage()],
  98: () => [building(), /COMMON AREA/.test(useDesc) ? "ResidentialCommonElementsAreas" : "GovernmentProperty"],
};
for (let vacant = 0; vacant <= 10; vacant += 1) SPT[vacant] = () => ["VacantLand", vacantUsage()];
const spt = useCode != null ? useCodeSpt[useCode] : undefined;
const rule = SPT[spt];
let [propertyType, usageType] = rule ? (typeof rule === "function" ? rule() : rule) : [null, null];
if (!rule) warn("PropertyInfo.ParcelUse", `${useCode} (Spt ${spt}) ${useDesc}`);
if (!propertyType) propertyType = building(); // property_type is required; the generic class is literally true
if (usageType == null && rule) warn("PropertyInfo.ParcelUseDesc", `${useCode} ${useDesc}`);

const legal = ["Legal1", "Legal2", "Legal3", "Legal4", "Legal5"].map((k) => text((src.LegalInfo || {})[k])).filter(Boolean);
const single = (list, key) => (list.length === 1 ? int(list[0][key]) : null);
const mobile = (src.MobileHome || [])[0];
const builtYear = (res && int(res.YEAR)) || single(commercial, "YearBuilt") || (tylerRes && int(tylerRes.YearBuilt))
  || (mobile && int(mobile.BuiltYear)) || null;
const livable = (res && int(res.SQFT)) || (tylerRes && int(tylerRes.LivingArea)) || null;
const totalArea = src.TylerCommercialSummary ? int(src.TylerCommercialSummary.TotalSqft) : null;
const units = src.TylerResidentialComponentDetail && (src.TylerResidentialComponentDetail.Building || [])[0];

write("property", {
  parcel_identifier: requestIdentifier,
  property_legal_description_text: legal.length ? legal.join(" ") : null,
  property_type: propertyType,
  property_usage_type: usageType,
  build_status: spt === 96 ? "UnderConstruction" : improved == null ? null : improved ? "Improved" : "VacantLand",
  property_structure_built_year: builtYear,
  property_effective_built_year: single(commercial, "Effective") || (tylerRes && int(tylerRes.EffYear)) || null,
  livable_floor_area: livable && livable >= 10 ? String(livable) : null,
  total_area: totalArea && totalArea >= 10 ? String(totalArea) : null,
  number_of_units: units && int(units.Units) ? int(units.Units) : null,
});

// ---- Parcel, address (first situs), lot.
write("parcel", { parcel_identifier: requestIdentifier }); // Seed group: address_has_parcel

const situs = (src.SITUS || [])[0];
const street = situs ? [situs.StreetNumber, situs.StreetDirection, situs.StreetName].map(text).filter(Boolean).join(" ") : null;
const city = situs && text(situs.City) && situs.City.trim() !== "Pima County" ? situs.City.trim().toUpperCase() : null;
const area = src.ValuationArea || {};
const trimZeros = (value) => (text(value) ? text(value).replace(/^0+(?=.)/, "") : null);
write("address", {
  unnormalized_address: street ? [street, city, "AZ"].filter(Boolean).join(", ") : null,
  city_name: city,
  state_code: "AZ",
  country_code: "US",
  latitude: typeof area.Latitude === "number" ? area.Latitude : null,
  longitude: typeof area.Longitude === "number" ? area.Longitude : null,
  township: info.Township != null ? String(info.Township) : null,
  range: info.Range != null ? `${info.Range}${text(info.RangeDir) || ""}` : null,
  section: info.Section != null ? String(info.Section) : null,
  block: trimZeros(info.Block) === "0" ? null : trimZeros(info.Block),
  lot: trimZeros(info.Lot),
});
link("property", "address");

const landSqft = int(area.LandSqFt);
write("lot", {
  lot_type: landSqft ? (landSqft > 43560 / 4 ? "GreaterThanOneQuarterAcre" : "LessThanOrEqualToOneQuarterAcre") : null,
  lot_length_feet: null, lot_width_feet: null,
  lot_area_sqft: landSqft || null,
  lot_size_acre: info.LandUnit === "A" && Number(info.LandMeasure) > 0 ? Number(info.LandMeasure) : null,
  landscaping_features: null, view: null, fencing_type: null, fence_height: null, fence_length: null,
  driveway_material: null, driveway_condition: null, lot_condition_issues: null,
});
link("property", "lot");

// ---- Valuation by tax year (Full Cash Value and Limited Assessed Value).
for (const year of values) {
  const name = `tax_${year.TaxYear}`;
  write(name, {
    tax_year: int(year.TaxYear),
    property_land_amount: Number(year.LandFCV),
    property_building_amount: Number(year.ImpFCV),
    property_market_value_amount: Number(year.TotalFCV),
    property_assessed_value_amount: Number(year.LimitedAssessed),
    monthly_tax_amount: null, period_start_date: null, period_end_date: null,
  });
  link("property", name);
}

// ---- Transfers: every sale, plus every recorded deed with no sale. Deed book/page/instrument per recording.
const DEED_TYPES = { WTDEED: "Warranty Deed", QCDEED: "Quitclaim Deed", JTDEED: "Joint Tenancy Deed" };
const NOT_DEEDS = new Set(["DEEDTR", "AFF", "SCRIVE", "OR", "RRACK"]);
const recordings = new Map((src.RecordingInfo || []).filter((r) => Number(r.Sequence) > 0).map((r) => [String(r.Sequence), r]));
const transfers = [];
for (const sale of src.SalesInfo || []) {
  const recording = recordings.get(String(sale.FeeKey).trim());
  recordings.delete(String(sale.FeeKey).trim());
  transfers.push({ sale, recording });
}
for (const recording of recordings.values()) {
  if (recording.RecordType && DEED_TYPES[recording.RecordType] === undefined && !NOT_DEEDS.has(recording.RecordType)) {
    warn("RecordingInfo.RecordType", recording.RecordType);
  }
  if (recording.RecordType && !NOT_DEEDS.has(recording.RecordType)) transfers.push({ recording });
}
const transferDate = (t) => (t.recording && date(t.recording.RecordDate)) || null;
transfers.sort((a, b) => (transferDate(b) || "").localeCompare(transferDate(a) || ""));
const deedTypeEnum = new Set(Object.values(DEED_TYPES).concat(["Special Warranty Deed", "Grant Deed", "Gift Deed"]));
transfers.forEach((t, i) => {
  const name = `sales_history_${i + 1}`;
  write(name, {
    ownership_transfer_date: transferDate(t),
    ...(t.sale && Number(t.sale.SaleValue) > 0 ? { purchase_price_amount: Number(t.sale.SaleValue) } : {}),
  });
  link("property", name);
  if (!t.recording) return;
  const saleDeed = t.sale && text(t.sale.DeedType) ? t.sale.DeedType.replace(/^DEED:\s*/, "").trim() : null;
  const deedType = saleDeed && deedTypeEnum.has(saleDeed) ? saleDeed : DEED_TYPES[t.recording.RecordType] || null;
  if (saleDeed && !deedTypeEnum.has(saleDeed)) warn("SalesInfo.DeedType", t.sale.DeedType);
  if (!deedType && t.recording.RecordType === "DEED") warn("RecordingInfo.RecordType", "DEED");
  const deed = `deed_${i + 1}`;
  write(deed, {
    ...(Number(t.recording.Docket) > 0 ? { book: String(t.recording.Docket) } : {}),
    ...(Number(t.recording.Page) > 0 ? { page: String(t.recording.Page) } : {}),
    instrument_number: String(t.recording.Sequence),
    ...(deedType ? { deed_type: deedType } : {}),
  });
  link(name, deed);
});

// ---- Owners (current), their mailing address, and the latest transfer.
const mailing = src.Mailing || {};
const lines = ["Mail2", "Mail3", "Mail4", "Mail5"].map((k) => text(mailing[k]));
let ownerText = text(mailing.ParcelOwner) || "";
if (/&$/.test(ownerText) && lines[0]) ownerText = `${ownerText} ${lines.shift()}`; // owner name continues on Mail2
const COMPANY = /\b(LLC|L L C|INC|CORP|CORPORATION|CO|COMPANY|LP|LLP|LTD|TR|TRUST|TRUSTEE|HOA|ASSN|ASSOCIATION|ESTATE|BANK|CHURCH|COUNTY|CITY|STATE|TOWN|DISTRICT|PARTNERS|PARTNERSHIP|HOLDINGS|INVESTMENTS|PROPERTIES|GROUP|FUND|USA|UNITED STATES|AUTHORITY|SCHOOL|UNIVERSITY|FOUNDATION|MINISTRIES|ET AL)\b/;
const VESTING = /\s+(CP\/RS|JT\/RS|CP|JT|TC|RS)$/;
const NAME = /^[A-Z][a-z]*([ \-',.][A-Za-z][a-z]*)*$/;
const title = (word) => word.toLowerCase().replace(/(^|[ \-'])([a-z])/g, (m, sep, ch) => sep + ch.toUpperCase());
const owners = [];
const cleaned = ownerText.replace(/&$/, "").trim().replace(VESTING, "");
if (cleaned && COMPANY.test(cleaned)) owners.push({ company: cleaned });
else if (cleaned) {
  let last = null;
  for (const part of cleaned.split("&").map((p) => p.trim()).filter(Boolean)) {
    const words = part.split(/\s+/);
    // "LAST FIRST [MIDDLE]"; after "&", "FIRST [I]" shares the previous last name.
    const shared = last && (words.length === 1 || (words.length === 2 && words[1].length === 1));
    const [lastName, first, ...middle] = shared ? [last, ...words] : words;
    last = lastName;
    const person = { last_name: title(lastName), first_name: first ? title(first) : null,
      middle_name: middle.length ? title(middle.join(" ")) : null };
    if (person.first_name && NAME.test(person.first_name) && NAME.test(person.last_name)
      && (!person.middle_name || /^[A-Z][a-zA-Z\s\-',.]*$/.test(person.middle_name))) owners.push({ person });
    else owners.push({ company: part });
  }
}
const zip = /^\d{5}$/.test((mailing.Zip || "").trim()) && mailing.Zip.trim() !== "00000" ? mailing.Zip.trim() : null;
const mailText = lines.filter(Boolean).join(", ");
const hasMailing = mailText && !/^\(FOR GIS PURPOSES ONLY\)$/.test(mailText);
if (hasMailing) {
  write("mailing_address", {
    unnormalized_address: zip ? `${mailText} ${zip}` : mailText,
    postal_code: zip,
    plus_four_postal_code: zip && text(mailing.Zip4) && mailing.Zip4 !== "0000" ? mailing.Zip4.trim() : null,
  });
}
owners.forEach((owner, i) => {
  const name = owner.person ? `person_${i + 1}` : `company_${i + 1}`;
  if (!hasMailing && !transfers.length) return warn("Mailing.ParcelOwner (no mailing address or transfer to link)", ownerText);
  write(name, owner.person
    ? { ...owner.person, prefix_name: null, suffix_name: null, birth_date: null, us_citizenship_status: null, veteran_status: null }
    : { name: owner.company, sunbiz_document_number: null });
  if (hasMailing) link(name, "mailing_address");
  if (transfers.length) link("sales_history_1", name);
});

// ---- Building permits listed by the Assessor.
const PERMIT_STATUS = { FINAL: "Completed", "C OF O": "Completed", ISSUED: "Permitted" };
// Construction codes, read from the permit descriptions in the samples.
const PERMIT_KIND = {
  SNEW: ["ResidentialConstruction", "New"], SADD: ["BuildingAddition", "Addition"], SALT: ["ResidentialConstruction", "Alteration"],
  CADD: ["BuildingAddition", "Addition"], CALT: ["CommercialConstruction", "Alteration"], CTI: ["CommercialConstruction", "Alteration"],
  CDMO: ["Demolition", "Remove"],
};
const ASSESSOR_TASKS = new Set(["SPEC", "PET", "SALE"]); // field checks and photo requests, not permits
(src.PermitInfo || []).filter((permit) => !ASSESSOR_TASKS.has(permit.Construction)).forEach((permit, i) => {
  const [improvementType, action] = mapped(PERMIT_KIND, "PermitInfo.Construction", permit.Construction) || [null, null];
  const name = `property_improvement_${i + 1}`;
  write(name, {
    permit_number: text(permit.PermitNo),
    improvement_type: improvementType,
    improvement_action: action,
    improvement_status: mapped(PERMIT_STATUS, "PermitInfo.Status", (permit.Status || "").toUpperCase()),
    permit_issue_date: date(permit.IssuedDate),
    permit_close_date: date(permit.FinalDate),
    completion_date: null,
    contractor_type: null,
  });
  link("property", name);
});

// ---- Residential characteristics: structure, utility, layouts.
if (res) {
  const WALLS = { "8in Stucco": ["Stucco", null], "Framed Wood": [null, "Wood Frame"] };
  const ROOFS = { "Built Up": ["Built-Up Roof", null], Metal: [null, "Metal"], Tile: [null, "Tile"],
    Asphalt: [null, "Composition"], "Prepared Roll": [null, "Composition"] };
  const [wall, framing] = mapped(WALLS, "ResidentialChar.WALLS", res.WALLS) || [null, null];
  const [roofCovering, roofMaterial] = mapped(ROOFS, "ResidentialChar.ROOF", res.ROOF) || [null, null];
  const structure = Object.fromEntries([
    "architectural_style_type", "attachment_type", "exterior_wall_material_secondary", "exterior_wall_condition",
    "exterior_wall_insulation_type", "flooring_material_primary", "flooring_material_secondary", "subfloor_material",
    "flooring_condition", "interior_wall_structure_material", "interior_wall_surface_material_primary",
    "interior_wall_surface_material_secondary", "interior_wall_finish_primary", "interior_wall_finish_secondary",
    "interior_wall_condition", "roof_underlayment_type", "roof_structure_material", "roof_design_type", "roof_condition",
    "roof_age_years", "gutters_material", "gutters_condition", "foundation_type", "foundation_material",
    "foundation_waterproofing", "foundation_condition", "ceiling_structure_material", "ceiling_surface_material",
    "ceiling_insulation_type", "ceiling_height_average", "ceiling_condition", "exterior_door_material",
    "interior_door_material", "window_frame_material", "window_glazing_type", "window_operation_type",
    "window_screen_material", "secondary_framing_material", "structural_damage_indicators",
  ].map((k) => [k, null]));
  write("structure", { ...structure, exterior_wall_material_primary: wall, primary_framing_material: framing,
    roof_covering_material: roofCovering, roof_material_type: roofMaterial, number_of_stories: int(res.STORIES) });
  link("property", "structure");

  const HEAT = { Forced: "Central" };
  const COOL = {};
  const utility = Object.fromEntries([
    "public_utility_type", "sewer_type", "water_source_type", "plumbing_system_type",
    "plumbing_system_type_other_description", "electrical_panel_capacity", "electrical_wiring_type",
    "hvac_condensing_unit_present", "electrical_wiring_type_other_description", "solar_panel_type",
    "solar_panel_type_other_description", "smart_home_features", "smart_home_features_other_description",
    "hvac_unit_condition", "hvac_unit_issues",
  ].map((k) => [k, null]));
  write("utility", { ...utility, heating_system_type: mapped(HEAT, "ResidentialChar.HEAT", res.HEAT),
    cooling_system_type: mapped(COOL, "ResidentialChar.COOL", res.COOL), plumbing_fixture_count: int(res.BATHFIXTURES) });
  link("property", "utility");

  const spaces = [];
  if (res.GARAGE === "Carport") spaces.push(["Carport", null]);
  else if (res.GARAGE && res.GARAGE !== "None") warn("ResidentialChar.GARAGE", res.GARAGE);
  for (let n = 0; n < (res.PATIO && res.PATIO !== "None" ? int(res.PATIONUMBER) || 1 : 0); n += 1) spaces.push(["Patio", null]);
  if (int(res.POOL) > 0) spaces.push(["Pool Area", int(res.POOLAREA) || null]);
  const counts = {};
  spaces.forEach(([spaceType, size], i) => {
    counts[spaceType] = (counts[spaceType] || 0) + 1;
    const name = `layout_${i + 1}`;
    write(name, {
      space_type: spaceType, space_type_index: String(counts[spaceType]), space_index: i + 1, size_square_feet: size,
      is_exterior: true, is_finished: true, flooring_material_type: null, has_windows: null, window_design_type: null,
      window_material_type: null, window_treatment_type: null, furnished: null, paint_condition: null,
      flooring_wear: null, clutter_level: null, visible_damage: null, countertop_material: null, cabinet_style: null,
      fixture_finish_quality: null, design_style: null, natural_light_quality: null, decor_elements: null,
      pool_type: null, pool_equipment: null, spa_type: null, safety_features: null, view_type: null,
      lighting_features: null, condition_issues: null, pool_condition: null, pool_surface_type: null,
      pool_water_quality: null,
    });
    link("property", name);
  });
}
