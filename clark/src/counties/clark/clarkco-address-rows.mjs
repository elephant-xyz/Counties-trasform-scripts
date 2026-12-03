/**
 * CLARKCO address rows -> issuer row fields, shared by the transform. Phases are read in order
 * (`addresses`, then `addresses-v2`) and the FIRST address row seen for a permit wins, exactly as
 * scripts/clark-clarkco-resolve.mjs binds links, so a transformed permit always carries the same
 * address the link was resolved from.
 */
export const ADDRESS_PHASES = ["addresses", "addresses-v2"];

/** Merge one address-unit row into `rows` (Map permit -> issuer fields); returns true when applied. */
export function applyAddressRow(rows, want, g, srcPath) {
  if (!g?.permitNumber || !want.has(g.permitNumber)) return false;
  const e = rows.get(g.permitNumber) ?? { num: g.permitNumber };
  if (e.addrSrc) return false; // first address row for the permit wins
  if (g.source === "grid") Object.assign(e, { date: g.cells[1] || e.date, type: g.cells[3] || e.type, description: g.cells[4] ?? e.description, project: g.cells[5] ?? e.project, status: g.cells[6] ?? e.status, address: g.address ?? e.address, addrSrc: srcPath });
  else if (g.source === "detail") Object.assign(e, { address: g.workLocation ?? e.address, addrSrc: srcPath });
  else return false;
  rows.set(g.permitNumber, e);
  return true;
}
