/**
 * City of Boulder City NV permits (CivicPlus Archive Center "Permits Issued" Excel reports)
 * -> lexicon property_improvement. Columns: Permit Number, Permit Type, Permit Name, Location,
 * APN, Status, Date Issued (Excel serial), Project Valuation. Permit Name is free text that often
 * carries owner surnames; it is not mapped. No contractor or license column is published.
 */
const typeMap = {
  "Accessory Structure": "GeneralBuilding", "Amnesty Permit": "GeneralBuilding", "Commercial Foundation Only": "CommercialConstruction",
  "Commercial Incident Repair": "CommercialConstruction", "Commercial Main Breaker": "Electrical", "Commercial New": "CommercialConstruction",
  "Commercial Remodel": "CommercialConstruction", "Conversion To Real Property": "MobileHomeRV", Demolition: "Demolition", Electrical: "Electrical",
  Fence: "Fencing", "Gas Line": "GasInstallation", "Grading Commercial": "SiteDevelopment", "Grading Commercial Grid Renewable Energy": "SiteDevelopment",
  "Grading Residential": "SiteDevelopment", "HVAC Commercial": "MechanicalHVAC", "HVAC Residential": "MechanicalHVAC", "Master Plan Review": "GeneralBuilding",
  Mechanical: "MechanicalHVAC", "Mini-Split": "MechanicalHVAC", "N/C - COBC Project": "GeneralBuilding", "Park Manufactured/Mobile Home": "MobileHomeRV",
  "Patio Cover/Carport": "GeneralBuilding", Plumbing: "Plumbing", "Re-Roof Residential": "Roofing", "Renewable Energy System - Res/Sm Com": "Solar",
  "Residential Addition": "BuildingAddition", "Residential Foundation Only": "ResidentialConstruction", "Residential Incident Repair": "ResidentialConstruction",
  "Residential Main Breaker": "Electrical", "Residential New - Multi-Family": "ResidentialConstruction", "Residential New - Production": "ResidentialConstruction",
  "Residential New - SFR": "ResidentialConstruction", "Residential Remodel": "ResidentialConstruction", "Retaining Wall": "Fencing",
  "Service Change - Same For Same Com": "Electrical", "Service Change - Same For Same Res": "Electrical", "Service Change - Upgrade - Commercial": "Electrical",
  "Service Change - Upgrade - Residential": "Electrical", Sign: "GeneralBuilding", "Swimming Pool/Spa": "PoolSpaInstallation", "Tankless Installation": "Plumbing",
  "Temporary Power": "Electrical", "Water Heater Commercial": "Plumbing", "Water Heater Residential": "Plumbing", "Water Service Line Repair Residential": "Plumbing",
};
export const knownTypes = new Set(Object.keys(typeMap));
const actionOf = (t) => /\bNew\b/.test(t) ? "New" : /Addition/.test(t) ? "Addition" : /Remodel/.test(t) ? "Alteration" : /Repair/.test(t) ? "Repair" : /Re-Roof|Same For Same/.test(t) ? "Replacement" : /Demolition/.test(t) ? "Remove" : null;
const statusMap = { ISSUED: "Permitted", APPROVED: "Permitted", OPEN: "Permitted", CLOSED: "Completed" };
export const excelDate = (v) => { const n = Number(v); if (!Number.isFinite(n) || n < 20000 || n > 80000) return null; return new Date(Math.round((Math.floor(n) - 25569) * 86400000)).toISOString().slice(0, 10); };

export function mapPermit(c, request, id) {
  const type = String(c[1] ?? "").trim();
  return {
    source_http_request: request,
    request_identifier: id,
    permit_number: String(c[0]).trim(),
    improvement_type: typeMap[type] ?? null,
    improvement_status: statusMap[String(c[5] ?? "").trim().toUpperCase()] ?? null,
    improvement_action: actionOf(type),
    permit_issue_date: excelDate(c[6]),
    completion_date: null, // not published in the report; never synthesized
    contractor_type: null, // no contractor column in the issuer's report
    permit_required: true,
  };
}
