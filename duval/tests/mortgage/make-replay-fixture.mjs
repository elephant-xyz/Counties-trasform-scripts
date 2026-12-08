#!/usr/bin/env node
/**
 * Build the offline replay fixture for transform-mortgages.mjs: a synthetic Atlas county
 * (tables as JSONL, every record with a real dag-json CID so the Seed/property rebuild
 * verifies) and enriched index.json files in the duval-detail-v3 / duval-tx-v1 shape, one per
 * decision path of the publication rule (clerk PIN, else exactly one closing-deed PIN; transform
 * v6). The Atlas side has only the tables that rule may read (property, and the four the Seed
 * rebuild reads): no deed, owner or sales tables, so a transform that tried another source would
 * fail here. Legal text that names an Atlas lot is kept on unpublished cases to prove it is not
 * read. Synthetic names, addresses and parcels (year 2099, parcels 99…), except case 2026126435:
 * the real clerk facts of that mortgage (an LLC borrower) and the real UnixFS CID of its stored
 * PDF (pdf-cids.json), on a synthetic Atlas property. Borrower shapes as seen on real mortgages
 * (one person; an LLC; two people with ETAL and a suffix; a trust, its trustee, the SEALED
 * placeholder, a double surname and a surname particle). Mortgage CID: live manifest 2026-12-07.
 * Then runs the transform once and stores its output as the expected result.
 *
 * Usage: node make-replay-fixture.mjs        (rewrites duval/fixtures/mortgage/replay/)
 */
import { writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { encode, cidOf } from "../../mortgage/dag-json.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FX = join(HERE, "..", "..", "fixtures", "mortgage", "replay");
const cid = (v) => cidOf(encode(v, "lex"));
rmSync(FX, { recursive: true, force: true });
mkdirSync(join(FX, "atlas"), { recursive: true });

// ---------- synthetic Atlas county ----------
const SRC = { method: "GET", url: "https://example.invalid/fixture" };
const tables = { address: [], parcel: [], property: [], address_has_parcel: [] };
const P = {}; // key -> { parcel, propertyCid }
function addProperty(key, parcel, legal, { tamperAddress = false } = {}) {
  const address = { city_name: "JACKSONVILLE", country_code: "US", county_name: "Duval", postal_code: "00000", request_identifier: `fixture-${parcel}`, source_http_request: SRC, unnormalized_address: `${key.length} FIXTURE WAY ${key}` };
  const parcelEntity = { parcel_identifier: parcel, request_identifier: `fixture-${parcel}`, source_http_request: SRC };
  const property = { parcel_identifier: parcel, property_legal_description_text: legal, property_type: "SingleFamily", request_identifier: `fixture-${parcel}`, source_http_request: SRC };
  // A tampered address row carries the CID of different content: the rebuild must refuse it.
  const addressCid = cid(tamperAddress ? { ...address, unnormalized_address: "TAMPERED" } : address);
  const parcelCid = cid(parcelEntity);
  const relationshipCid = cid({ from: { "/": addressCid }, to: { "/": parcelCid } });
  const propertyCid = cid({ label: "Seed", relationships: { address_has_parcel: { "/": relationshipCid } } });
  const row = (e, c) => ({ ...e, source_http_request: JSON.stringify(e.source_http_request), cid: c, property_cid: propertyCid });
  tables.address.push(row(address, addressCid));
  tables.parcel.push(row(parcelEntity, parcelCid));
  tables.property.push(row(property, cid(property)));
  tables.address_has_parcel.push({ from_cid: addressCid, to_cid: parcelCid, relationship_cid: relationshipCid, property_cid: propertyCid });
  P[key] = { parcel, propertyCid };
}
addProperty("A", "9900010100R", "1-1 01-1S-26E FIXTURE ESTATES L1 B1");
addProperty("B", "9900010200R", "1-1 01-1S-26E FIXTURE ESTATES L2 B1");
addProperty("C", "9900010300R", "1-1 01-1S-26E FIXTURE ESTATES L3 B1");
addProperty("D", "9900010400R", "1-1 01-1S-26E FIXTURE ESTATES L4 B1");
addProperty("E", "9900010500R", "1-1 01-1S-26E FIXTURE ESTATES L5 B1");
addProperty("F", "9900010600R", "1-1 01-1S-26E FIXTURE ESTATES L6 B1");
addProperty("G", "9900070000R", "2-2 02-1S-26E FIXTURE PARK MASTER");
addProperty("H", "9900070010R", "2-2 02-1S-26E FIXTURE PARK L10");
addProperty("I", "9900010900R", "1-1 01-1S-26E FIXTURE ESTATES L9 B1");
addProperty("J", "9900011000R", "1-1 01-1S-26E FIXTURE ESTATES L10 B1");
addProperty("K1", "9900011100R", "1-1 01-1S-26E FIXTURE ESTATES L11 B1");
addProperty("K2", "9900011200R", "1-1 01-1S-26E FIXTURE ESTATES L12 B1");
addProperty("L", "9900011300R", "1-1 01-1S-26E FIXTURE ESTATES L13 B1", { tamperAddress: true });
addProperty("M1", "9900012000R", "1-1 01-1S-26E FIXTURE ESTATES L20 B1");
addProperty("M2", "9900012000A", "1-1 01-1S-26E FIXTURE ESTATES L20 B1 AIR RIGHTS");
addProperty("N", "1728510000R", "FIXTURE SEED FOR THE REAL PARCEL OF 2026126435");
for (const [name, rows] of Object.entries(tables)) writeFileSync(join(FX, "atlas", `${name}.jsonl`), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
writeFileSync(join(FX, "atlas", "root.json"), JSON.stringify({ tablesCid: "fixture-tables-v1", countyRoot: "fixture-county-root" }, null, 1) + "\n");
writeFileSync(join(FX, "manifest.json"), JSON.stringify({ Mortgage: { ipfsCid: "bafkreic623gqvsuf2xsktprfntmol4rfj6t242yypqb3e7n4ajj473myge" }, Seed: { ipfsCid: "bafkreigquj5dtculoggaejynrbqfoz7hwt4gzf3fkpxzdpipeutgqtxcju" } }, null, 1) + "\n");

// ---------- enriched index.json (duval-detail-v3 clerk, duval-tx-v1 transaction) ----------
const MERS = "MORTGAGE ELECTRONIC REGISTRATION SYSTEMS INC";
function mortgage(n, { instrument = `2099000${n}`, record = "2099-03-02", pin = null, legalPin = null, legal = "", borrowers = ["FIXTURE BORROWER"],
  grantees = ["FIXTURE BANK NA", MERS], deeds = [], amount = 100000 + Number(n) }) {
  const parcelIdentifier = pin ? `${pin.replace("-", "")}R` : legalPin;
  const deedParcels = [...new Set(deeds.map((d) => d.pin).filter(Boolean))];
  return {
    instrumentNumber: instrument, recordDate: record, docType: "MORTGAGE",
    clerk: {
      source: "fixture", detailUrl: `https://or.duvalclerk.com/details/JumpToInstrumentNumber/2/${instrument}`, parserVersion: "duval-detail-v3",
      instrumentNumber: instrument, recordDate: record, bookType: "OR - Official Records", book: "99002", page: String(n), pageCount: 12,
      docTypeCode: "MTG", docTypeDescription: "MORTGAGE", grantors: borrowers, grantees, consideration: amount, executionDate: null,
      legalDescriptions: legal ? [legal] : [], pin, parcelIdentifier, parcelIdentifierSource: pin ? "PIN # field" : legalPin ? "legal description" : null,
      relatedDocuments: [], transactionId: 990000 + Number(n),
    },
    transaction: {
      builderVersion: "duval-tx-v1", method: "transactionId", transactionId: 990000 + Number(n),
      documents: deeds.map((d, i) => ({ instrumentNumber: `${instrument}${i + 1}`, docType: "DEED", recordDate: record, bookPage: `99001/${n}${i + 1}`, grantors: ["FIXTURE SELLER"], grantees: borrowers,
        consideration: 200000, legalDescription: legal, parcelIdentifier: d.pin ?? null, parcelIdentifierSource: d.pin ? "PIN # field" : null, transactionItemId: i + 1 })),
      deedParcels,
    },
  };
}
const cases = {
  101: mortgage(101, { pin: "990001-0100", legal: "L1 B1 FIXTURE ESTATES", deeds: [{ pin: "9900010100R" }] }), // clerk PIN -> published (clerk_pin)
  102: mortgage(102, { pin: "990001-0200", legal: "L2 B1 FIXTURE ESTATES" }), // refinance with a clerk PIN
  103: mortgage(103, { legal: "L3 B1 FIXTURE ESTATES", deeds: [{}] }), // closing deed without a PIN, legal names an Atlas lot -> name-only
  104: mortgage(104, { legal: "L4 B1 FIXTURE ESTATES", deeds: [{ pin: "9900010400R" }] }), // no clerk PIN, one closing-deed PIN -> closing_deed_pin
  105: mortgage(105, { pin: "990001-0500", legal: "L5 B1 FIXTURE ESTATES", deeds: [{ pin: "9900010600R" }] }), // the clerk PIN wins over the deed's
  106: mortgage(106, { pin: "990007-0000", legal: "FIXTURE PARK MASTER", deeds: [{ pin: "9900070010R" }] }), // a …0000 PIN links as printed
  107: mortgage(107, { legal: "L9 B1 FIXTURE ESTATES", deeds: [{ pin: "9900010300R" }, { pin: "9900010600R" }] }), // two closing-deed parcels -> name-only
  109: mortgage(109, { legal: "L9 B1 FIXTURE ESTATES" }), // legal names an Atlas lot, no PIN anywhere -> name-only
  111: mortgage(111, { pin: "990001-0100", legal: "L1 B1 FIXTURE ESTATES" }), // second loan on the same property
  115: mortgage(115, { pin: "990009-9990", legal: "L22 B1 FIXTURE ESTATES" }), // clerk PIN not in Atlas
  116: mortgage(116, { pin: "990001-1300", legal: "L13 B1 FIXTURE ESTATES" }), // links, but its Seed does not verify -> held
  117: mortgage(117, {}), // no legal, no PIN
  118: mortgage(118, { legal: "L22 B1 FIXTURE ESTATES", deeds: [{ pin: "9900099990R" }] }), // closing-deed PIN not in Atlas
  119: mortgage(119, { legalPin: "9900010900R", legal: "990001-0900 L9 B1 FIXTURE ESTATES" }), // PIN printed in the clerk legal -> clerk_pin
  120: mortgage(120, { pin: "990001-0300", legal: "L3 B1 FIXTURE ESTATES", borrowers: ["DE LOS FIXTURA ANGEL"], grantees: ["FIXTURE HOME LOANS INC ETAL", `${MERS} ETAL`] }), // one person, surname particle
  121: mortgage(121, { legal: "L4 B1 FIXTURE ESTATES", deeds: [{ pin: "9900010400R" }], borrowers: ["1112 FIXTURE STREET LLC"], grantees: ["FIXTURE CAPITAL BANK N A"] }), // LLC, closing-deed PIN
  122: mortgage(122, { pin: "990001-0600", legal: "L6 B1 FIXTURE ESTATES", borrowers: ["FIXTURE JOHN A JR ETAL", "FIXTURE MARY ANN ETAL"] }), // two people
  123: mortgage(123, { pin: "990001-1000", legal: "L10 B1 FIXTURE ESTATES", borrowers: ["THE FIXTURE FAMILY REVOCABLE TRUST", "FIXTURE ROBERT W TRUSTEE", "SEALED", "FIXTURA FIXTURE MARIA ELENA"] }), // trust, trustee, placeholder, double surname
  124: mortgage(124, { pin: "990001-2000", legal: "L20 B1 FIXTURE ESTATES" }), // Atlas has two properties with this parcel number
  125: mortgage(125, { pin: "990009-9991", legal: "L2 B1 FIXTURE ESTATES", deeds: [{ pin: "9900010200R" }] }), // clerk PIN not in Atlas, one closing-deed parcel that is -> closing_deed_pin_clerk_pin_not_in_atlas
  126: mortgage(126, { pin: "990009-9992", legal: "L22 B1 FIXTURE ESTATES", deeds: [{ pin: "9900099993R" }] }), // clerk PIN and deed parcel both not in Atlas -> parcel_id_not_in_atlas
  // Real clerk facts of Duval 2026126435 (LLC borrower, PIN # field); its PDF CID is in pdf-cids.json.
  real: mortgage(126435, { instrument: "2026126435", record: "2026-06-01", pin: "172851-0000", legal: "L 1 B 1 NEPTUNE GARDENS &C", borrowers: ["1112 THIRD STREET LLC"], grantees: ["FLORIDA CAPITAL BANK N A"], amount: 12400000 }),
};
Object.assign(cases.real.clerk, { book: "21926", page: "265", pageCount: 11, executionDate: "2026-05-28", transactionId: 5527825, source: "or.duvalclerk.com document detail page (real record, trimmed)" });
Object.assign(cases.real.transaction, { transactionId: 5527825 });
const clerkOf = (idx) => idx.clerk.instrumentNumber;
for (const idx of Object.values(cases)) {
  const dir = join(FX, "index", "FL", "duval", clerkOf(idx).slice(0, 4), clerkOf(idx));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.json"), JSON.stringify(idx, null, 1) + "\n");
}
writeFileSync(join(FX, "pdf-cids.json"), JSON.stringify({ 2026126435: "bafybeign6dzticclokhpzluukgzrhbbi2nfq25j4lx7ywl7fltmoioit44" }, null, 1) + "\n");

// ---------- expected output ----------
execFileSync(process.execPath, [join(HERE, "..", "..", "mortgage", "transform-mortgages.mjs"), "--index-dir", join(FX, "index"), "--tables-fixture", join(FX, "atlas"), "--manifest", join(FX, "manifest.json"), "--pdf-cids", join(FX, "pdf-cids.json"), "--out", join(FX, "expected")], { stdio: ["ignore", "ignore", "inherit"] });
console.log(JSON.stringify({ fixture: "duval/fixtures/mortgage/replay", mortgages: Object.keys(cases).length, properties: Object.keys(P).length }));
