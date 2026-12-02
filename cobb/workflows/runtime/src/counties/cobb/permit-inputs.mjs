import { readFile } from "node:fs/promises";

import { parseCsvRecords } from "../../core/csv.mjs";

/**
 * Cobb tax district (`tax_dist` on the seed, from the official assessor
 * layer) to permit routing token. Inferred codes are marked; anything else
 * stays unrouted rather than falling back to the county portal.
 *
 * - 9, 7, 8 and their Y/F variants: unincorporated county, including the
 *   Cumberland (7) and Town Center (8) CIDs, which permit through the county.
 * - M, MX: City of Mableton (MX inferred as a Mableton sub-district).
 * - 4F, 6A, 1A: inferred Marietta, Smyrna and Acworth sub-districts (the
 *   assessor layer prints "6   A" and "1   A"; internal spaces are dropped).
 * A trailing "-N" variant ("9 -N", "M -N") keeps the district's routing.
 */
const TAX_DISTRICT_ROUTES = Object.freeze({
  9: "UNINCORPORATED COBB",
  "9Y": "UNINCORPORATED COBB",
  "9F": "UNINCORPORATED COBB",
  7: "UNINCORPORATED COBB",
  "7Y": "UNINCORPORATED COBB",
  8: "UNINCORPORATED COBB",
  M: "MABLETON",
  MX: "MABLETON",
  5: "POWDER SPRINGS",
  4: "MARIETTA",
  "4F": "MARIETTA",
  6: "SMYRNA",
  "6A": "SMYRNA",
  3: "KENNESAW",
  1: "ACWORTH",
  "1A": "ACWORTH",
  2: "AUSTELL",
});

export function cobbTaxDistrictCode(taxDist) {
  return String(taxDist ?? "")
    .toUpperCase()
    .replace(/\s*-\s*N$/, "")
    .replace(/\s+/g, "");
}

export function cobbPermitRoutingToken(taxDist) {
  return TAX_DISTRICT_ROUTES[cobbTaxDistrictCode(taxDist)] ?? null;
}

/** Seed CSV rows to the permit harvester's property inputs. */
export function cobbSeedRowToPermitInput(row) {
  return {
    property_id: null,
    parcel_identifier: row.parcel_id,
    address_city: cobbPermitRoutingToken(row.tax_dist),
    situs_address: row.situs_address || null,
    pin: row.pin || null,
    class: row.class || null,
    tax_dist: row.tax_dist || null,
  };
}

export async function readCobbSeedRows(seedPath) {
  return parseCsvRecords(await readFile(seedPath, "utf8"));
}
