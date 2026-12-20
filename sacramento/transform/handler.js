// Sacramento County, CA (FIPS 06067) - County data group, Transform v2 handler.
//
// Input (written by src/counties/sacramento/capture.mjs):
//   parcel.json, address.json, captures.json, captures/{parcel,assessed_values,building_characteristics}.json
// Each capture is the byte-preserved JSON body of one Assessor Parcel Viewer API request; its
// request is listed in captures.json and stamped on every entity derived from it.
//
// Rules followed (build-county-transform):
// - only lexicon properties are written (the live schemas set additionalProperties:false);
//   source values with no lexicon home stay in the immutable capture and are listed as gaps
//   in docs/sacramento-county-findings.md;
// - an unmapped source code never aborts the parcel: the field is left null and the code is
//   reported through `warn` (logger) so it can be inventoried;
// - no CIDs, no invented provenance, no owner names (the Assessor withholds them online).

export const config = { timeoutMs: 60000 };

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

const toInt = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!/^-?\d+(\.0+)?$/.test(text)) return null;
  return parseInt(text, 10);
};
const positiveInt = (value) => {
  const n = toInt(value);
  return n !== null && n > 0 ? n : null;
};
const year = (value) => {
  const n = toInt(value);
  return n !== null && n >= 1700 && n <= 2100 ? n : null;
};
const isoDate = (value) => {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!m) return null;
  if (m[1] === "1850" || Number(m[1]) >= 4000) return null; // source placeholders
  return `${m[1]}-${m[2]}-${m[3]}`;
};
const clean = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/\s+/g, " ").trim();
  return text === "" ? null : text;
};
const money = (value) => (typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) / 100 : null);

function nulls(keys) {
  return Object.fromEntries(keys.map((key) => [key, null]));
}

// Required-but-nullable keys of the live lexicon classes (manifest read 2026-11-30).
const STRUCTURE_REQUIRED = [
  "architectural_style_type", "attachment_type", "exterior_wall_material_primary", "exterior_wall_material_secondary",
  "exterior_wall_condition", "exterior_wall_insulation_type", "flooring_material_primary", "flooring_material_secondary",
  "subfloor_material", "flooring_condition", "interior_wall_structure_material", "interior_wall_surface_material_primary",
  "interior_wall_surface_material_secondary", "interior_wall_finish_primary", "interior_wall_finish_secondary",
  "interior_wall_condition", "roof_covering_material", "roof_underlayment_type", "roof_structure_material",
  "roof_design_type", "roof_condition", "roof_age_years", "gutters_material", "gutters_condition", "roof_material_type",
  "foundation_type", "foundation_material", "foundation_waterproofing", "foundation_condition", "ceiling_structure_material",
  "ceiling_surface_material", "ceiling_insulation_type", "ceiling_height_average", "ceiling_condition",
  "exterior_door_material", "interior_door_material", "window_frame_material", "window_glazing_type",
  "window_operation_type", "window_screen_material", "primary_framing_material", "secondary_framing_material",
  "structural_damage_indicators", "number_of_stories", "finished_base_area",
];
const LAYOUT_REQUIRED = [
  "space_type", "space_type_index", "flooring_material_type", "size_square_feet", "has_windows", "window_design_type",
  "window_material_type", "window_treatment_type", "is_finished", "furnished", "paint_condition", "flooring_wear",
  "clutter_level", "visible_damage", "countertop_material", "cabinet_style", "fixture_finish_quality", "design_style",
  "natural_light_quality", "decor_elements", "pool_type", "pool_equipment", "spa_type", "safety_features", "view_type",
  "lighting_features", "condition_issues", "is_exterior", "pool_condition", "pool_surface_type", "pool_water_quality",
];
const LOT_REQUIRED = [
  "lot_type", "lot_length_feet", "lot_width_feet", "lot_area_sqft", "landscaping_features", "view", "fencing_type",
  "fence_height", "fence_length", "driveway_material", "driveway_condition", "lot_condition_issues",
];

// ---------------------------------------------------------------------------
// land-use code (6 chars, Assessor "Land Use Code Quick Reference")
// ---------------------------------------------------------------------------

const USAGE_BY_PREFIX = [
  // residential
  [/^A[1-4]/, "Residential"], [/^A[DEFGKLM]/, "Residential"], [/^AT/, "Residential"],
  [/^AH/, "MobileHomePark"], [/^A[JNR]/, "Hotel"], [/^AQ/, "ResidentialCommonElementsAreas"],
  // retail-commercial
  [/^BA/, "RetailStore"], [/^BB/, "Commercial"], [/^BC/, "Restaurant"],
  [/^BDB/, "Supermarket"], [/^BDD/, "DepartmentStore"], [/^BD/, "RetailStore"],
  [/^BED/, "ShoppingCenterRegional"], [/^BE/, "ShoppingCenterCommunity"],
  [/^BF[AK]/, "ServiceStation"], [/^BF[CDEFGL]/, "AutoSalesRepair"], [/^BF/, "Commercial"],
  [/^BI/, "NurseryGreenhouse"], [/^B/, "Commercial"],
  // office
  [/^C[ABJ]/, "OfficeBuilding"], [/^C[CD]/, "FinancialInstitution"], [/^C[GH]/, "MedicalOffice"], [/^C/, "Commercial"],
  // personal care and health
  [/^DA/, "PrivateHospital"], [/^DB/, "SanitariumConvalescentHome"], [/^D[CD]/, "HomesForAged"],
  [/^DF/, "MortuaryCemetery"], [/^D/, "Commercial"],
  // church and welfare
  [/^EE/, "Church"], [/^E[FK]/, "PrivateSchool"], [/^E/, "NonProfitCharity"],
  // recreational
  [/^FA/, "GolfCourse"], [/^F[BC]/, "Entertainment"], [/^FD/, "RaceTrack"], [/^FF/, "Theater"],
  [/^FG/, "ClubsLodges"], [/^F/, "Recreational"],
  // industrial
  [/^GA/, "LightManufacturing"], [/^G[BE]/, "HeavyManufacturing"], [/^G[CL]/, "Warehouse"], [/^GD/, "LumberYard"],
  [/^G[FI]/, "TransportationTerminal"], [/^GGB/, "Cannery"], [/^GGG/, "PackingPlant"], [/^GJ/, "MineralProcessing"],
  [/^GK/, "Railroad"], [/^G/, "Industrial"],
  // agriculture
  [/^H/, "Agricultural"],
  // vacant land, by intended use
  [/^I[AM]/, "Residential"], [/^IF/, "Recreational"], [/^IG/, "Industrial"], [/^IH/, "Agricultural"], [/^I/, "Commercial"],
  // miscellaneous
  [/^M(UTIL|WELL|GATE|DITC|LEVE)/, "Utility"], [/^M(PARK|BRID|AWAY)/, "ForestParkRecreation"], [/^MFLOD/, "Conservation"],
  // retired public & utilities series, still present on older parcels
  [/^WF/, "PublicSchool"], [/^WH/, "Utility"], [/^W/, "GovernmentProperty"],
];

export function usageTypeFor(code) {
  if (!code) return null;
  for (const [pattern, usage] of USAGE_BY_PREFIX) if (pattern.test(code)) return usage;
  return null;
}

/** 3rd-5th characters carry the unit count on apartment-style codes (AE, AF, AG, DE ...). */
function unitsFromCode(code) {
  const m = /^A[EFG](\d{3})/.exec(code ?? "");
  return m ? parseInt(m[1], 10) || null : null;
}

export function propertyClassFor(code, gisParcelType, improved) {
  const c = code ?? "";
  const out = { property_type: null, structure_form: null, number_of_units: null, number_of_units_type: null, ownership_estate_type: null };
  if (/^AT/.test(c) || gisParcelType === "MH") {
    Object.assign(out, { property_type: "MobileHome", structure_form: "MobileHome", number_of_units: 1, number_of_units_type: "One" });
  } else if (/^A1/.test(c)) {
    const sub = c[2];
    const map = {
      A: ["SingleFamily", "SingleFamilyDetached"], B: ["SingleFamily", "SingleFamilyDetached"],
      C: ["SingleFamily", "SingleFamilyDetached"], D: ["SingleFamily", "SingleFamilyDetached"],
      E: ["SingleFamily", "SingleFamilyDetached"], F: ["Condominium", null], G: ["Pud", null],
      H: ["Townhouse", "TownhouseRowhouse"], J: ["SingleFamily", "SingleFamilySemiDetached"],
    }[sub] ?? ["SingleFamily", null];
    Object.assign(out, { property_type: map[0], structure_form: map[1], number_of_units: 1, number_of_units_type: "One" });
    if (sub === "F") out.ownership_estate_type = "Condominium";
  } else if (/^A2/.test(c)) {
    Object.assign(out, { property_type: c[2] === "B" ? "Duplex" : "2Units", structure_form: c[2] === "B" ? "Duplex" : null, number_of_units: 2, number_of_units_type: "Two" });
  } else if (/^A3/.test(c)) {
    Object.assign(out, { property_type: "3Units", structure_form: c[2] === "C" ? "Triplex" : null, number_of_units: 3, number_of_units_type: "Three" });
  } else if (/^A4/.test(c)) {
    Object.assign(out, { property_type: "4Units", structure_form: c[2] === "E" ? "Quadplex" : null, number_of_units: 4, number_of_units_type: "Four" });
  } else if (/^A[EF]/.test(c)) {
    const units = unitsFromCode(c);
    out.number_of_units = units;
    out.property_type = units === null ? "Apartment" : units > 10 ? "MultiFamilyMoreThan10" : "MultiFamilyLessThan10";
    out.structure_form = units === null ? null : units >= 5 ? (units > 10 ? "MultiFamilyMoreThan10" : "MultiFamily5Plus") : null;
  } else if (/^AG/.test(c)) {
    out.number_of_units = unitsFromCode(c);
    out.property_type = "MultipleFamily";
  } else if (/^A[DKLM]/.test(c)) {
    out.property_type = "MiscellaneousResidential";
  } else if (/^AQ|^[BCG]Q|Q0000$/.test(c)) {
    out.property_type = "ResidentialCommonElementsAreas";
  } else if (/^AH/.test(c)) {
    out.property_type = "LandParcel";
  } else if (/^I/.test(c)) {
    out.property_type = "VacantLand";
  } else if (/^M/.test(c)) {
    out.property_type = "LandParcel";
  } else if (c.length >= 3 && c[2] === "X") {
    out.property_type = "Unit"; // commercial / office condominium
    out.ownership_estate_type = "Condominium";
  } else if (c) {
    out.property_type = improved ? "Building" : "LandParcel";
  } else {
    out.property_type = improved ? "Building" : "LandParcel";
  }
  if (gisParcelType === "COM" && !out.property_type) out.property_type = "ResidentialCommonElementsAreas";
  return out;
}

// ---------------------------------------------------------------------------
// recorded documents (Assessor document type codes on the last recorded event)
// ---------------------------------------------------------------------------

const DEED_CODES = {
  GD: "Grant Deed", QC: "Quitclaim Deed", DE: null, WD: "Warranty Deed", GF: "Gift Deed",
  TCGD: "Tenancy in Common Deed", JTDE: "Joint Tenancy Deed", TDSL: "Trustee's Deed", TD: "Trustee's Deed",
  TXD: "Tax Deed", EXD: "Personal Representative Deed", ADMD: "Administrator's Deed", CONS: null,
  DILF: "Deed in Lieu of Foreclosure", RTDD: "Transfer on Death Deed",
};

export function deedTypeFor(code) {
  if (!code || !(code in DEED_CODES)) return { isDeed: false, deedType: null };
  return { isDeed: true, deedType: DEED_CODES[code] };
}

// ---------------------------------------------------------------------------
// handler
// ---------------------------------------------------------------------------

export async function handler({ input, readCapture, writeJson, writeRelationship, logger }) {
  const warn = (message) => (logger?.warn ? logger.warn(message) : undefined);
  const manifest = input.captures?.captures ?? [];
  const requestOf = (name) => {
    const entry = manifest.find((item) => item.name === name);
    if (!entry?.source_http_request) throw new Error(`captures.json has no source_http_request for ${name}`);
    return entry.source_http_request;
  };
  const read = async (name) => JSON.parse(await readCapture(name));

  const parcel = await read("parcel");
  const values = await read("assessed_values");
  const building = await read("building_characteristics");
  if (!parcel || !parcel.APN) throw new Error("parcel capture has no APN");
  if (parcel.APN !== input.request_identifier) {
    throw new Error(`parcel capture APN ${parcel.APN} != request_identifier ${input.request_identifier}`);
  }

  const parcelReq = requestOf("parcel");
  const valuesReq = requestOf("assessed_values");
  const buildingReq = requestOf("building_characteristics");

  const parcelIdentifier = parcel.APN_DASH ?? parcel.APN;
  const landUse = clean(parcel.LandUseCode);
  const res = building?.resChars ?? null;
  const comm = building?.commChars ?? null;
  const homes = Array.isArray(res?.BuildingCharacteristics) ? res.BuildingCharacteristics : [];
  const primary = homes.find((h) => /primary/i.test(h.TYPE_OF_HOME ?? "")) ?? homes[0] ?? null;
  const structureValue = typeof values?.Structure === "number" ? values.Structure : 0;
  const improved = homes.length > 0 || !!comm || structureValue > 0;

  const usage = usageTypeFor(landUse);
  if (landUse && !usage) warn(`sacramento: unmapped land-use code ${landUse} (property_usage_type left null)`);
  const cls = propertyClassFor(landUse, clean(parcel.GISParcelType), improved);

  const livable = homes.reduce((sum, h) => sum + (positiveInt(h.TOTAL_LIVING_SQ_FT) ?? 0), 0);
  const effectiveYear = year(primary?.EFFECTIVE_YEAR_BUILT) ?? year(comm?.EFFECTIVE_YEAR_COMM);
  const builtYear = year(primary?.YEAR_BUILT) ?? year(comm?.YEAR_BUILT_COMM);

  // --- property -----------------------------------------------------------
  await writeJson("property", {
    source_http_request: parcelReq,
    parcel_identifier: parcelIdentifier,
    property_type: cls.property_type,
    property_usage_type: usage,
    property_legal_description_text: clean(parcel.LongLegalDescription),
    subdivision: clean(parcel.SubdivisionName),
    // enum has no null: an assessed structure, building record or structure value means Improved
    build_status: improved ? "Improved" : "VacantLand",
    structure_form: cls.structure_form,
    number_of_units: cls.number_of_units,
    number_of_units_type: cls.number_of_units_type,
    ownership_estate_type: cls.ownership_estate_type,
    livable_floor_area: livable >= 10 ? String(livable) : null,
    property_effective_built_year: effectiveYear,
    property_structure_built_year: builtYear,
  });

  // --- parcel + geometry ----------------------------------------------------
  await writeJson("parcel", { source_http_request: parcelReq, parcel_identifier: parcelIdentifier });

  const polygons = Array.isArray(parcel.Geometry?.polygons) ? parcel.Geometry.polygons : [];
  let geometryIndex = 0;
  for (const polygon of polygons) {
    for (const ring of polygon.rings ?? []) {
      const points = (ring.coordinates ?? [])
        .filter((p) => Number.isFinite(p?.X) && Number.isFinite(p?.Y))
        .map((p) => ({ latitude: p.Y, longitude: p.X }));
      if (points.length < 3) continue;
      geometryIndex += 1;
      const name = `geometry_${geometryIndex}`;
      await writeJson(name, {
        source_http_request: parcelReq,
        latitude: Number.isFinite(polygon.centroid?.Y) ? polygon.centroid.Y : null,
        longitude: Number.isFinite(polygon.centroid?.X) ? polygon.centroid.X : null,
        polygon: points,
      });
      await writeRelationship({ type: "parcel_has_geometry", name: `relationship_parcel_${name}`, from: "parcel", to: name });
    }
  }

  // --- address ----------------------------------------------------------------
  const line1 = clean(parcel.SitusAddress1);
  const line2 = clean(parcel.SitusAddress2);
  const centroid = parcel.Geometry?.centroid ?? null;
  const zip = /^\d{5}$/.test(String(parcel.SitusZip ?? "").trim()) ? String(parcel.SitusZip).trim() : null;
  const city = clean(parcel.City);
  const jurisdiction = clean(parcel.Jurisdiction);
  const municipality = jurisdiction && jurisdiction !== "UNINCORPORATED" ? jurisdiction : null;
  const unitRaw = clean(parcel.Unit);
  const unit = unitRaw && unitRaw !== "0" ? unitRaw : null; // "0" is the source's no-unit value
  await writeJson("address", {
    source_http_request: parcelReq,
    county_name: "Sacramento",
    unnormalized_address: line1 ? (line2 ? `${line1}, ${line2}` : line1) : null,
    city_name: city && /^[A-Z\s\-']+$/.test(city) ? city : null,
    state_code: "CA",
    postal_code: zip,
    municipality_name: municipality,
    block: clean(parcel.Block),
    lot: clean(parcel.Lot),
    unit_identifier: unit,
    latitude: Number.isFinite(centroid?.Y) ? centroid.Y : null,
    longitude: Number.isFinite(centroid?.X) ? centroid.X : null,
  });
  await writeRelationship({ type: "property_has_address", name: "relationship_property_address", from: "property", to: "address" });
  await writeRelationship({ type: "property_has_parcel", name: "relationship_property_parcel", from: "property", to: "parcel" });

  // --- lot ------------------------------------------------------------------------
  const lotSqft = positiveInt(parcel.LotSize);
  await writeJson("lot", {
    ...nulls(LOT_REQUIRED),
    source_http_request: parcelReq,
    lot_area_sqft: lotSqft,
    lot_size_acre: lotSqft ? Math.round((lotSqft / 43560) * 10000) / 10000 : null,
    lot_type: lotSqft ? (lotSqft > 10890 ? "GreaterThanOneQuarterAcre" : "LessThanOrEqualToOneQuarterAcre") : null,
  });
  await writeRelationship({ type: "property_has_lot", name: "relationship_property_lot", from: "property", to: "lot" });

  // --- tax (current equalized roll) ----------------------------------------------
  const rollYear = year(values?.RollYear);
  if (rollYear && values.ParcelNumber === parcel.APN) {
    const exemptions = (money(values.HomeOwnerExemption) ?? 0) + (money(values.OtherExemption) ?? 0);
    const tax = {
      source_http_request: valuesReq,
      tax_year: rollYear,
      // California fiscal year for the roll year: July 1 - June 30
      period_start_date: `${rollYear}-07-01`,
      period_end_date: `${rollYear + 1}-06-30`,
      monthly_tax_amount: null,
      property_land_amount: money(values.Land),
      property_building_amount: money(values.Structure),
      property_exemption_amount: exemptions,
    };
    if (money(values.Total) !== null) {
      tax.property_taxable_value_amount = money(values.Total); // net of exemptions (verified on samples)
      tax.property_assessed_value_amount = money(values.Total) + exemptions;
    }
    await writeJson(`tax_${rollYear}`, tax);
    await writeRelationship({ type: "property_has_tax", name: `relationship_property_tax_${rollYear}`, from: "property", to: `tax_${rollYear}` });
  }

  // --- last recorded transfer (deed-class documents only) ---------------------------
  const docCode = clean(parcel.DocumentType);
  const docDate = isoDate(parcel.DocumentDate);
  const { isDeed, deedType } = deedTypeFor(docCode);
  if (docCode && !isDeed) warn(`sacramento: document type ${docCode} is not a deed; no sales_history written`);
  if (isDeed && docDate) {
    await writeJson("sales_history_1", { source_http_request: parcelReq, ownership_transfer_date: docDate });
    await writeRelationship({ type: "property_has_sales_history", name: "relationship_property_sales_history_1", from: "property", to: "sales_history_1" });
    const deed = { source_http_request: parcelReq };
    if (deedType) deed.deed_type = deedType;
    if (clean(parcel.DocumentBook)) deed.book = clean(parcel.DocumentBook);
    if (clean(parcel.DocumentPage)) deed.page = clean(parcel.DocumentPage);
    if (clean(parcel.LegacyVolume)) deed.volume = clean(parcel.LegacyVolume);
    await writeJson("deed_1", deed);
    await writeRelationship({ type: "sales_history_has_deed", name: "relationship_sales_history_1_deed_1", from: "sales_history_1", to: "deed_1" });
  }

  // --- structure (primary building) ----------------------------------------------
  if (primary || comm) {
    const structure = { ...nulls(STRUCTURE_REQUIRED), source_http_request: buildingReq };
    if (primary) {
      structure.finished_base_area = positiveInt(primary.FIRST_FLR_AREA);
      structure.finished_upper_story_area = positiveInt(primary.SECOND_FLOOR_AREA);
      structure.finished_basement_area = positiveInt(primary.FINISHED_BASEMENT_AREA);
      structure.number_of_stories = positiveInt(primary.SECOND_FLOOR_AREA) ? 2 : positiveInt(primary.FIRST_FLR_AREA) ? 1 : null;
      structure.number_of_buildings = homes.length || null;
    } else {
      structure.number_of_stories = positiveInt(comm.NUMBER_OF_STORIES_COMM);
      structure.finished_base_area = positiveInt(comm.GROUND_FLOOR_GROSS);
      structure.number_of_buildings = 1;
    }
    await writeJson("structure", structure);
    await writeRelationship({ type: "property_has_structure", name: "relationship_property_structure", from: "property", to: "structure" });
  }

  // --- layouts: one Building per home (or the commercial building), rooms under it ------
  const layout = (fields) => ({ ...nulls(LAYOUT_REQUIRED), source_http_request: buildingReq, ...fields });
  let buildingIndex = 0;
  for (const home of homes) {
    buildingIndex += 1;
    const bName = `layout_building_${buildingIndex}`;
    await writeJson(bName, layout({
      space_type: "Building",
      space_type_index: String(buildingIndex),
      space_index: buildingIndex,
      building_number: buildingIndex,
      is_exterior: false,
      is_finished: true,
      livable_area_sq_ft: positiveInt(home.TOTAL_LIVING_SQ_FT),
      built_year: year(home.YEAR_BUILT),
    }));
    await writeRelationship({ type: "property_has_layout", name: `relationship_property_${bName}`, from: "property", to: bName });

    const rooms = [];
    const bedrooms = toInt(home.BEDROOM_COUNT) ?? 0;
    for (let i = 0; i < bedrooms; i += 1) rooms.push("Bedroom");
    const baths = Number(home.TOTAL_BATH_COUNT);
    if (Number.isFinite(baths) && baths > 0) {
      const full = Math.floor(baths);
      const fraction = Math.round((baths - full) * 100) / 100;
      for (let i = 0; i < full; i += 1) rooms.push("Full Bathroom");
      if (fraction >= 0.5) rooms.push("Half Bathroom / Powder Room");
      else if (fraction > 0) warn(`sacramento: bath count ${home.TOTAL_BATH_COUNT} has an unmapped fraction`);
    }
    let roomIndex = 0;
    for (const spaceType of rooms) {
      roomIndex += 1;
      const rName = `layout_building_${buildingIndex}_room_${roomIndex}`;
      await writeJson(rName, layout({
        space_type: spaceType,
        space_type_index: `${buildingIndex}.${roomIndex}`,
        space_index: roomIndex,
        building_number: buildingIndex,
        is_exterior: false,
        is_finished: true, // counted in the Assessor's living-area room counts
      }));
      await writeRelationship({ type: "layout_has_layout", name: `relationship_${bName}_${rName}`, from: bName, to: rName });
    }
  }
  if (!homes.length && comm) {
    buildingIndex += 1;
    const bName = `layout_building_${buildingIndex}`;
    await writeJson(bName, layout({
      space_type: "Building",
      space_type_index: String(buildingIndex),
      space_index: buildingIndex,
      building_number: buildingIndex,
      is_exterior: false,
      is_finished: true, // assessed commercial building area
      total_area_sq_ft: positiveInt(comm.BUILDING_SF),
      built_year: year(comm.YEAR_BUILT_COMM),
    }));
    await writeRelationship({ type: "property_has_layout", name: `relationship_property_${bName}`, from: "property", to: bName });
  }
  const carport = res ? positiveInt(res.CARPORT_AREA) : null;
  if (carport) {
    const name = "layout_carport_1";
    await writeJson(name, layout({ space_type: "Carport", space_type_index: String(buildingIndex + 1), space_index: buildingIndex + 1, is_exterior: true, is_finished: false, size_square_feet: carport }));
    await writeRelationship({ type: "property_has_layout", name: `relationship_property_${name}`, from: "property", to: name });
    buildingIndex += 1;
  }
  if (res && toInt(res.POOL_YN) === 1) {
    const name = "layout_pool_1";
    await writeJson(name, layout({ space_type: "Pool Area", space_type_index: String(buildingIndex + 1), space_index: buildingIndex + 1, is_exterior: true, is_finished: false }));
    await writeRelationship({ type: "property_has_layout", name: `relationship_property_${name}`, from: "property", to: name });
    buildingIndex += 1;
  }
  if (res && toInt(res.SPA_HOT_TUB) === 1) {
    const name = "layout_spa_1";
    await writeJson(name, layout({ space_type: "Hot Tub / Spa Area", space_type_index: String(buildingIndex + 1), space_index: buildingIndex + 1, is_exterior: true, is_finished: false }));
    await writeRelationship({ type: "property_has_layout", name: `relationship_property_${name}`, from: "property", to: name });
  }
}
