import { parseCsvRecords } from "../core/csv.mjs";
import {
  normalizePermitParcelIdentifier,
  tryNormalizeParcelIdentifier,
} from "./normalization.mjs";
import { buildSitusIndex, parseSitus, situsKey } from "./situs-match.mjs";

/**
 * Seed context for linking bulk permit sources to the requested parcels.
 * Every rule here links to a seed parcel only on explicit target evidence:
 * an exact parcel identifier, a land PIN that names exactly one account, or
 * an exact situs that names exactly one account.
 */
export function buildSeedContext(profile, csvText) {
  const rows = parseCsvRecords(csvText);
  const parcels = new Set();
  const pinToParcels = new Map();
  const situsOf = new Map();
  for (const row of rows) {
    const parcel = normalizePermitParcelIdentifier(profile, row.parcel_id);
    parcels.add(parcel);
    situsOf.set(parcel, row.situs_address ?? null);
    const pin = tryNormalizeParcelIdentifier(profile.parcelIdentifierFormat, row.pin);
    if (pin) pinToParcels.set(pin, [...(pinToParcels.get(pin) ?? []), parcel]);
  }
  const situsIndex = buildSitusIndex(rows, {
    parcelOf: (row) => normalizePermitParcelIdentifier(profile, row.parcel_id),
    addressOf: (row) => row.situs_address,
  });
  return { rows, parcels, pinToParcels, situsOf, situsIndex };
}

/** Exact parcel only (the original bulk rule). */
export function linkExactParcel(parcel, seed) {
  if (!parcel) return { parcel: null, reason: "printed-parcel-not-a-parcel-identifier" };
  if (seed.parcels.has(parcel)) return { parcel, linkResolution: null };
  return {
    parcel: null,
    reason: seed.pinToParcels.has(parcel) ? "matches-land-pin-only" : "parcel-not-in-seed",
    pinAccountCount: seed.pinToParcels.get(parcel)?.length ?? null,
  };
}

/**
 * Exact PARID first; otherwise a land PIN that maps to exactly one PARID.
 * A PIN shared by several accounts (condominiums) stays unlinked.
 */
export function linkParcelWithPinFallback(parcel, seed) {
  if (!parcel) return { parcel: null, reason: "printed-parcel-not-a-parcel-identifier" };
  const pinAccounts = seed.pinToParcels.get(parcel) ?? [];
  if (seed.parcels.has(parcel)) {
    return {
      parcel,
      linkResolution:
        pinAccounts.length > 1
          ? { rule: "exact-parid", note: `printed value is also the land PIN of ${pinAccounts.length} accounts` }
          : null,
    };
  }
  if (pinAccounts.length === 1) {
    return {
      parcel: pinAccounts[0],
      linkResolution: { rule: "land-pin-single-account", printedParcel: parcel },
    };
  }
  if (pinAccounts.length > 1) {
    return { parcel: null, reason: "land-pin-multiple-accounts", pinAccountCount: pinAccounts.length };
  }
  return { parcel: null, reason: "parcel-not-in-seed" };
}

/** Exact, unique house number + street name + street type. */
export function linkUniqueSitus(parsedSitus, seed) {
  const key = situsKey(parsedSitus);
  if (!key) return { parcel: null, reason: "no-house-number-or-street" };
  const matches = [...(seed.situsIndex.get(key) ?? [])];
  if (matches.length === 1) {
    return { parcel: matches[0], linkResolution: { rule: "unique-situs", situsKey: key } };
  }
  if (matches.length === 0) return { parcel: null, reason: "situs-not-in-seed", situsKey: key };
  return { parcel: null, reason: "situs-ambiguous", situsKey: key, situsAccountCount: matches.length };
}

export function seedSitus(seed, parcel) {
  return parseSitus(seed.situsOf.get(parcel));
}
