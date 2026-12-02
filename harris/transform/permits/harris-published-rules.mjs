// Verbatim copy of the address-key and permit-type rules of the published Harris permit build
// (data/artifacts/county-repair-job-archive/transforms/harris-tx-permits-v5/transform.mjs, lines 117-158 and 256-284).
// Do not edit here: the published group was built with these rules.
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
// ---------- address normalisation (same rules as repair/permits/address-join/addr.py) ----------
const SUFFIX = { STREET: 'ST', STR: 'ST', AVENUE: 'AVE', AV: 'AVE', DRIVE: 'DR', ROAD: 'RD', LANE: 'LN', LA: 'LN', BOULEVARD: 'BLVD', BLV: 'BLVD', COURT: 'CT', CIRCLE: 'CIR', PLACE: 'PL', PARKWAY: 'PKWY', PKY: 'PKWY', TRAIL: 'TRL', TR: 'TRL', HIGHWAY: 'HWY', FREEWAY: 'FWY', EXPRESSWAY: 'EXPY', TERRACE: 'TER', SQUARE: 'SQ', CROSSING: 'XING', COVE: 'CV', POINT: 'PT', RIDGE: 'RDG', MOUNT: 'MT', HOLLOW: 'HOLW', GLEN: 'GLN', HEIGHTS: 'HTS', VIEW: 'VW', VISTA: 'VIS', BEND: 'BND', CREEK: 'CRK', MEADOW: 'MDW', MEADOWS: 'MDWS', SPRINGS: 'SPGS', PLAZA: 'PLZ', ALLEY: 'ALY', CENTER: 'CTR' };
const DIRS = { NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', NORTHEAST: 'NE', NORTHWEST: 'NW', SOUTHEAST: 'SE', SOUTHWEST: 'SW' };
const SUFFIX_SET = new Set([...Object.values(SUFFIX), 'LOOP', 'PATH', 'RUN', 'WAY', 'ROW', 'PASS', 'WALK', 'CT', 'XING']);
export function normStreet(s) {
  s = str(s); if (!s) return null;
  const toks = s.toUpperCase().replace(/[.,#']/g, ' ').replace(/\s+/g, ' ').trim().split(' ').map((t) => DIRS[t] ?? SUFFIX[t] ?? t);
  return toks.join(' ') || null;
}
const UNIT_KW = /\s+(?:APT|UNIT|STE|SUITE|BLDG|BLD|#|SPC|LOT|FLR|FL|RM)\s*[:#]?\s*([A-Z0-9&-]*)\s*$/i;
/** Address parts: '1700 MAIN ST 4A' -> { num: '1700', full: 'MAIN ST 4A', base: 'MAIN ST', zip }.
 * base ends at the last street-suffix token (the rest is a unit / building / floor as written). */
export function addressParts(line, zip) {
  let s = str(line)?.toUpperCase(); const z = str(zip)?.match(/^\d{5}/)?.[0] ?? null;
  if (!s) return null;
  s = s.split(',')[0].replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const m = s.match(/^0*(\d+)(?:\s+1\/2)?\s+(.+)$/); if (!m || m[1] === '0') return null;
  const full = normStreet(m[2]); if (!full) return null;
  const toks = full.split(' ');
  let i = toks.length - 1; while (i > 0 && !SUFFIX_SET.has(toks[i])) i--;
  const base = i > 0 ? toks.slice(0, i + 1).join(' ') : normStreet(m[2].replace(UNIT_KW, ''));
  const bt = base.split(' '); const core = bt.length > 1 && SUFFIX_SET.has(bt.at(-1)) ? bt.slice(0, -1).join(' ') : base;
  const st = base.split(' '); while (st.length > 1 && SUFFIX_SET.has(st.at(-1))) st.pop();
  return { num: m[1], full, base, core, stem: st.join(' '), zip: z };
}
/** keys in lookup order: [index, key] */
export function addressKeys(line, zip) {
  const a = addressParts(line, zip); if (!a) return [];
  const k = [];
  if (a.zip) k.push(['full', `${a.num}|${a.full}|${a.zip}`]);
  if (a.zip && a.base !== a.full) k.push(['base', `${a.num}|${a.base}|${a.zip}`]);
  if (a.zip && a.base === a.full) k.push(['base', `${a.num}|${a.base}|${a.zip}`]);
  if (a.zip) k.push(['core', `${a.num}|${a.core}|${a.zip}`]);
  if (a.zip && a.stem !== a.core) k.push(['stem', `${a.num}|${a.stem}|${a.zip}`]);
  k.push(['nozip', `${a.num}|${a.base}`]);
  k.push(['stemnozip', `${a.num}|${a.stem}`]);
  // v3: same keys with the street's spaces removed ('JUDY LEIGH' = 'JUDYLEIGH'); still exact and unique-only
  if (a.zip) k.push(['squash', `${a.num}|${a.stem.replace(/ /g, '')}|${a.zip}`]);
  k.push(['squashnozip', `${a.num}|${a.stem.replace(/ /g, '')}`]);
  return k;
}

const NOT_PROPERTY_WORK = /VARIANCE|CERTIFICATE OF OCCUPANCY|\bC\.?O\.? APPLICATION|\bSIGN\b|SIGNS\b|LICEN[CS]E|REGISTRATION|GARAGE SALE|FIREWORK|SPECIAL EVENT|ZONING|\bPLAT\b|^LAND\b|TEMPORARY USE|FOOD|HAZARDOUS MATERIAL|RENEWAL|RIGHT OF WAY NOTIFICATION|ROW NOTIFICATION|FIBER OPTIC|\(P\)|ALARM PERMIT|SOLICIT|BANNER|TREE REMOVAL|HEALTH|ABATEMENT|CODE CASE|COMPLAINT|INSPECTION ONLY|TRANSFER/i;
export function classifyText(text) {
  const t = String(text ?? '').toUpperCase();
  if (!t.trim() || NOT_PROPERTY_WORK.test(t)) return null;
  const res = /RESIDEN|SINGLE FAMILY|\b1 FAMILY|\bSF\b|DUPLEX|TOWNHOME|TOWNHOUSE|TRACT HOME|APARTMENT|DWELLING/.test(t);
  let action = null;
  if (/\bNEW\b/.test(t)) action = 'New';
  else if (/ADDITION/.test(t)) action = 'Addition';
  else if (/REPAIR|FOUNDATION|FLOOD RECOVERY|FLOOD DAMAGE|STORM EVENT/.test(t)) action = 'Repair';
  else if (/REMODEL|ALTERATION|CONVERSION|TENANT|BUILD-?OUT|FINISH OUT|LEASE SPACE/.test(t)) action = 'Alteration';
  if (/DEMOLI/.test(t)) return ['Demolition', 'Remove'];
  if (/SOLAR|PHOTOVOLTAIC/.test(t)) return ['Solar', action];
  if (/SWIMMING POOL|\bPOOL\b|\bSPA\b/.test(t)) return ['PoolSpaInstallation', action];
  if (/FENCE/.test(t)) return ['Fencing', action];
  if (/ROOF/.test(t)) return ['Roofing', action];
  if (/SPRINKL|FIRE ALARM|FIRE PROTECT|FIRE SUPPRESS|HOOD SYSTEM/.test(t)) return ['FireProtectionSystem', action];
  if (/ELECTRIC/.test(t)) return ['Electrical', action];
  if (/PLUMB|IRRIGATION|BACKFLOW|WATER HEATER|SEWER|SEPTIC|SEWERAGE/.test(t)) return ['Plumbing', action];
  if (/MECHANIC|HVAC|AIR CONDITION/.test(t)) return ['MechanicalHVAC', action];
  if (/\bGAS\b/.test(t)) return ['GasInstallation', action];
  if (/DRIVEWAY|SIDEWALK|CURB/.test(t)) return ['DrivewayPermit', action];
  if (/MOBILE HOME|MANUFACTURED/.test(t)) return ['MobileHomeRV', action];
  if (/RELOCAT|HOUSE MOVE|BUILDING MOVE|STRUCTURE MOVE/.test(t)) return ['StructureMove', action];
  if (/SITE WORK|SITE DEVELOPMENT|PAVING|PARKING LOT|GRADING|FILL|DRAINAGE|DETENTION|STORM ?WATER|CULVERT|SUBDIVISION|SUBDIV/.test(t)) return ['SiteDevelopment', action];
  if (action === 'Addition') return ['BuildingAddition', action];
  if (/ACCESSORY|SHED|CARPORT|GARAGE|GAZEBO|PATIO|DECK|MISC/.test(t)) return ['GeneralBuilding', action];
  if (/BUILDING|CONSTRUCTION|REMODEL|STRUCTURE|FLOOD|COMMERCIAL|RESIDEN|DWELLING|HOME/.test(t)) return [res ? 'ResidentialConstruction' : 'CommercialConstruction', action];
  return ['GeneralBuilding', action];
}
