/**
 * Rebuild a property's Seed (address -> address_has_parcel -> parcel, Seed root) and its
 * `property` entity from the pinned Atlas county tables, and prove each record is
 * byte-identical to the published block by recomputing its dag-json CID against the
 * table's own `cid` / `relationship_cid` / `property_cid`. A record that does not verify
 * is returned with verified=false and must not be used.
 */
import { encode, cidOf } from "./dag-json.mjs";

const META = new Set(["cid", "property_cid", "data_group_cid", "relationship_cid", "from_cid", "to_cid"]);
const cid = (v) => cidOf(encode(v, "lex"));

/** Table row -> entity candidates (nulls dropped first, then kept). */
function candidates(row) {
  const base = {};
  for (const [k, v] of Object.entries(row)) {
    if (META.has(k)) continue;
    let value = typeof v === "bigint" ? Number(v) : v;
    if (k === "source_http_request" && typeof value === "string") value = JSON.parse(value);
    base[k] = value;
  }
  const noNulls = Object.fromEntries(Object.entries(base).filter(([, v]) => v !== null && v !== undefined));
  return [noNulls, base];
}
function verifiedEntity(row) {
  for (const c of candidates(row)) if (cid(c) === row.cid) return c;
  return null;
}

export async function rebuildProperties(tables, propertyCids) {
  const want = new Set(propertyCids);
  const out = new Map([...want].map((pc) => [pc, { property: null, parcel: null, addresses: [], rel: null }]));
  for await (const r of tables.rows("property")) if (want.has(r.property_cid)) out.get(r.property_cid).property = r;
  for await (const r of tables.rows("parcel")) if (want.has(r.property_cid)) out.get(r.property_cid).parcel = r;
  for await (const r of tables.rows("address")) if (want.has(r.property_cid)) out.get(r.property_cid).addresses.push(r);
  for await (const r of tables.rows("address_has_parcel")) if (want.has(r.property_cid)) out.get(r.property_cid).rel = r;
  const result = new Map();
  for (const [pc, rows] of out) {
    const property = rows.property && verifiedEntity(rows.property);
    const parcel = rows.parcel && verifiedEntity(rows.parcel);
    const addrRow = rows.rel && rows.addresses.find((a) => a.cid === rows.rel.from_cid);
    const address = addrRow && verifiedEntity(addrRow);
    const relRecord = rows.rel && { from: { "/": rows.rel.from_cid }, to: { "/": rows.rel.to_cid } };
    const relOk = relRecord && cid(relRecord) === rows.rel.relationship_cid && rows.rel.to_cid === rows.parcel?.cid;
    const seedRoot = rows.rel && { label: "Seed", relationships: { address_has_parcel: { "/": rows.rel.relationship_cid } } };
    const seedOk = seedRoot && cid(seedRoot) === pc;
    result.set(pc, {
      verified: Boolean(property && parcel && address && relOk && seedOk),
      checks: { property: !!property, parcel: !!parcel, address: !!address, relationship: !!relOk, seedRootIsPropertyCid: !!seedOk },
      property, parcel, address,
      cids: { property: rows.property?.cid, parcel: rows.parcel?.cid, address: rows.rel?.from_cid, relationship: rows.rel?.relationship_cid, seed: pc },
    });
  }
  return result;
}
