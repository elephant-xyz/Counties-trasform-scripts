/**
 * PILOT: City of Las Vegas permits -> lexicon Property Improvement group (custom transform).
 * Per APN: one real GET to the issuer layer filtered by PRCLID (raw kept), seed from that
 * request via `elephant-cli transform --input-zip seed.zip` (seed mode), then one
 * property_improvement per permit linked by parcel_has_property_improvement.
 * Limit: parcel_has_property_improvement is single-valued; more than one permit per
 * property needs property_has_property_improvement, whose `property` entity comes from the
 * County group (appraisal seed, Som's run). Until then only single-permit APNs are emitted.
 */
import { execFileSync } from "node:child_process";
import { mkdir, writeFile, readFile, rm, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const CLI = process.env.ELEPHANT_CLI;
const LAYER = "https://services1.arcgis.com/F1v0ufATbBQScMtY/ArcGIS/rest/services/OpenData_Building_Permits_/FeatureServer/0/query";
const PI_ROOT_CID = "bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu"; // Property_Improvement, live manifest 2026-11-28

const typeMap = { PoolSpa: "PoolSpaInstallation", Electrical: "Electrical", Mechanical: "MechanicalHVAC", Plumbing: "Plumbing", WallFence: "Fencing", Grading: "SiteDevelopment", ProdHome: "ResidentialConstruction", Model: "ResidentialConstruction", MultiFam: "ResidentialConstruction", TI: "CommercialConstruction", Sign: "GeneralBuilding", Patio: "GeneralBuilding", Building: "GeneralBuilding", OTC: "GeneralBuilding", Disaster: "GeneralBuilding", AVI: "GeneralBuilding" };
const statusMap = { Closed: "Completed", Final: "Completed", Issued: "Permitted", Expired: "Cancelled", Void: "Cancelled", Withdrawn: "Cancelled", "Stop Work": "OnHold" };
const day = (ms) => (typeof ms === "number" ? new Date(ms).toISOString().slice(0, 10) : null);

export function mapPermit(a, request, apn) {
  return {
    source_http_request: request,
    request_identifier: apn,
    permit_number: a.APNO ?? null,
    improvement_type: typeMap[a.WORKTYPE] ?? (a.APTYPE === "Com" ? "CommercialConstruction" : a.APTYPE ? "ResidentialConstruction" : null),
    improvement_status: statusMap[a.BLDGAPPLSTATUS] ?? null,
    improvement_action: null,
    permit_issue_date: day(a.ISSDTTM),
    completion_date: null, // not published on the feed; never synthesized
    contractor_type: a.NSCB ? "Unknown" : null, // NSCB number printed; identity not resolved (no NSCB lookup yet)
    is_disaster_recovery: a.WORKTYPE === "Disaster" ? true : null,
    permit_required: true,
  };
}

export async function buildProperty(apn, outDir) {
  const mvq = { where: [`PRCLID=${apn}`], outFields: ["*"], returnGeometry: ["false"], f: ["json"] };
  const url = `${LAYER}?${new URLSearchParams(Object.fromEntries(Object.entries(mvq).map(([k, v]) => [k, v[0]])))}`;
  const res = await fetch(url);
  const text = await res.text();
  const dir = path.join(outDir, String(apn));
  await rm(dir, { recursive: true, force: true });
  await mkdir(path.join(dir, "raw"), { recursive: true });
  await writeFile(path.join(dir, "raw", "permits.json"), text);
  await writeFile(path.join(dir, "raw", "receipt.json"), JSON.stringify({ method: "GET", url, status: res.status, bytes: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex"), fetchedAt: new Date().toISOString() }, null, 1));
  const feats = JSON.parse(text).features ?? [];
  if (!feats.length) return { apn, permits: 0, emitted: false, reason: "no permits" };
  // Validation pilot: one permit per property (the single-valued parcel link). The rest of a
  // multi-permit parcel waits for the County-group property entity; this output is not hashed.
  const a = feats.map((f) => f.attributes).sort((x, y) => (y.ISSDTTM ?? 0) - (x.ISSDTTM ?? 0))[0];
  const address = [a.STNO, a.PREDIR, a.STNAME, a.SUFFIX, a.POSTDIR].filter(Boolean).join(" ") + ", LAS VEGAS NV";
  const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
  const csv = "parcel_id,source_identifier,method,url,multiValueQueryString,address,city,state,zip,county,county_fips\n" +
    [apn, apn, "GET", LAYER, q(JSON.stringify(mvq)), q(address), "LAS VEGAS", "NV", "", "Clark", "32003"].join(",") + "\n";
  await writeFile(path.join(dir, "seed.csv"), csv);
  execFileSync("zip", ["-q", "-j", path.join(dir, "seed.zip"), path.join(dir, "seed.csv")]);
  execFileSync(CLI, ["transform", "--input-zip", path.join(dir, "seed.zip"), "--output-zip", path.join(dir, "transformed.zip")]);
  execFileSync("unzip", ["-q", "-o", path.join(dir, "transformed.zip"), "-d", path.join(dir, "property")]);
  const data = path.join(dir, "property", "data");
  // Lexicon gap: address.county_name is an enum without "Clark" (optional in the unnormalized
  // branch). The CLI needs the county in seed.csv, so drop the field from the emitted address.
  for (const f of await readdir(data)) {
    if (!f.endsWith(".json")) continue;
    const j = JSON.parse(await readFile(path.join(data, f), "utf8"));
    if (j && typeof j === "object" && j.county_name === "Clark" && "unnormalized_address" in j) {
      delete j.county_name;
      await writeFile(path.join(data, f), JSON.stringify(j));
    }
  }
  const request = { method: "GET", url: LAYER, multiValueQueryString: mvq };
  await writeFile(path.join(data, "property_improvement_1.json"), JSON.stringify(mapPermit(a, request, String(apn))));
  await writeFile(path.join(data, "relationship_parcel_property_improvement_1.json"), JSON.stringify({ from: { "/": "./parcel.json" }, to: { "/": "./property_improvement_1.json" } }));
  await writeFile(path.join(data, `${PI_ROOT_CID}.json`), JSON.stringify({ label: "Property Improvement", relationships: { parcel_has_property_improvement: { "/": "./relationship_parcel_property_improvement_1.json" } } }));
  return { apn, permits: feats.length, emitted: 1, pilotOnly: feats.length > 1, permitNumber: a.APNO, type: a.WORKTYPE, unmappedToLexicon: ["DECLVLTN", "CALCVLTN", "APPLICANT", "NSCB", "MISC_FEES", "SUBDIV", "LEGALOWNER(private, excluded)"] };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [outDir, ...apns] = process.argv.slice(2);
  for (const apn of apns) console.log(JSON.stringify(await buildProperty(apn, outDir)));
}
