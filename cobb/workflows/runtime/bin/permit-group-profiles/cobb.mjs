/**
 * Cobb County GA permit-group profile for bin/build-permit-group.mjs.
 *
 * One entry per `source_system` of the normalized permit records
 * (`elephant.normalized-permit-record.v1`) that the Cobb permit pass links to
 * parcels. Each entry maps the source's own vocabulary onto the live lexicon
 * `property_improvement` enums and builds the record's `source_http_request`
 * (the request that returns this permit) and `request_identifier`.
 *
 * Only what the source states is mapped. Contractors, owners and licences are
 * never read here: the permit group carries permits only.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const T = (improvement_type, improvement_action = null) => ({ improvement_type, improvement_action });
const UNMAPPED = T(null, null);

// ---- Cobb unincorporated: county GIS Accela extract ------------------------
// improvement_type is "<Group>: <SubType>" (Group Residential, Commercial,
// Multi-Unit) or a bare label ("New Home", "Residential").
const ACCELA_SUBTYPE = {
  HVAC: T("MechanicalHVAC"),
  Plumbing: T("Plumbing"),
  Electrical: T("Electrical"),
  Addition: T("BuildingAddition", "Addition"),
  Pool: T("PoolSpaInstallation", "New"),
  "Retaining Wall": T("SiteDevelopment"),
  "Basement Finish": T("GeneralBuilding", "Alteration"),
  "Accessory Structure": T("GeneralBuilding", "New"),
  Garage: T("GeneralBuilding"),
  Demolition: T("Demolition", "Remove"),
  "New Home": T("ResidentialConstruction", "New"),
  "Model Home": T("ResidentialConstruction", "New"),
  Townhome: T("ResidentialConstruction", "New"),
  Apartment: T("ResidentialConstruction", "New"),
  Duplex: T("ResidentialConstruction", "New"),
  "New Tenant": T("CommercialConstruction", "Alteration"),
  "Vacant Tenant": T("CommercialConstruction", "Alteration"),
  "Free Standing Building": T("CommercialConstruction", "New"),
  "Cell Tower": T("GeneralBuilding", "New"),
};
export function accelaType(label) {
  const raw = (label ?? "").trim();
  if (!raw) return UNMAPPED;
  if (raw === "Residential") return T("ResidentialConstruction");
  if (raw === "New Home") return ACCELA_SUBTYPE["New Home"];
  const m = /^([^:]+):\s*(.+)$/.exec(raw);
  if (!m) return UNMAPPED;
  const [, group, sub] = m;
  if (sub === "Renovation" || sub === "Remodel") {
    return group === "Commercial" ? T("CommercialConstruction", "Alteration") : T("GeneralBuilding", "Alteration");
  }
  return ACCELA_SUBTYPE[sub] ?? UNMAPPED;
}
const ACCELA_STATUS = {
  Issued: "Permitted",
  Renewed: "Permitted",
  "In Review": "Planned",
  "Certificate of Occupancy": "Completed",
  "Certificate of Completion": "Completed",
  VOID: "Cancelled",
  // "Expired" has no lexicon status: left null.
};

/** ArcGIS query URL -> lexicon GET request (query string moved to multiValueQueryString). */
export function arcgisRequest(sourceUrl) {
  const u = new URL(sourceUrl);
  const mvqs = {};
  for (const [k, v] of u.searchParams) (mvqs[k] ??= []).push(v);
  const where = mvqs.where?.[0] ?? "";
  const m = /^\s*\w+\s*=\s*'?([^']*)'?\s*$/.exec(where);
  if (!m) throw new Error(`accela: cannot read the identifier from where=${where}`);
  return {
    source_http_request: { method: "GET", url: `${u.origin}${u.pathname}`, multiValueQueryString: mvqs },
    request_identifier: m[1],
  };
}

// ---- Mableton: Cloudpermit public-records search ---------------------------
const CLOUDPERMIT_TYPE = { "Building Permit": T("GeneralBuilding") };
const CLOUDPERMIT_STATUS = {
  "permit-issued": "Permitted",
  "permit-fee-payment": "Planned",
  "pre-submit-payment": "Planned",
};

/**
 * Index the snapshot's raw search pages: record id -> the page request body
 * that returned it. The lexicon has no `application/transit+json`; the body is
 * a JSON array, so it is recorded as `json` with content-type application/json.
 */
export function loadCloudpermitPages(snapshotDir) {
  const index = new Map();
  const rawDir = path.join(snapshotDir, "raw");
  for (const f of readdirSync(rawDir).filter((n) => n.startsWith("search-skip-")).sort()) {
    const page = JSON.parse(readFileSync(path.join(rawDir, f), "utf8"));
    const results = JSON.parse(page.body).results ?? [];
    for (const item of results) index.set(item.id, page.request);
  }
  return index;
}

// ---- Powder Springs: CivicPlus monthly permit / certificate xlsx -----------
const PS_TYPE = new Map(
  Object.entries({
    "Single Family Residential": T("ResidentialConstruction", "New"),
    "Single Family Townhouse": T("ResidentialConstruction", "New"),
    "Single Family Residential - Townhouse": T("ResidentialConstruction", "New"),
    "Single Family Residential Townhouse": T("ResidentialConstruction", "New"),
    "Single Family Home": T("ResidentialConstruction", "New"),
    "Single Family Residential Detached": T("ResidentialConstruction", "New"),
    "Single Family Residential Home": T("ResidentialConstruction", "New"),
    "Single Family Residential - Single Family Home": T("ResidentialConstruction", "New"),
    "Residential - Townhouse": T("ResidentialConstruction", "New"),
    "Model Home": T("ResidentialConstruction", "New"),
    "Multi-Family": T("ResidentialConstruction", "New"),
    Mechanical: T("MechanicalHVAC"),
    HVAC: T("MechanicalHVAC"),
    "AC/Furnace Combination": T("MechanicalHVAC", "Replacement"),
    "Furnace Replacement": T("MechanicalHVAC", "Replacement"),
    Electrical: T("Electrical"),
    "Low Voltage Electrical": T("Electrical"),
    Plumbing: T("Plumbing"),
    "Water Heater": T("Plumbing", "Replacement"),
    Reroof: T("Roofing", "Replacement"),
    "Tenant Finish": T("CommercialConstruction", "Alteration"),
    Deck: T("BuildingAddition", "Addition"),
    "Carport, Patio Cover": T("BuildingAddition", "Addition"),
    "Residential Addition": T("BuildingAddition", "Addition"),
    "Second Story Addition": T("BuildingAddition", "Addition"),
    "Residential Remodel": T("GeneralBuilding", "Alteration"),
    "Residential Remodel - FZ": T("GeneralBuilding", "Alteration"),
    "Basement Finish": T("GeneralBuilding", "Alteration"),
    "Window Replacement": T("ExteriorOpeningsAndFinishes", "Replacement"),
    "Replacement Windows": T("ExteriorOpeningsAndFinishes", "Replacement"),
    "Replacement Windows w/ Framing": T("ExteriorOpeningsAndFinishes", "Replacement"),
    Siding: T("ExteriorOpeningsAndFinishes"),
    "Accessory Structure - Residential": T("GeneralBuilding", "New"),
    "Accessory Structure - Commercial": T("GeneralBuilding", "New"),
    "Accessory Structure (Trash Compactor)": T("GeneralBuilding", "New"),
    "Pole Barn / Shed": T("GeneralBuilding", "New"),
    "Detached Garage": T("GeneralBuilding", "New"),
    "Modular Classroom": T("GeneralBuilding", "New"),
    "Public Facility": T("GeneralBuilding", "New"),
    "Public Facility (Bath House)": T("GeneralBuilding", "New"),
    "Patio Enclosure": T("ScreenEnclosure"),
    Paving: T("SiteDevelopment"),
    "Retaining Wall": T("SiteDevelopment"),
    "Minor LDP": T("SiteDevelopment"),
    "Land Disturbance": T("SiteDevelopment"),
    "Commercial Addition / Alteration": T("CommercialConstruction", "Alteration"),
    "Commercial Addition": T("CommercialConstruction", "Addition"),
    "Commercial Remodel": T("CommercialConstruction", "Alteration"),
    "Commercial Remodel - FZ": T("CommercialConstruction", "Alteration"),
    "Commercial New": T("CommercialConstruction", "New"),
    "Shell Building": T("CommercialConstruction", "New"),
    Warehouse: T("CommercialConstruction", "New"),
    Office: T("CommercialConstruction", "New"),
    "Commercial Racking": T("CommercialConstruction"),
    "Cell Tower - Modification": T("GeneralBuilding", "Alteration"),
    Solar: T("Solar"),
    "Solar Installation": T("Solar"),
    "Pool / Hot Tub": T("PoolSpaInstallation", "New"),
    "Pool / Above Ground": T("PoolSpaInstallation", "New"),
    "Fire Mitigation": T("FireProtectionSystem"),
    Demolition: T("Demolition", "Remove"),
    // No single lexicon type: signs, occupancy/information changes, design
    // review, food trucks, trailers, vacant-property and multi-trade permits.
  }),
);

export const profile = {
  county: "cobb",
  loadCloudpermitPages,
  sources: {
    cobb_county_gis_accela_extract_permits: {
      jurisdiction: "cobb-unincorporated",
      type: (r) => accelaType(r.improvement_type),
      status: (r) => ACCELA_STATUS[r.improvement_status] ?? null,
      request: (r) => arcgisRequest(r.sourceUrl),
    },
    mableton_cloudpermit_permits: {
      jurisdiction: "mableton",
      type: (r) => CLOUDPERMIT_TYPE[r.improvement_type] ?? UNMAPPED,
      status: (r) => CLOUDPERMIT_STATUS[r.improvement_status] ?? null,
      request: (r, ctx) => {
        const req = ctx.cloudpermitPages(r).get(r.sourceRecordId);
        if (!req) throw new Error(`cloudpermit: record ${r.sourceRecordId} is on no snapshot page`);
        if (req.url !== r.sourceUrl) throw new Error(`cloudpermit: page url ${req.url} != ${r.sourceUrl}`);
        return {
          source_http_request: {
            method: "POST",
            url: req.url,
            headers: { "content-type": "application/json" },
            json: JSON.parse(req.body),
          },
          request_identifier: r.sourceRecordId,
        };
      },
    },
    powder_springs_monthly_report_permits: {
      jurisdiction: "powder-springs",
      type: (r) => PS_TYPE.get((r.improvement_type ?? "").trim()) ?? UNMAPPED,
      // A certificate report row (completion_date) states the work is complete.
      status: (r) => (r.completion_date ? "Completed" : r.improvement_status === "Issued" ? "Permitted" : null),
      request: (r) => {
        const u = new URL(r.sourceUrl);
        if (u.search) throw new Error(`powder-springs: unexpected query in ${r.sourceUrl}`);
        return {
          source_http_request: { method: "GET", url: `${u.origin}${u.pathname}` },
          request_identifier: r.permit_number ?? r.sourceRecordId,
        };
      },
    },
  },
};
export default profile;
