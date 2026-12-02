import { PermitSourceError } from "./errors.mjs";

export function normalizeDuvalParcelIdentifier(value) {
  const raw = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/R$/, "");
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 10) {
    throw new PermitSourceError(
      `Invalid Duval RE number "${String(value ?? "")}"`,
      {
        classification: "permanent",
        code: "invalid_parcel_identifier",
      },
    );
  }
  return `${digits.slice(0, 6)}-${digits.slice(6)}`;
}

export function normalizeBrowardParcelIdentifier(value) {
  const normalized = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[-\s]/g, "");
  if (!/^[A-Z0-9]{12}$/.test(normalized)) {
    throw new PermitSourceError(
      `Invalid Broward folio "${String(value ?? "")}"`,
      {
        classification: "permanent",
        code: "invalid_parcel_identifier",
      },
    );
  }
  return normalized;
}

/**
 * Normalize a fixed-width all-digit parcel identifier (for example Cobb GA's
 * 11-digit PARID). Dashes and spaces are display separators; leading zeros are
 * significant, so the value stays text.
 */
export function normalizeFixedDigitsParcelIdentifier(value, length) {
  const normalized = String(value ?? "")
    .trim()
    .replace(/[-\s.]/g, "");
  if (!new RegExp(`^\\d{${length}}$`).test(normalized)) {
    throw new PermitSourceError(
      `Invalid ${length}-digit parcel identifier "${String(value ?? "")}"`,
      {
        classification: "permanent",
        code: "invalid_parcel_identifier",
      },
    );
  }
  return normalized;
}

/**
 * Return the normalized identifier, or null when the source value is not a
 * well-formed parcel identifier for the format. Used for source-printed parcel
 * fields that must never be coerced into a link.
 */
export function tryNormalizeParcelIdentifier(format, value) {
  try {
    return normalizeParcelIdentifierForFormat(format, value);
  } catch (error) {
    if (error?.code === "invalid_parcel_identifier") return null;
    throw error;
  }
}

export function normalizeParcelIdentifierForFormat(format, value) {
  if (format === "broward-folio") {
    return normalizeBrowardParcelIdentifier(value);
  }
  if (format === "digits-11") {
    return normalizeFixedDigitsParcelIdentifier(value, 11);
  }
  return normalizeDuvalParcelIdentifier(value);
}

export function normalizePermitParcelIdentifier(profile, value) {
  return normalizeParcelIdentifierForFormat(
    profile.parcelIdentifierFormat,
    value,
  );
}

export function normalizeSourcePayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return JSON.parse(
    JSON.stringify(value, (_key, child) =>
      child === undefined ? null : child,
    ),
  );
}

export function formatParcelForSource(parcelIdentifier, format) {
  const normalized = normalizeDuvalParcelIdentifier(parcelIdentifier);
  if (format === "digits-only") return normalized.replace("-", "");
  if (format === "source-specific") return normalized.replace("-", " ");
  return normalized;
}

export function routePermitJurisdiction(profile, city) {
  const normalizedCity = String(city ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
  const exact = profile.jurisdictions.find((jurisdiction) =>
    jurisdiction.routingCities.some(
      (alias) => {
        const normalizedAlias = alias.trim().toUpperCase();
        return (
          normalizedAlias === normalizedCity ||
          normalizedCity.endsWith(` ${normalizedAlias}`) ||
          normalizedCity.includes(`, ${normalizedAlias},`)
        );
      },
    ),
  );
  if (exact) return exact;
  if (profile.defaultRoutingPolicy === "explicit-only") return null;
  return profile.jurisdictions.find(
    (jurisdiction) => jurisdiction.defaultForUnmatchedCity,
  );
}

export function parsePortalDate(value) {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw || /no data|not available/i.test(raw)) return null;
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const usMatch = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!usMatch) return null;
  return `${usMatch[3]}-${usMatch[1].padStart(2, "0")}-${usMatch[2].padStart(2, "0")}`;
}

export function parsePortalMoney(value) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(String(value).replace(/[$,\s]/g, ""));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function isRoofPermit(...values) {
  return values.some((value) =>
    /\b(?:roof|reroof|re-roof|shingle)\b/i.test(String(value ?? "")),
  );
}
