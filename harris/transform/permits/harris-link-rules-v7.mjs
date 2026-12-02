// Harris permits v7: extra acceptance rules for a link made by the no-ZIP address rule (keys nozip / stemnozip /
// squashnozip of harris-published-rules.mjs, label joined_by_address_unique_without_zip). The published v2-v5 build
// accepted every such link when the house number + street was unique in the roll. Checks on 2026-12-01 (Katy 71% wrong,
// Pasadena and Harris County about 0.5% wrong) led to these rules, decided by the owner the same day:
//   1. firstWordOnly: reject when only the first word(s) of the street name matched and the rest differs or is missing
//      on one side ('6 WHITE' against '6 WHITE MEADOW CT', 'FOREST TRAIL' against 'FOREST BEND AVE').
//      Not applied when the permit prints the parcel's own ZIP (v7b, sameZip).
//      A missing or different final street type alone is fine ('BUFFALO PASS' = 'BUFFALO PASS DR', 'MASON RD' ~ 'MASON ST').
//   2. cityOk: for a city source, the parcel must be taxed by that city (HCAD real_acct.jurs code, Pasadena = 074).
//   3. distanceOk: for Harris County unincorporated, the permit's map point or the median point of its printed ZIP must be
//      within FAR_KM of the median point of the parcel's ZIP. No evidence on either side = keep (never drop on missing evidence).
// New sources added since v6 do not use the no-ZIP rule at all (measure-new-sources.mjs NO_NOZIP=1).
export const FAR_KM = 20;
export const CITY_JURS = { 'City of Pasadena': '074', 'City of Baytown': '051', 'City of Deer Park': '054', 'City of Houston': '061' };
const same = (a, b) => a === b || a === `${b}S` || b === `${a}S`; // MDW / MDWS, SPG / SPGS
const extra = (x) => x.base.split(' ').slice(x.stem.split(' ').length);
/** p = addressParts(permit), s = addressParts(parcel situs). true when the link rests on the first word(s) only. */
export function firstWordOnly(p, s) {
  if (!p || !s || p.base === s.base) return false;
  const a = extra(p), b = extra(s);
  if (Math.max(a.length, b.length) < 2) return false; // only a street type differs or is missing
  if (a.length && b.length) return !same(a[0], b[0]); // 'SANDY CREEK DR' against 'SANDY HOLLOW DR'
  return p.stem.split(' ').length < 2; // one side has no suffix word: '6 WHITE' is first-word-only, '3940 RED BLUFF' is not
}
/** v7b: a first-word-only match is still accepted when the permit prints the parcel's own ZIP
 * ('5826 BRENWOOD 77449' = '5826 BRENWOOD GLEN TRL 77449'): the published v7b build keeps those 636 rows. */
export const sameZip = (permitZip, parcelZip) => Boolean(permitZip) && permitZip === parcelZip;
export const cityOk = (source, jurs) => !CITY_JURS[source] || jurs.includes(CITY_JURS[source]);
export const km = (a, b) => { const R = 6371, r = Math.PI / 180, dy = (b[1] - a[1]) * r, dx = (b[0] - a[0]) * r * Math.cos(((a[1] + b[1]) / 2) * r); return R * Math.hypot(dx, dy); };
/** point = permit map point [lon, lat] or null; own = median point of the permit's printed ZIP or null; target = median
 * point of the parcel's ZIP or null. Returns { ok, km } with ok = null when there is no evidence. */
export function distanceOk(point, own, target) {
  const ds = target ? [point ? km(point, target) : null, own ? km(own, target) : null].filter((x) => x != null) : [];
  if (!ds.length) return { ok: null, km: null };
  const d = Math.min(...ds); return { ok: d <= FAR_KM, km: Math.round(d * 10) / 10 };
}
