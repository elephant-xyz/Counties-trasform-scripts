#!/usr/bin/env node
/**
 * Build the offline replay fixture for transform-mortgages.mjs: a synthetic Atlas county
 * (tables as JSONL, every record with a real dag-json CID so the Seed/property rebuild
 * verifies) and synthetic enriched index.json files, one per decision path of the
 * clerk-parcel-ID-only rule (transform v3). The Atlas side has only the tables that rule may
 * read (property, and the four the Seed rebuild reads): no deed, owner or sales tables, so a
 * transform that tried another source would fail here. Closing deeds stay in the index files
 * to prove they are ignored. No real names, addresses or parcels (year 2099, parcels 99…).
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
for (const [name, rows] of Object.entries(tables)) writeFileSync(join(FX, "atlas", `${name}.jsonl`), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
writeFileSync(join(FX, "atlas", "root.json"), JSON.stringify({ tablesCid: "fixture-tables-v1", countyRoot: "fixture-county-root" }, null, 1) + "\n");
writeFileSync(join(FX, "manifest.json"), JSON.stringify({ Mortgage: { ipfsCid: "bafkreihjhyr4r7h23yu6a6oyatvnupblcgbhby73iwiphbpgc4ezmhclhy" }, Seed: { ipfsCid: "bafkreigquj5dtculoggaejynrbqfoz7hwt4gzf3fkpxzdpipeutgqtxcju" } }, null, 1) + "\n");

// ---------- synthetic enriched index.json, one per decision path ----------
const MERS = "MORTGAGE ELECTRONIC REGISTRATION SYSTEMS INC";
function mortgage(n, { record = "2099-03-02", pins = [], legal = "", borrowers = ["FIXTURE BORROWER"], deeds = [] }) {
  const instrument = `2099000${n}`;
  return {
    clerk: {
      source: "fixture", parserVersion: "duval-clerk-v2", harvestRun: "fixture", recordDateTime: record, instrument,
      bookPage: `99002/${n}`, docType: "MORTGAGE", docTypeCode: "MTG", executionDate: "2099-02-20",
      grantors: borrowers, grantees: ["FIXTURE BANK NA", MERS], legalDescriptions: legal ? [legal] : [], legals: [],
      propertyAddresses: [], parcelNumber: pins[0] ?? null, parcelNumbers: pins, relatedDocLinks: [], consideration: 100000 + Number(n), pageCount: 10,
    },
    transaction: {
      method: deeds.length ? "transactionId" : "none", transactionId: 990000 + Number(n),
      documents: deeds.map((d, i) => ({
        instrument: `2099000${n}${i + 1}`, bookPage: d.bookPage, docType: "DEED", docTypeCode: "DEED", kind: "deed", recordDateTime: record, executionDate: "2099-02-20",
        grantors: ["FIXTURE SELLER"], grantees: d.buyers ?? borrowers, consideration: 200000, legal: d.legal ?? legal, printedParcelNumbers: d.pins ?? [], relatedDocLinks: [], offset: -(i + 1), transactionItemId: 1, detailSha256: "fixture",
      })),
    },
  };
}
const cases = {
  101: mortgage(101, { pins: ["9900010100"], legal: "L1 B1 FIXTURE ESTATES", deeds: [{ bookPage: "99001/101", pins: ["9900010100"] }] }), // clerk ID -> linked
  102: mortgage(102, { pins: ["9900010200"], legal: "L2 B1 FIXTURE ESTATES" }), // refinance with a clerk ID -> linked
  103: mortgage(103, { legal: "L3 B1 FIXTURE ESTATES", deeds: [{ bookPage: "99001/103" }] }), // closing deed only -> not used
  104: mortgage(104, { legal: "L4 B1 FIXTURE ESTATES", deeds: [{ bookPage: "99001/104", pins: ["9900010400"] }] }), // ID on the deed only -> not used
  105: mortgage(105, { pins: ["9900010500"], legal: "L5 B1 FIXTURE ESTATES", deeds: [{ bookPage: "99001/105", pins: ["9900010600"] }] }), // deed names another parcel: the mortgage's ID decides
  106: mortgage(106, { pins: ["9900070000"], legal: "FIXTURE PARK MASTER", deeds: [{ bookPage: "99001/106", pins: ["9900070010"] }] }), // a …0000 ID links as printed
  107: mortgage(107, { legal: "L9 B1 FIXTURE ESTATES", deeds: [{ bookPage: "99001/1071" }, { bookPage: "99001/1072" }] }), // two deeds, no ID -> not used
  109: mortgage(109, { legal: "L5 B2 FIXTURE ESTATES" }), // nothing
  111: mortgage(111, { pins: ["9900010100"], legal: "L1 B1 FIXTURE ESTATES" }), // second loan on the same property
  115: mortgage(115, { pins: ["9900099990"], legal: "L22 B1 FIXTURE ESTATES" }), // ID not in Atlas
  116: mortgage(116, { pins: ["9900011300"], legal: "L13 B1 FIXTURE ESTATES" }), // links, but its Seed does not verify -> held
  117: mortgage(117, {}), // no legal, no ID
  118: mortgage(118, { pins: ["9900011100", "9900011200"], legal: "L11 L12 B1 FIXTURE ESTATES" }), // IDs of two properties
  119: mortgage(119, { pins: ["9900099990", "9900010900"], legal: "L9 B1 FIXTURE ESTATES" }), // one ID not in Atlas, one is -> linked
};
for (const [n, idx] of Object.entries(cases)) {
  const dir = join(FX, "index", "FL", "duval", "2099", idx.clerk.instrument);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.json"), JSON.stringify(idx, null, 1) + "\n");
}

// ---------- expected output ----------
execFileSync(process.execPath, [join(HERE, "..", "..", "mortgage", "transform-mortgages.mjs"), "--index-dir", join(FX, "index"), "--tables-fixture", join(FX, "atlas"), "--manifest", join(FX, "manifest.json"), "--out", join(FX, "expected")], { stdio: ["ignore", "ignore", "inherit"] });
console.log(JSON.stringify({ fixture: "duval/fixtures/mortgage/replay", mortgages: Object.keys(cases).length, properties: Object.keys(P).length }));
